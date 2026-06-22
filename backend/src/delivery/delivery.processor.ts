import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { DeliveryService } from './delivery.service';
import { DeliverWebhookPayload } from '../types';

@Processor('webhook-queue')
export class DeliveryProcessor extends WorkerHost {
  private readonly logger = new Logger(DeliveryProcessor.name);

  constructor(private readonly deliveryService: DeliveryService) {
    super();
  }

  async process(job: Job<DeliverWebhookPayload>): Promise<void> {
    this.logger.debug(`Processing webhook delivery ${job.data.deliveryId}`);
    await this.deliveryService.attemptDelivery(job.data.deliveryId);
  }
}
