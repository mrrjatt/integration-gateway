export type JobStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type WebhookStatus = 'pending' | 'delivered' | 'failed' | 'dead_letter';

export interface Partner {
  id: string;
  name: string;
  api_key_hash: string;
  api_key_prefix: string;
  callback_url: string | null;
  webhook_secret: string;
  created_at: Date;
  updated_at: Date;
}

export interface Job {
  id: string;
  partner_id: string;
  idempotency_key: string | null;
  status: JobStatus;
  metadata: Record<string, unknown>;
  error_message: string | null;
  report_path: string | null;
  report_download_token: string | null;
  attempts: number;
  created_at: Date;
  updated_at: Date;
  completed_at: Date | null;
}

export interface JobAttachment {
  id: string;
  job_id: string;
  original_filename: string;
  stored_path: string;
  mime_type: string;
  size_bytes: number;
  encrypted: boolean;
  created_at: Date;
}

export interface WebhookDelivery {
  id: string;
  job_id: string;
  partner_id: string;
  status: WebhookStatus;
  attempt_count: number;
  last_attempt_at: Date | null;
  next_attempt_at: Date | null;
  response_status: number | null;
  response_body: string | null;
  error_message: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface ProcessJobPayload {
  jobId: string;
}

export interface DeliverWebhookPayload {
  deliveryId: string;
}
