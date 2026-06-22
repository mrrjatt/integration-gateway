# Integration Gateway

A production-grade integration platform that ingests jobs from external partner systems, processes them asynchronously, generates PDF reports, and delivers signed webhook notifications.

**Stack:** NestJS · PostgreSQL · Redis · BullMQ · React 18 · Vite · Tailwind CSS · TypeScript

---

## Table of Contents

1. [Architecture](#architecture)
2. [Quick Start](#quick-start)
3. [Project Structure](#project-structure)
4. [API Contract](#api-contract)
5. [Idempotency Design](#idempotency-design)
6. [Authentication Design](#authentication-design)
7. [Storage & Encryption](#storage--encryption)
8. [Webhook Delivery & Retry Design](#webhook-delivery--retry-design)
9. [Testing](#testing)
10. [What I'd Do With More Time](#what-id-do-with-more-time)

---

## Architecture

```
Partner Code
    │
    │  POST /v1/jobs (multipart)          GET /v1/jobs/:id
    │  X-API-Key: gw_...                  Idempotency-Key: <uuid>
    ▼
┌─────────────────────────────────────────────┐
│          NestJS API (port 3000)             │
│                                             │
│  ApiKeyGuard → IdempotencyInterceptor       │
│       │                                     │
│  JobsController                             │
│       │                                     │
│  JobsService ──► StorageService             │
│       │          (AES-256-GCM files)        │
│       │                                     │
│  BullMQ ──────────────────────────────┐     │
│  jobs-queue                           │     │
└───────────────────────────────────────┼─────┘
                                        │
                    ┌───────────────────▼──────────────────┐
                    │      ProcessingProcessor (Worker)     │
                    │                                       │
                    │  1. Simulate work (2–10 s)            │
                    │  2. PdfService → generate report      │
                    │  3. StorageService → store encrypted  │
                    │  4. Issue signed download JWT         │
                    │  5. Mark job completed                │
                    │  6. DeliveryService → webhook-queue   │
                    └───────────────────────────────────────┘
                                        │
                    ┌───────────────────▼──────────────────┐
                    │     DeliveryProcessor (Worker)        │
                    │                                       │
                    │  POST callbackUrl                     │
                    │  X-Signature-256: sha256=<hmac>       │
                    │  Retry with backoff (30s, 5m, 30m)    │
                    │  Dead-letter after 3 attempts         │
                    └───────────────────────────────────────┘
```

---

## Quick Start

### Prerequisites

- Node.js 18+
- Docker + Docker Compose
- npm

### 1. Start PostgreSQL and Redis

```bash
docker-compose up -d
```

### 2. Set up the backend

```bash
cd backend
cp ../.env.example .env   # review and edit if needed
npm install
npm run migrate           # creates all tables
npm run start:dev         # starts NestJS on :3000
```

### 3. Set up the frontend

```bash
cd frontend
npm install
npm run dev               # starts Vite on :5173
```

### 4. Register as a partner (one-time)

```bash
curl -X POST http://localhost:3000/v1/partners/register \
  -H "Content-Type: application/json" \
  -d '{"name": "Acme Corp", "callbackUrl": "https://your-server.com/webhook"}'
```

Save the returned `apiKey` — it's shown exactly once.

### 5. Open the Developer Console

Visit **http://localhost:5173**, sign in with your API key, and use the Playground to submit test jobs.

---

## Project Structure

```
integration-gateway/
├── docker-compose.yml
├── .env.example
│
├── backend/                        # NestJS application
│   ├── src/
│   │   ├── main.ts                 # Bootstrap (CORS, validation pipe, global filter)
│   │   ├── app.module.ts           # Root module wiring
│   │   ├── config/
│   │   │   └── configuration.ts   # Typed config factory
│   │   ├── database/               # PostgreSQL pool (global)
│   │   ├── redis/                  # IORedis client (global)
│   │   ├── common/
│   │   │   ├── filters/            # GlobalExceptionFilter → structured errors
│   │   │   ├── guards/             # ApiKeyGuard
│   │   │   ├── interceptors/       # IdempotencyInterceptor
│   │   │   └── utils/crypto.util.ts # AES-256-GCM + HMAC helpers
│   │   ├── partners/               # Registration, key management
│   │   ├── jobs/                   # Submission, status, listing
│   │   ├── storage/                # Encrypted file I/O + download JWTs
│   │   ├── pdf/                    # PDFKit report generation
│   │   ├── processing/             # BullMQ worker: orchestrates the pipeline
│   │   ├── delivery/               # BullMQ worker: webhook dispatch + retry
│   │   ├── download/               # Expiring secure download endpoint
│   │   ├── migrations/             # SQL schema + migration runner
│   │   └── types/                  # Shared TypeScript interfaces
│   └── __tests__/                  # Jest unit tests
│
└── frontend/                       # React 18 + Vite + Tailwind
    └── src/
        ├── App.tsx                 # Router + auth guard
        ├── pages/
        │   ├── LoginPage.tsx
        │   ├── RegisterPage.tsx
        │   ├── DashboardPage.tsx   # Stats + recent jobs
        │   ├── JobsPage.tsx        # Live list (auto-refresh 4 s)
        │   ├── JobDetailPage.tsx   # Drill-in + download + re-trigger
        │   ├── SettingsPage.tsx    # Key rotation + callback URL
        │   └── PlaygroundPage.tsx  # Interactive submit + live pipeline view
        ├── hooks/
        │   ├── useAuth.tsx         # Session storage API key context
        │   └── useJobs.ts          # Polling hook
        ├── api/                    # Axios API layer
        └── components/             # Layout, StatusBadge, Spinner
```

---

## API Contract

### Base URL: `http://localhost:3000/v1`

All authenticated endpoints require `X-API-Key: gw_<your-key>`.

All error responses follow this machine-readable shape:
```json
{
  "error": "Human-readable message",
  "code": "MACHINE_READABLE_CODE",
  "details": { "fields": ["..."] }
}
```

Partner code should branch on `code`, not `error`.

---

### Partner Registration

#### `POST /v1/partners/register`
Register a new partner. Returns the plaintext API key **once**.

**Request body:**
```json
{
  "name": "Acme Corp",
  "callbackUrl": "https://acme.com/webhook"
}
```

**Response `200`:**
```json
{
  "partnerId": "uuid",
  "name": "Acme Corp",
  "apiKeyPrefix": "gw_a1b2c3d",
  "apiKey": "gw_a1b2c3d4e5f6...",
  "callbackUrl": "https://acme.com/webhook",
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

---

### Jobs

#### `POST /v1/jobs`
Submit a new job.

**Headers:**
```
X-API-Key: gw_...
Idempotency-Key: <uuid>        (optional but strongly recommended)
Content-Type: multipart/form-data
```

**Form fields:**
- `metadata` — JSON string with job payload (required)
- `files` — one or more binary files (required, ≤25 MB each, PDF/JPEG/PNG/GIF/WebP)

**Response `202 Accepted`:**
```json
{
  "jobId": "uuid",
  "status": "pending",
  "statusUrl": "/v1/jobs/uuid",
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

**Error codes:**
| Code | Meaning |
|------|---------|
| `MISSING_API_KEY` | No X-API-Key header |
| `INVALID_API_KEY` | Key not recognised |
| `INVALID_METADATA` | metadata field is not valid JSON |
| `MISSING_FILES` | No file attachments |
| `UNSUPPORTED_FILE_TYPE` | MIME type not in allowed list |
| `FILE_TOO_LARGE` | Single file exceeds 25 MB |
| `TOTAL_SIZE_TOO_LARGE` | Total upload exceeds 100 MB |
| `VALIDATION_ERROR` | DTO validation failure |

---

#### `GET /v1/jobs`
List all jobs for the authenticated partner, newest first.

**Response `200`:**
```json
[
  {
    "jobId": "uuid",
    "status": "completed",
    "idempotencyKey": "my-key",
    "metadata": { ... },
    "attempts": 1,
    "createdAt": "...",
    "updatedAt": "...",
    "completedAt": "..."
  }
]
```

---

#### `GET /v1/jobs/:id`
Get full job detail, including attachments and download URL.

**Response `200`:**
```json
{
  "jobId": "uuid",
  "status": "completed",
  "metadata": { ... },
  "errorMessage": null,
  "attempts": 1,
  "attachments": [
    { "id": "uuid", "filename": "doc.pdf", "mimeType": "application/pdf", "sizeBytes": 102400 }
  ],
  "downloadUrl": "/v1/download/<signed-jwt>",
  "createdAt": "...",
  "completedAt": "..."
}
```

`downloadUrl` is `null` until the job completes. The token expires in **1 hour**.

---

#### `POST /v1/jobs/:id/webhook`
Re-trigger webhook delivery for a completed job (useful after partner outage).

**Response `202`:**
```json
{ "message": "Webhook delivery scheduled" }
```

---

#### `GET /v1/download/:token`
Stream the decrypted PDF report. No authentication required beyond the signed token. Sets `Cache-Control: no-store`.

---

### Partner Management

| Endpoint | Description |
|----------|-------------|
| `GET /v1/partners/me` | View your profile |
| `POST /v1/partners/me/regenerate-key` | Rotate API key (old key immediately invalid) |
| `PATCH /v1/partners/me/callback-url` | Update webhook callback URL |

---

## Idempotency Design

**Header:** `Idempotency-Key: <uuid>`

**Mechanism:**
1. Partner sends an `Idempotency-Key` header with every `POST /v1/jobs` request.
2. On first receipt, the system processes normally and caches the 202 response body in Redis under `idempotency:{partnerId}:{key}` for **24 hours**.
3. On any retry within that window, the `IdempotencyInterceptor` detects the cached entry and returns the cached 202 immediately — no new job is created. The response includes `Idempotency-Replayed: true`.
4. If a partner omits the header, the request is processed without idempotency protection (suitable for test/playground submissions).

**Why Redis (not DB):** Idempotency cache entries are ephemeral and high-read. Redis TTL handles expiry automatically. A Postgres unique constraint (`UNIQUE(partner_id, idempotency_key)`) provides a secondary defence — a duplicate INSERT will fail with a conflict even if the Redis cache warms up differently across instances.

**Partner guidance:** Always send a fresh UUID per logical submission and reuse the same UUID for retries of the exact same submission.

---

## Authentication Design

**Mechanism:** API keys with bcrypt hashing.

**Why API keys over JWTs:**
- Server-to-server integration — no browser token management needed
- Simple to rotate (one endpoint, old key instantly dead)
- No expiry means partners don't manage refresh flows
- Simpler to log and audit per-key

**Key format:** `gw_<32 hex chars>` (e.g. `gw_a1b2c3d4e5f6...`)

**Storage:** Only a bcrypt hash (10 rounds) is stored in the DB. A DB breach cannot reveal live keys.

**Lookup optimisation:** A stored `api_key_prefix` (first 11 chars) narrows the bcrypt candidate set to one row before the expensive hash comparison.

**Signing outgoing webhooks:** Each partner has a unique `webhook_secret` (random 32-byte hex). Outgoing webhooks are signed with HMAC-SHA256 over the JSON body, delivered as `X-Signature-256: sha256=<hex>`.

---

## Storage & Encryption

All uploaded files and generated reports are encrypted at rest using **AES-256-GCM** before being written to disk.

**Format:** `[IV (12 bytes)][Auth Tag (16 bytes)][Ciphertext]`

- IV is randomly generated per file (prevents IV reuse attacks)
- GCM authentication tag detects any tampering with the ciphertext
- The encryption key is a 32-byte value from `ENCRYPTION_KEY` env var
- File paths (not file contents) are stored in PostgreSQL

**Download security:** No file is ever served from a public URL. The download endpoint requires a short-lived JWT (`exp: 1h`) that encodes the job ID, stored path, and filename. After expiry the token is rejected and the partner must re-fetch the job detail for a fresh link.

**Future improvement:** Replace local disk storage with S3 + server-side encryption, using pre-signed URLs for downloads.

---

## Webhook Delivery & Retry Design

### Delivery flow

1. When a job completes, `DeliveryService.scheduleDelivery()` inserts a `webhook_deliveries` row and enqueues a `deliver` job on `webhook-queue`.
2. `DeliveryProcessor` calls `DeliveryService.attemptDelivery()`.
3. The payload is signed (`X-Signature-256`) and POSTed to the partner's `callbackUrl` with a 10 s timeout.
4. On `2xx` → mark `delivered`.
5. On network error or non-`2xx` → mark `failed`, re-enqueue with backoff delay.
6. After **3 attempts** → mark `dead_letter`.

### Backoff schedule

| Attempt | Delay before retry |
|---------|--------------------|
| 1 → 2 | 30 seconds |
| 2 → 3 | 5 minutes |
| After 3 | Dead-lettered (permanent failure) |

### At-least-once guarantee

BullMQ workers acknowledge a job only after the delivery logic completes. If the worker crashes mid-flight, BullMQ re-delivers the queue job. This means a partner **may receive the same webhook more than once** in failure scenarios.

**Partner guidance for idempotent webhook handling:**
```js
// Store processed job IDs in your own database
const jobId = req.headers['x-job-id'];
if (await db.webhooks.exists(jobId)) {
  return res.status(200).json({ status: 'already_processed' });
}
await db.webhooks.markProcessed(jobId);
// ... your business logic
```

### Signature verification

```js
const crypto = require('crypto');
const body = JSON.stringify(req.body); // raw JSON string
const expected = 'sha256=' + crypto
  .createHmac('sha256', process.env.WEBHOOK_SECRET)
  .update(body)
  .digest('hex');

if (!crypto.timingSafeEqual(Buffer.from(req.headers['x-signature-256']), Buffer.from(expected))) {
  return res.status(401).end();
}
```

---

## Testing

### Run all tests

```bash
cd backend
npm test
```

### Test suite coverage

| File | What it tests |
|------|---------------|
| `crypto.util.spec.ts` | AES-256-GCM round-trips, tamper detection, HMAC sign/verify, timing-safe comparison |
| `delivery.service.spec.ts` | Successful delivery, backoff re-enqueue, dead-lettering after maxAttempts, missing callbackUrl, HMAC header presence |
| `jobs.service.spec.ts` | Job creation, invalid JSON metadata, missing files, unsupported MIME, file too large, multi-file storage |

### Testing retry/delivery logic

The delivery tests use mocked `axios` and a mocked BullMQ queue, so no real network or Redis is needed. Key scenarios:

- **Happy path:** `axios.post` resolves with `{ status: 200 }` → DB updated to `delivered`.
- **Retry path:** `axios.post` rejects with a 502 error on attempt 1 → queue re-enqueued with `{ delay: 30000 }`, DB not dead-lettered.
- **Dead-letter path:** `attempt_count` is pre-seeded to 2 (final attempt) → after rejection the delivery is marked `dead_letter` and the queue is NOT called again.
- **No callbackUrl:** Partner row has `callback_url: null` → `axios.post` never called, immediate `dead_letter`.

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | NestJS listen port |
| `NODE_ENV` | `development` | Environment |
| `FRONTEND_URL` | `http://localhost:5173` | CORS allowed origin |
| `DATABASE_URL` | `postgresql://gateway:gateway_secret@localhost:5432/integration_gateway` | PostgreSQL connection string |
| `REDIS_HOST` | `localhost` | Redis host |
| `REDIS_PORT` | `6379` | Redis port |
| `ENCRYPTION_KEY` | *(must set in prod)* | Exactly 32 ASCII chars for AES-256-GCM |
| `JWT_SECRET` | *(must set in prod)* | Signs download tokens |
| `STORAGE_PATH` | `./storage` | Base directory for encrypted files |

---

## What I'd Do With More Time

### Core reliability
- **S3 storage** — replace local disk with S3 + SSE-KMS; pre-signed URLs replace JWT download tokens
- **BullMQ retry config** — configure per-queue backoff at the BullMQ level (not just in application logic) for crash resilience
- **Database transactions** — wrap job creation + attachment insertion in a single Postgres transaction
- **Outbox pattern** — write webhook delivery record in same transaction as job completion to prevent lost deliveries on crash

### Security
- **Admin auth** — lock `POST /v1/partners/register` behind an admin JWT or invite system
- **Rate limiting** — per-partner rate limiter on the submission endpoint
- **Key rotation grace period** — allow two keys simultaneously for zero-downtime rotation
- **Audit log** — append-only log of key usage, job events, and delivery attempts

### Scale
- **Separate worker process** — run `ProcessingProcessor` and `DeliveryProcessor` as independent processes (or containers) to scale independently from the API
- **Horizontal scaling** — BullMQ's Redis-backed queue is already horizontally scalable; just add more worker replicas
- **Webhook delivery queue priority** — separate high-priority and standard lanes

### Observability
- **Structured logging** (Winston/Pino) with trace IDs propagated from request through worker
- **Prometheus metrics** — queue depth, processing duration histogram, delivery success rate
- **Health endpoints** — `GET /health` checking DB + Redis liveness

### Developer experience
- **OpenAPI / Swagger** — NestJS `@nestjs/swagger` for auto-generated interactive docs
- **Webhook log in console** — show delivery attempts and status in the UI
- **Test job presets** — common metadata templates in the Playground
- **E2E tests** — Supertest integration tests covering the full submission → processing → download flow with a real test database
