import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { JobsService } from './jobs.service';
import { JobsController } from './jobs.controller';
import { StorageModule } from '../storage/storage.module';
import { PartnersModule } from '../partners/partners.module';
import { DeliveryModule } from '../delivery/delivery.module';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'jobs-queue' }),
    StorageModule,
    PartnersModule,
    DeliveryModule,
  ],
  controllers: [JobsController],
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule {}
