export default () => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',

  database: {
    url:
      process.env.DATABASE_URL ??
      'postgresql://gateway:gateway_secret@localhost:5432/integration_gateway',
  },

  redis: {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
  },

  security: {
    // Pad/truncate to exactly 32 bytes for AES-256-GCM
    encryptionKey: (process.env.ENCRYPTION_KEY ?? '12345678901234567890123456789012')
      .padEnd(32, '0')
      .slice(0, 32),
    jwtSecret: process.env.JWT_SECRET ?? 'dev-jwt-secret-change-in-prod',
    downloadTokenTtlSeconds: 3600, // 1 hour
  },

  storage: {
    path: process.env.STORAGE_PATH ?? './storage',
    maxFileSizeBytes: 25 * 1024 * 1024, // 25 MB
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'],
  },

  webhook: {
    maxAttempts: 3,
    // Backoff delays in ms: 30s, 5 min, 30 min
    backoffDelays: [30_000, 300_000, 1_800_000],
  },
});
