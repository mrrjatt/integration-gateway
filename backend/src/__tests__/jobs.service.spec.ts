import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { JobsService } from '../jobs/jobs.service';
import { DatabaseService } from '../database/database.service';
import { StorageService } from '../storage/storage.service';

const MOCK_JOB = {
  id: 'job-uuid-1',
  partner_id: 'partner-1',
  idempotency_key: 'key-abc',
  status: 'pending',
  metadata: { claimRef: 'CLM-001' },
  error_message: null,
  report_path: null,
  report_download_token: null,
  attempts: 0,
  created_at: new Date(),
  updated_at: new Date(),
  completed_at: null,
};

function mockFile(overrides: Partial<Express.Multer.File> = {}): Express.Multer.File {
  return {
    fieldname: 'files',
    originalname: 'doc.pdf',
    encoding: '7bit',
    mimetype: 'application/pdf',
    buffer: Buffer.from('pdf content'),
    size: 1024,
    stream: null as any,
    destination: '',
    filename: '',
    path: '',
    ...overrides,
  };
}

async function buildService(dbOverride?: object) {
  const mockDb = {
    query: jest.fn().mockResolvedValue({ rows: [MOCK_JOB] }),
    ...dbOverride,
  };
  const mockStorage = {
    storeAttachment: jest.fn().mockResolvedValue('attachments/job-uuid-1/file.pdf'),
  };
  const mockQueue = { add: jest.fn() };

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      JobsService,
      { provide: DatabaseService, useValue: mockDb },
      { provide: StorageService, useValue: mockStorage },
      {
        provide: ConfigService,
        useValue: {
          get: (key: string) => {
            if (key === 'storage.maxFileSizeBytes') return 25 * 1024 * 1024;
            return undefined;
          },
        },
      },
      { provide: getQueueToken('jobs-queue'), useValue: mockQueue },
    ],
  }).compile();

  return { service: module.get(JobsService), mockDb, mockStorage, mockQueue };
}

describe('JobsService.create', () => {
  afterEach(() => jest.clearAllMocks());

  it('creates a job and enqueues processing', async () => {
    const { service, mockDb, mockQueue } = await buildService();
    const result = await service.create(
      'partner-1',
      JSON.stringify({ claimRef: 'CLM-001' }),
      [mockFile()],
      'idempotency-key-1',
    );
    expect(result.jobId).toBe('job-uuid-1');
    expect(result.statusUrl).toBe('/v1/jobs/job-uuid-1');
    expect(mockQueue.add).toHaveBeenCalledWith('process', { jobId: 'job-uuid-1' });
    expect(mockDb.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO jobs'),
      expect.arrayContaining(['partner-1']),
    );
  });

  it('throws BadRequestException for invalid metadata JSON', async () => {
    const { service } = await buildService();
    await expect(
      service.create('partner-1', 'not-json', [mockFile()]),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when no files are provided', async () => {
    const { service } = await buildService();
    await expect(
      service.create('partner-1', '{}', []),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException for unsupported MIME type', async () => {
    const { service } = await buildService();
    await expect(
      service.create('partner-1', '{}', [
        mockFile({ mimetype: 'video/mp4', originalname: 'video.mp4' }),
      ]),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when a single file exceeds 25 MB', async () => {
    const { service } = await buildService();
    await expect(
      service.create('partner-1', '{}', [
        mockFile({ size: 26 * 1024 * 1024, originalname: 'large.pdf' }),
      ]),
    ).rejects.toThrow(BadRequestException);
  });

  it('stores each attachment via the storage service', async () => {
    const { service, mockStorage } = await buildService();
    await service.create(
      'partner-1',
      '{"ref":"test"}',
      [
        mockFile({ originalname: 'a.pdf' }),
        mockFile({ originalname: 'b.png', mimetype: 'image/png' }),
      ],
    );
    expect(mockStorage.storeAttachment).toHaveBeenCalledTimes(2);
  });
});
