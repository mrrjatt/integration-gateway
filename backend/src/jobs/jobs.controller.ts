import {
  Controller,
  Post,
  Get,
  Param,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  Body,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { ApiKeyGuard } from '../common/guards/api-key.guard';
import { IdempotencyInterceptor } from '../common/interceptors/idempotency.interceptor';
import { JobsService } from './jobs.service';
import { DeliveryService } from '../delivery/delivery.service';
import { Partner } from '../types';

type AuthReq = Request & { partner: Partner };

@Controller('v1/jobs')
@UseGuards(ApiKeyGuard)
export class JobsController {
  constructor(
    private readonly jobsService: JobsService,
    private readonly deliveryService: DeliveryService,
  ) {}

  /**
   * POST /v1/jobs
   * Accepts multipart/form-data:
   *   - metadata: JSON string with job payload
   *   - files: one or more binary attachments (images or PDFs, ≤25 MB each)
   *
   * Responds 202 Accepted immediately. Processing is async.
   * Idempotency-Key header deduplicates retried submissions.
   */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(
    AnyFilesInterceptor({ storage: memoryStorage(), limits: { fileSize: 26_214_400 } }),
    IdempotencyInterceptor,
  )
  async create(
    @Req() req: AuthReq,
    @UploadedFiles() files: Express.Multer.File[],
    @Body('metadata') metadataRaw: string,
  ) {
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;

    const result = await this.jobsService.create(
      req.partner.id,
      metadataRaw,
      files,
      idempotencyKey,
    );

    return {
      jobId: result.jobId,
      status: 'pending',
      statusUrl: result.statusUrl,
      createdAt: result.createdAt,
    };
  }

  /** GET /v1/jobs — list all jobs for the authenticated partner */
  @Get()
  async findAll(@Req() req: AuthReq) {
    const jobs = await this.jobsService.findAll(req.partner.id);
    return jobs.map((j) => ({
      jobId: j.id,
      status: j.status,
      idempotencyKey: j.idempotency_key,
      metadata: j.metadata,
      attempts: j.attempts,
      createdAt: j.created_at,
      updatedAt: j.updated_at,
      completedAt: j.completed_at,
    }));
  }

  /** GET /v1/jobs/:id — job detail with attachments + download link */
  @Get(':id')
  async findOne(
    @Req() req: AuthReq,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const job = await this.jobsService.findOne(id, req.partner.id);
    return {
      jobId: job.id,
      status: job.status,
      metadata: job.metadata,
      errorMessage: job.error_message,
      attempts: job.attempts,
      attachments: job.attachments.map((a) => ({
        id: a.id,
        filename: a.original_filename,
        mimeType: a.mime_type,
        sizeBytes: a.size_bytes,
      })),
      downloadUrl: job.downloadUrl,
      createdAt: job.created_at,
      completedAt: job.completed_at,
    };
  }

  /**
   * POST /v1/jobs/:id/webhook
   * Re-triggers webhook delivery for a completed job.
   * Useful if the partner missed the original delivery.
   */
  @Post(':id/webhook')
  @HttpCode(HttpStatus.ACCEPTED)
  async retriggerWebhook(
    @Req() req: AuthReq,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const job = await this.jobsService.findOne(id, req.partner.id);
    if (job.status !== 'completed') {
      return { message: 'Webhook can only be re-triggered for completed jobs' };
    }
    await this.deliveryService.scheduleDelivery(id, req.partner.id);
    return { message: 'Webhook delivery scheduled' };
  }
}
