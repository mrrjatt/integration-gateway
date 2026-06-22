import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import axios, { AxiosError } from 'axios';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service';
import { hmacSign } from '../common/utils/crypto.util';
import { DeliverWebhookPayload, Job, Partner, WebhookDelivery } from '../types';

@Injectable()
export class DeliveryService {
  private readonly logger = new Logger(DeliveryService.name);
  private readonly maxAttempts: number;
  private readonly backoffDelays: number[];

  constructor(
    private readonly db: DatabaseService,
    private readonly config: ConfigService,
    @InjectQueue('webhook-queue') private readonly webhookQueue: Queue<DeliverWebhookPayload>,
  ) {
    this.maxAttempts = this.config.get<number>('webhook.maxAttempts')!;
    this.backoffDelays = this.config.get<number[]>('webhook.backoffDelays')!;
  }

  /** Creates a new delivery record and immediately enqueues the first attempt. */
  async scheduleDelivery(jobId: string, partnerId: string): Promise<void> {
    const { rows } = await this.db.query<WebhookDelivery>(
      `INSERT INTO webhook_deliveries (job_id, partner_id)
       VALUES ($1, $2) RETURNING *`,
      [jobId, partnerId],
    );
    const delivery = rows[0];
    await this.webhookQueue.add('deliver', { deliveryId: delivery.id });
    this.logger.log(`Webhook delivery ${delivery.id} scheduled for job ${jobId}`);
  }

  /**
   * Attempts to POST the webhook to the partner's callbackUrl.
   *
   * Signing: we compute HMAC-SHA256 over the JSON payload using the partner's
   * per-partner webhook_secret and include the result in X-Signature-256.
   * The partner verifies by computing the same HMAC on their side.
   *
   * At-least-once guarantee: on network errors or non-2xx responses we
   * re-enqueue with exponential backoff. After maxAttempts the delivery is
   * moved to dead_letter status.
   *
   * Partners avoid double-processing by checking X-Job-Id and persisting
   * seen job IDs — the same job may deliver more than once in failure
   * scenarios, so handlers must be idempotent.
   */
  async attemptDelivery(deliveryId: string): Promise<void> {
    const { rows: deliveries } = await this.db.query<WebhookDelivery>(
      'SELECT * FROM webhook_deliveries WHERE id=$1',
      [deliveryId],
    );
    const delivery = deliveries[0];
    if (!delivery) {
      this.logger.warn(`Delivery ${deliveryId} not found`);
      return;
    }

    // Re-fetch job and partner for fresh data
    const { rows: jobs } = await this.db.query<Job>(
      'SELECT * FROM jobs WHERE id=$1',
      [delivery.job_id],
    );
    const job = jobs[0];

    const { rows: partners } = await this.db.query<Partner>(
      'SELECT * FROM partners WHERE id=$1',
      [delivery.partner_id],
    );
    const partner = partners[0];

    if (!partner?.callback_url) {
      this.logger.warn(`Partner ${delivery.partner_id} has no callbackUrl — marking dead_letter`);
      await this.markDeadLetter(deliveryId, 'Partner has no callbackUrl configured');
      return;
    }

    const attempt = delivery.attempt_count + 1;
    await this.db.query(
      `UPDATE webhook_deliveries
       SET attempt_count=$1, last_attempt_at=NOW(), updated_at=NOW()
       WHERE id=$2`,
      [attempt, deliveryId],
    );

    const downloadUrl = job.report_download_token
      ? `/v1/download/${job.report_download_token}`
      : null;

    const payload = {
      event: 'job.completed',
      jobId: job.id,
      partnerId: partner.id,
      status: job.status,
      metadata: job.metadata,
      downloadUrl,
      deliveredAt: new Date().toISOString(),
    };

    const payloadStr = JSON.stringify(payload);
    const signature = hmacSign(payloadStr, partner.webhook_secret);

    try {
      const response = await axios.post(partner.callback_url, payload, {
        headers: {
          'Content-Type': 'application/json',
          'X-Signature-256': signature,
          'X-Job-Id': job.id,
          'X-Delivery-Id': deliveryId,
          'X-Attempt': String(attempt),
        },
        timeout: 10_000,
      });

      await this.db.query(
        `UPDATE webhook_deliveries
         SET status='delivered', response_status=$1, response_body=$2, updated_at=NOW()
         WHERE id=$3`,
        [response.status, String(response.data).slice(0, 1000), deliveryId],
      );
      this.logger.log(`Webhook delivered for job ${job.id} (attempt ${attempt})`);
    } catch (err) {
      const axiosErr = err as AxiosError;
      const status = axiosErr.response?.status ?? null;
      const body = axiosErr.message ?? 'Unknown error';

      this.logger.warn(
        `Webhook attempt ${attempt}/${this.maxAttempts} failed for delivery ${deliveryId}: ${body}`,
      );

      if (attempt >= this.maxAttempts) {
        await this.markDeadLetter(deliveryId, body, status);
        return;
      }

      const delay = this.backoffDelays[attempt - 1] ?? 30_000;
      await this.db.query(
        `UPDATE webhook_deliveries
         SET status='failed', response_status=$1, error_message=$2,
             next_attempt_at=NOW() + $3::interval, updated_at=NOW()
         WHERE id=$4`,
        [status, body, `${delay} milliseconds`, deliveryId],
      );

      await this.webhookQueue.add(
        'deliver',
        { deliveryId },
        { delay },
      );
    }
  }

  private async markDeadLetter(
    deliveryId: string,
    reason: string,
    responseStatus?: number | null,
  ): Promise<void> {
    await this.db.query(
      `UPDATE webhook_deliveries
       SET status='dead_letter', error_message=$1, response_status=$2,
           updated_at=NOW()
       WHERE id=$3`,
      [reason, responseStatus ?? null, deliveryId],
    );
    this.logger.error(`Delivery ${deliveryId} dead-lettered: ${reason}`);
  }
}
