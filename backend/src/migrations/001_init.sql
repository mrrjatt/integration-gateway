-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ─── Partners ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS partners (
  id              UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  name            VARCHAR(255) NOT NULL,
  -- We store only a bcrypt hash — plaintext key is shown once at registration
  api_key_hash    VARCHAR(255) NOT NULL UNIQUE,
  -- First 11 chars (e.g. "gw_a1b2c3d4") used to narrow DB lookup before bcrypt
  api_key_prefix  VARCHAR(20)  NOT NULL,
  callback_url    TEXT,
  -- Per-partner secret for signing outgoing webhook payloads (HMAC-SHA256)
  webhook_secret  VARCHAR(255) NOT NULL,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ─── Jobs ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS jobs (
  id                    UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  partner_id            UUID        NOT NULL REFERENCES partners(id),
  -- Idempotency key from the Idempotency-Key header; deduplicates retries
  idempotency_key       VARCHAR(255),
  -- pending → processing → completed | failed
  status                VARCHAR(50) NOT NULL DEFAULT 'pending',
  metadata              JSONB       NOT NULL DEFAULT '{}',
  error_message         TEXT,
  -- Relative path of the encrypted report on disk (or future S3 key)
  report_path           TEXT,
  -- Short-lived signed JWT granting one-time report download access
  report_download_token TEXT,
  attempts              INTEGER     NOT NULL DEFAULT 0,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at          TIMESTAMPTZ,

  CONSTRAINT unique_partner_idempotency UNIQUE (partner_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_jobs_partner_id ON jobs(partner_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status     ON jobs(status);

-- ─── Job Attachments ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS job_attachments (
  id                UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  job_id            UUID         NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  original_filename VARCHAR(255) NOT NULL,
  stored_path       TEXT         NOT NULL,
  mime_type         VARCHAR(100) NOT NULL,
  size_bytes        BIGINT       NOT NULL,
  encrypted         BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attachments_job_id ON job_attachments(job_id);

-- ─── Webhook Deliveries ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id               UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  job_id           UUID        NOT NULL REFERENCES jobs(id),
  partner_id       UUID        NOT NULL REFERENCES partners(id),
  -- pending → delivered  (happy path)
  -- pending → failed → dead_letter  (after maxAttempts)
  status           VARCHAR(50) NOT NULL DEFAULT 'pending',
  attempt_count    INTEGER     NOT NULL DEFAULT 0,
  last_attempt_at  TIMESTAMPTZ,
  next_attempt_at  TIMESTAMPTZ,
  response_status  INTEGER,
  response_body    TEXT,
  error_message    TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_job_id       ON webhook_deliveries(job_id);
CREATE INDEX IF NOT EXISTS idx_webhook_status       ON webhook_deliveries(status);
CREATE INDEX IF NOT EXISTS idx_webhook_next_attempt ON webhook_deliveries(next_attempt_at)
  WHERE status = 'pending';
