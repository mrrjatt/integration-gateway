import { encrypt, decrypt, hmacSign, hmacVerify, randomHex } from '../common/utils/crypto.util';

const TEST_KEY = '12345678901234567890123456789012';

describe('Crypto utilities', () => {
  describe('encrypt / decrypt', () => {
    it('round-trips arbitrary binary data', () => {
      const original = Buffer.from('Hello, AES-256-GCM!');
      expect(decrypt(encrypt(original, TEST_KEY), TEST_KEY)).toEqual(original);
    });

    it('produces different ciphertext each call due to random IV', () => {
      const data = Buffer.from('same input');
      expect(encrypt(data, TEST_KEY)).not.toEqual(encrypt(data, TEST_KEY));
    });

    it('throws when ciphertext is tampered', () => {
      const enc = encrypt(Buffer.from('sensitive'), TEST_KEY);
      enc[30] ^= 0xff;
      expect(() => decrypt(enc, TEST_KEY)).toThrow();
    });

    it('throws when auth tag is corrupted', () => {
      const enc = encrypt(Buffer.from('sensitive'), TEST_KEY);
      enc[12] ^= 0x01;
      expect(() => decrypt(enc, TEST_KEY)).toThrow();
    });

    it('handles a 1 MB buffer', () => {
      const large = Buffer.alloc(1024 * 1024, 0xab);
      expect(decrypt(encrypt(large, TEST_KEY), TEST_KEY)).toEqual(large);
    });
  });

  describe('hmacSign / hmacVerify', () => {
    it('produces a sha256= prefixed hex string', () => {
      expect(hmacSign('payload', 'secret')).toMatch(/^sha256=[a-f0-9]{64}$/);
    });

    it('verifies a valid signature', () => {
      const payload = JSON.stringify({ jobId: 'abc', status: 'completed' });
      const secret = 'webhook-secret';
      expect(hmacVerify(payload, secret, hmacSign(payload, secret))).toBe(true);
    });

    it('rejects a tampered payload', () => {
      const sig = hmacSign('original', 'secret');
      expect(hmacVerify('tampered', 'secret', sig)).toBe(false);
    });

    it('rejects a wrong secret', () => {
      const sig = hmacSign('hello', 'correct-secret');
      expect(hmacVerify('hello', 'wrong-secret', sig)).toBe(false);
    });
  });

  describe('randomHex', () => {
    it('returns correct length', () => {
      expect(randomHex(16)).toHaveLength(32);
      expect(randomHex(32)).toHaveLength(64);
    });

    it('returns different values each call', () => {
      expect(randomHex()).not.toBe(randomHex());
    });
  });
});
