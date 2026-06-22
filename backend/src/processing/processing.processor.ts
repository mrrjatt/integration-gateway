import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { JobsService } from '../jobs/jobs.service';
import { StorageService } from '../storage/storage.service';
import { PdfService } from '../pdf/pdf.service';
import { DeliveryService } from '../delivery/delivery.service';
import { DatabaseService } from '../database/database.service';
import { ProcessJobPayload, Job as GatewayJob, JobAttachment } from '../types';

@Processor('jobs-queue')
export class ProcessingProcessor extends WorkerHost {
  private readonly logger = new Logger(ProcessingProcessor.name);

  constructor(
    private readonly jobsService: JobsService,
    private readonly storageService: StorageService,
    private readonly pdfService: PdfService,
    private readonly deliveryService: DeliveryService,
    private readonly db: DatabaseService,
  ) {
    super();
  }

  async process(job: Job<ProcessJobPayload>): Promise<void> {
    const { jobId } = job.data;
    this.logger.log(`Processing job ${jobId}`);

    // ── 1. Mark processing ──────────────────────────────────────────────
    await this.jobsService.updateStatus(jobId, 'processing', { attempts: 1 });

    try {
      // ── 2. Simulate async work (2–10 s delay + ~10% failure rate) ─────
      const delay = 2000 + Math.random() * 8000;
      await new Promise((r) => setTimeout(r, delay));

      if (Math.random() < 0.1) {
        throw new Error('Simulated processing failure (transient)');
      }

      // ── 3. Load job and attachments from DB ───────────────────────────
      const { rows: jobRows } = await this.db.query<GatewayJob>(
        'SELECT * FROM jobs WHERE id=$1',
        [jobId],
      );
      const dbJob = jobRows[0];

      const attachments = await this.jobsService.getAttachments(jobId);

      // ── 4. Try to read first image for PDF preview ────────────────────
      let firstImageBuffer: Buffer | undefined;
      const firstImage = attachments.find((a) =>
        a.mime_type.startsWith('image/'),
      );
      if (firstImage) {
        try {
          firstImageBuffer = this.storageService.readFile(firstImage.stored_path);
        } catch {
          this.logger.warn(`Could not read first image for preview: ${firstImage.stored_path}`);
        }
      }

      // ── 5. Generate PDF report ────────────────────────────────────────
      const pdfBuffer = await this.pdfService.generateReport(
        dbJob,
        attachments,
        firstImageBuffer,
      );

      // ── 6. Store encrypted report ─────────────────────────────────────
      const reportPath = await this.storageService.storeReport(jobId, pdfBuffer);

      // ── 7. Issue signed download token ────────────────────────────────
      const downloadToken = this.storageService.generateDownloadToken(
        jobId,
        reportPath,
        `report-${jobId}.pdf`,
      );

      // ── 8. Mark completed ─────────────────────────────────────────────
      await this.jobsService.updateStatus(jobId, 'completed', {
        report_path: reportPath,
        report_download_token: downloadToken,
      });

      this.logger.log(`Job ${jobId} completed — scheduling webhook`);

      // ── 9. Trigger webhook delivery ───────────────────────────────────
      await this.deliveryService.scheduleDelivery(jobId, dbJob.partner_id);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Job ${jobId} failed: ${message}`);
      await this.jobsService.updateStatus(jobId, 'failed', { error_message: message });
      // BullMQ will retry based on its own retry config; we also surface
      // the failure in the job status for partners polling the status endpoint.
      throw err;
    }
  }
}
