import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import configuration from './config/configuration';
import { DatabaseModule } from './database/database.module';
import { RedisModule } from './redis/redis.module';
import { PartnersModule } from './partners/partners.module';
import { StorageModule } from './storage/storage.module';
import { PdfModule } from './pdf/pdf.module';
import { JobsModule } from './jobs/jobs.module';
import { ProcessingModule } from './processing/processing.module';
import { DeliveryModule } from './delivery/delivery.module';
import { DownloadModule } from './download/download.module';

@Module({
  imports: [
    // Config (global so all modules can inject ConfigService)
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),

    // BullMQ root config (global connection shared by all queues)
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
        },
      }),
    }),

    DatabaseModule,
    RedisModule,
    PartnersModule,
    StorageModule,
    PdfModule,
    JobsModule,
    ProcessingModule,
    DeliveryModule,
    DownloadModule,
  ],
})
export class AppModule {}
