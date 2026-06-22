import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DatabaseService } from '../database/database.service';
import { StorageService } from '../storage/storage.service';
import { ConfigService } from '@nestjs/config';
import { Job, JobAttachment, JobStatus, ProcessJobPayload } from '../types';

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
]);

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);
  private readonly maxFileBytes: number;

  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
    private readonly config: ConfigService,
    @InjectQueue('jobs-queue') private readonly jobsQueue: Queue<ProcessJobPayload>,
  ) {
    this.maxFileBytes = this.config.get<number>('storage.maxFileSizeBytes')!;
  }

  async create(
    partnerId: string,
    metadataRaw: string,
    files: Express.Multer.File[],
    idempotencyKey?: string,
  ): Promise<{ jobId: string; statusUrl: string; createdAt: Date }> {
    // ── Validate metadata ─────────────────────────────────────────────────
    let metadata: Record<string, unknown>;
    try {
      metadata = JSON.parse(metadataRaw);
    } catch {
      throw new BadRequestException({
        message: 'metadata field must be valid JSON',
        code: 'INVALID_METADATA',
      });
    }

    // ── Validate files ────────────────────────────────────────────────────
    if (!files || files.length === 0) {
      throw new BadRequestException({
        message: 'At least one file attachment is required',
        code: 'MISSING_FILES',
      });
    }

    let totalBytes = 0;
    for (const file of files) {
      if (!ALLOWED_MIME.has(file.mimetype)) {
        throw new BadRequestException({
          message: `File type '${file.mimetype}' is not allowed`,
          code: 'UNSUPPORTED_FILE_TYPE',
          details: { allowed: [...ALLOWED_MIME] as unknown as string[] },
        });
      }
      if (file.size > this.maxFileBytes) {
        throw new BadRequestException({
          message: `File '${file.originalname}' exceeds the 25 MB limit`,
          code: 'FILE_TOO_LARGE',
        });
      }
      totalBytes += file.size;
    }
    if (totalBytes > this.maxFileBytes * 4) {
      throw new BadRequestException({
        message: 'Total upload size exceeds 100 MB',
        code: 'TOTAL_SIZE_TOO_LARGE',
      });
    }

    // ── Create job record ─────────────────────────────────────────────────
    let job: Job;
    try {
      const { rows } = await this.db.query<Job>(
        `INSERT INTO jobs (partner_id, idempotency_key, metadata)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [partnerId, idempotencyKey ?? null, JSON.stringify(metadata)],
      );
      job = rows[0];
    } catch (err: any) {
      if (err.code === '23505' && err.constraint === 'unique_partner_idempotency') {
        throw new ConflictException({
          message: 'A job with this Idempotency-Key already exists or is being created.',
          code: 'IDEMPOTENCY_CONFLICT',
        });
      }
      throw err;
    }

    // ── Store attachments (encrypted) ─────────────────────────────────────
    for (const file of files) {
      const storedPath = await this.storage.storeAttachment(job.id, file);
      await this.db.query(
        `INSERT INTO job_attachments
           (job_id, original_filename, stored_path, mime_type, size_bytes)
         VALUES ($1, $2, $3, $4, $5)`,
        [job.id, file.originalname, storedPath, file.mimetype, file.size],
      );
    }

    // ── Enqueue for async processing ─────────────────────────────────────
    await this.jobsQueue.add('process', { jobId: job.id });
    this.logger.log(`Job ${job.id} enqueued`);

    return {
      jobId: job.id,
      statusUrl: `/v1/jobs/${job.id}`,
      createdAt: job.created_at,
    };
  }

  async findOne(jobId: string, partnerId: string): Promise<Job & { attachments: JobAttachment[]; downloadUrl: string | null }> {
    const { rows: jobs } = await this.db.query<Job>(
      'SELECT * FROM jobs WHERE id=$1 AND partner_id=$2',
      [jobId, partnerId],
    );
    if (!jobs[0]) throw new NotFoundException('Job not found');

    const job = jobs[0];

    const { rows: attachments } = await this.db.query<JobAttachment>(
      'SELECT * FROM job_attachments WHERE job_id=$1 ORDER BY created_at',
      [jobId],
    );

    let downloadUrl: string | null = null;
    if (job.report_download_token) {
      downloadUrl = `/v1/download/${job.report_download_token}`;
    }

    return { ...job, attachments, downloadUrl };
  }

  async findAll(partnerId: string): Promise<Job[]> {
    const { rows } = await this.db.query<Job>(
      'SELECT * FROM jobs WHERE partner_id=$1 ORDER BY created_at DESC',
      [partnerId],
    );
    return rows;
  }

  async updateStatus(
    jobId: string,
    status: JobStatus,
    extras?: Partial<Pick<Job, 'error_message' | 'report_path' | 'report_download_token' | 'attempts'>>,
  ): Promise<void> {
    const sets: string[] = ['status=$2', 'updated_at=NOW()'];
    const params: unknown[] = [jobId, status];

    if (status === 'completed' || status === 'failed') {
      sets.push('completed_at=NOW()');
    }
    if (extras?.error_message !== undefined) {
      sets.push(`error_message=$${params.push(extras.error_message)}`);
    }
    if (extras?.report_path !== undefined) {
      sets.push(`report_path=$${params.push(extras.report_path)}`);
    }
    if (extras?.report_download_token !== undefined) {
      sets.push(`report_download_token=$${params.push(extras.report_download_token)}`);
    }
    if (extras?.attempts !== undefined) {
      sets.push(`attempts=$${params.push(extras.attempts)}`);
    }

    await this.db.query(
      `UPDATE jobs SET ${sets.join(', ')} WHERE id=$1`,
      params,
    );
  }

  async getAttachments(jobId: string): Promise<JobAttachment[]> {
    const { rows } = await this.db.query<JobAttachment>(
      'SELECT * FROM job_attachments WHERE job_id=$1 ORDER BY created_at',
      [jobId],
    );
    return rows;
  }
}
