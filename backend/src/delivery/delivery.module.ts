import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { DeliveryService } from './delivery.service';
import { DeliveryProcessor } from './delivery.processor';

@Module({
  imports: [BullModule.registerQueue({ name: 'webhook-queue' })],
  providers: [DeliveryService, DeliveryProcessor],
  exports: [DeliveryService],
})
export class DeliveryModule {}
