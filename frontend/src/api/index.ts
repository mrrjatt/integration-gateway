import { createApiClient, publicApi } from './client';
import { Job, JobDetail, PartnerProfile, RegisterResponse } from '../types';

// ── Partners ─────────────────────────────────────────────────────────────────

export async function registerPartner(
  name: string,
  callbackUrl?: string,
): Promise<RegisterResponse> {
  const { data } = await publicApi.post('/partners/register', { name, callbackUrl });
  return data;
}

export async function getPartnerProfile(apiKey: string): Promise<PartnerProfile> {
  const { data } = await createApiClient(apiKey).get('/partners/me');
  return data;
}

export async function regenerateApiKey(apiKey: string): Promise<{ apiKey: string }> {
  const { data } = await createApiClient(apiKey).post('/partners/me/regenerate-key');
  return data;
}

export async function updateCallbackUrl(
  apiKey: string,
  callbackUrl: string,
): Promise<{ callbackUrl: string }> {
  const { data } = await createApiClient(apiKey).patch('/partners/me/callback-url', {
    callbackUrl,
  });
  return data;
}

// ── Jobs ─────────────────────────────────────────────────────────────────────

export async function listJobs(apiKey: string): Promise<Job[]> {
  const { data } = await createApiClient(apiKey).get('/jobs');
  return data;
}

export async function getJob(apiKey: string, jobId: string): Promise<JobDetail> {
  const { data } = await createApiClient(apiKey).get(`/jobs/${jobId}`);
  return data;
}

export async function submitJob(
  apiKey: string,
  metadata: Record<string, unknown>,
  files: File[],
  idempotencyKey?: string,
): Promise<{ jobId: string; status: string; statusUrl: string }> {
  const form = new FormData();
  form.append('metadata', JSON.stringify(metadata));
  files.forEach((f) => form.append('files', f));

  const headers: Record<string, string> = { 'X-API-Key': apiKey };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  const { data } = await createApiClient(apiKey).post('/jobs', form, { headers });
  return data;
}

export async function retriggerWebhook(apiKey: string, jobId: string): Promise<void> {
  await createApiClient(apiKey).post(`/jobs/${jobId}/webhook`);
}
