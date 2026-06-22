export type JobStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface Job {
  jobId: string;
  status: JobStatus;
  idempotencyKey: string | null;
  metadata: Record<string, unknown>;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface Attachment {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface JobDetail extends Job {
  errorMessage: string | null;
  attachments: Attachment[];
  downloadUrl: string | null;
}

export interface PartnerProfile {
  partnerId: string;
  name: string;
  apiKeyPrefix: string;
  callbackUrl: string | null;
  createdAt: string;
}

export interface RegisterResponse {
  partnerId: string;
  name: string;
  apiKeyPrefix: string;
  apiKey: string;
  callbackUrl: string | null;
  createdAt: string;
}
