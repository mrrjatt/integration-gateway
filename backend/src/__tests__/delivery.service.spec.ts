import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { DeliveryService } from '../delivery/delivery.service';
import { DatabaseService } from '../database/database.service';
import axios from 'axios';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const PARTNER = {
  id: 'partner-1',
  name: 'Test Partner',
  callback_url: 'https://partner.example.com/webhook',
  webhook_secret: 'test-secret',
};

const JOB = {
  id: 'job-1',
  partner_id: 'partner-1',
  status: 'completed',
  metadata: { ref: 'abc' },
  report_download_token: 'tok123',
};

const DELIVERY = {
  id: 'delivery-1',
  job_id: 'job-1',
  partner_id: 'partner-1',
  status: 'pending',
  attempt_count: 0,
};

function makeMockDb(deliveryOverride = {}) {
  const delivery = { ...DELIVERY, ...deliveryOverride };
  return {
    query: jest.fn().mockImplementation((sql: string) => {
      if (sql.includes('FROM webhook_deliveries')) return { rows: [delivery] };
      if (sql.includes('FROM jobs'))              return { rows: [JOB] };
      if (sql.includes('FROM partners'))          return { rows: [PARTNER] };
      return { rows: [] };
    }),
  };
}

function makeMockQueue() {
  return { add: jest.fn() };
}

async function buildService(db: object, queue: object, maxAttempts = 3) {
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      DeliveryService,
      { provide: DatabaseService, useValue: db },
      {
        provide: ConfigService,
        useValue: {
          get: (key: string) => {
            if (key === 'webhook.maxAttempts') return maxAttempts;
            if (key === 'webhook.backoffDelays') return [30_000, 300_000, 1_800_000];
            return undefined;
          },
        },
      },
      { provide: getQueueToken('webhook-queue'), useValue: queue },
    ],
  }).compile();

  return module.get(DeliveryService);
}

// ─────────────────────────────────────────────────────────────────────────────

describe('DeliveryService.attemptDelivery', () => {
  afterEach(() => jest.clearAllMocks());

  it('marks delivery as "delivered" on a 200 response', async () => {
    const db = makeMockDb();
    const queue = makeMockQueue();
    const service = await buildService(db, queue);

    mockedAxios.post.mockResolvedValueOnce({ status: 200, data: 'ok' });

    await service.attemptDelivery('delivery-1');

    const updateCall = (db.query as jest.Mock).mock.calls.find(
      ([sql]: [string]) => sql.includes("status='delivered'"),
    );
    expect(updateCall).toBeDefined();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('re-enqueues with backoff delay on a non-2xx response (attempt 1 of 3)', async () => {
    const db = makeMockDb({ attempt_count: 0 });
    const queue = makeMockQueue();
    const service = await buildService(db, queue);

    const err = Object.assign(new Error('Bad Gateway'), {
      response: { status: 502 },
      isAxiosError: true,
    });
    mockedAxios.post.mockRejectedValueOnce(err);

    await service.attemptDelivery('delivery-1');

    // Should NOT mark dead_letter yet
    const deadCall = (db.query as jest.Mock).mock.calls.find(
      ([sql]: [string]) => sql.includes('dead_letter'),
    );
    expect(deadCall).toBeUndefined();

    // Should re-enqueue
    expect(queue.add).toHaveBeenCalledWith(
      'deliver',
      { deliveryId: 'delivery-1' },
      { delay: 30_000 },
    );
  });

  it('marks dead_letter after maxAttempts are exhausted', async () => {
    // attempt_count already at 2 → this is the 3rd (final) attempt
    const db = makeMockDb({ attempt_count: 2 });
    const queue = makeMockQueue();
    const service = await buildService(db, queue, 3);

    const err = Object.assign(new Error('Service Unavailable'), {
      response: { status: 503 },
      isAxiosError: true,
    });
    mockedAxios.post.mockRejectedValueOnce(err);

    await service.attemptDelivery('delivery-1');

    const deadCall = (db.query as jest.Mock).mock.calls.find(
      ([sql]: [string]) => sql.includes('dead_letter'),
    );
    expect(deadCall).toBeDefined();

    // Must not re-enqueue after dead_letter
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('dead-letters immediately when partner has no callbackUrl', async () => {
    const db = {
      query: jest.fn().mockImplementation((sql: string) => {
        if (sql.includes('FROM webhook_deliveries')) return { rows: [DELIVERY] };
        if (sql.includes('FROM jobs'))              return { rows: [JOB] };
        if (sql.includes('FROM partners'))          return { rows: [{ ...PARTNER, callback_url: null }] };
        return { rows: [] };
      }),
    };
    const queue = makeMockQueue();
    const service = await buildService(db, queue);

    await service.attemptDelivery('delivery-1');

    expect(mockedAxios.post).not.toHaveBeenCalled();
    const deadCall = (db.query as jest.Mock).mock.calls.find(
      ([sql]: [string]) => sql.includes('dead_letter'),
    );
    expect(deadCall).toBeDefined();
  });

  it('attaches HMAC signature header to the webhook request', async () => {
    const db = makeMockDb();
    const queue = makeMockQueue();
    const service = await buildService(db, queue);

    mockedAxios.post.mockResolvedValueOnce({ status: 200, data: 'ok' });

    await service.attemptDelivery('delivery-1');

    const [, , config] = mockedAxios.post.mock.calls[0];
    const signature: string = (config as { headers: Record<string, string> }).headers['X-Signature-256'];
    expect(signature).toMatch(/^sha256=[a-f0-9]{64}$/);
  });
});
