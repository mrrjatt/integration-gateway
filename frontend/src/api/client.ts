import axios from 'axios';

const BASE_URL = '/v1';

export function createApiClient(apiKey: string) {
  const client = axios.create({
    baseURL: BASE_URL,
    headers: { 'X-API-Key': apiKey },
  });
  return client;
}

// ── Unauthenticated (registration) ────────────────────────────────────────────
export const publicApi = axios.create({ baseURL: BASE_URL });
