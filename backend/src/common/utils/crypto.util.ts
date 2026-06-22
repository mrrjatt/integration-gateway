import * as crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;   // 96-bit IV recommended for GCM
const TAG_LENGTH = 16;  // 128-bit authentication tag

/**
 * Encrypts `data` with AES-256-GCM.
 * Output layout: [ IV(12) | AuthTag(16) | Ciphertext ]
 */
export function encrypt(data: Buffer, keyHex: string): Buffer {
  const key = Buffer.from(keyHex.padEnd(32, '0').slice(0, 32));
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([iv, tag, ciphertext]);
}

/**
 * Decrypts data produced by `encrypt`.
 */
export function decrypt(data: Buffer, keyHex: string): Buffer {
  const key = Buffer.from(keyHex.padEnd(32, '0').slice(0, 32));
  const iv = data.subarray(0, IV_LENGTH);
  const tag = data.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const ciphertext = data.subarray(IV_LENGTH + TAG_LENGTH);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

/**
 * HMAC-SHA256 signature in the format "sha256=<hex>".
 * Partners can verify this with the same operation using their webhook_secret.
 */
export function hmacSign(payload: string, secret: string): string {
  return `sha256=${crypto.createHmac('sha256', secret).update(payload).digest('hex')}`;
}

/** Constant-time comparison to prevent timing attacks. */
export function hmacVerify(payload: string, secret: string, signature: string): boolean {
  const expected = Buffer.from(hmacSign(payload, secret));
  const received = Buffer.from(signature);
  if (expected.length !== received.length) return false;
  try {
    return crypto.timingSafeEqual(expected, received);
  } catch {
    return false;
  }
}

/** Generates a cryptographically random hex string. */
export function randomHex(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}
