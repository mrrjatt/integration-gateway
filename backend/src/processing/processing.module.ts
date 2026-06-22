import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ProcessingProcessor } from './processing.processor';
import { StorageModule } from '../storage/storage.module';
import { PdfModule } from '../pdf/pdf.module';
import { JobsModule } from '../jobs/jobs.module';
import { DeliveryModule } from '../delivery/delivery.module';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'jobs-queue' }),
    StorageModule,
    PdfModule,
    JobsModule,
    DeliveryModule,
  ],
  providers: [ProcessingProcessor],
})
export class ProcessingModule {}
