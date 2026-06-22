import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { DatabaseService } from '../database/database.service';
import { randomHex } from '../common/utils/crypto.util';
import { Partner } from '../types';

const BCRYPT_ROUNDS = 10;

@Injectable()
export class PartnersService {
  constructor(private readonly db: DatabaseService) {}

  /**
   * Registers a new partner and returns the plaintext API key exactly once.
   * We store only the bcrypt hash — even the platform operator cannot
   * retrieve the original key after this call.
   */
  async create(name: string, callbackUrl?: string): Promise<{ partner: Partner; apiKey: string }> {
    // Format: gw_<32 hex chars>
    const rawKey = `gw_${randomHex(16)}`;
    const apiKeyHash = await bcrypt.hash(rawKey, BCRYPT_ROUNDS);
    const apiKeyPrefix = rawKey.slice(0, 11); // "gw_" + 8 chars

    // Per-partner secret for HMAC-signing outgoing webhooks
    const webhookSecret = randomHex(32);

    const { rows } = await this.db.query<Partner>(
      `INSERT INTO partners (name, api_key_hash, api_key_prefix, callback_url, webhook_secret)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [name, apiKeyHash, apiKeyPrefix, callbackUrl ?? null, webhookSecret],
    );

    return { partner: rows[0], apiKey: rawKey };
  }

  async findById(id: string): Promise<Partner | null> {
    const { rows } = await this.db.query<Partner>(
      'SELECT * FROM partners WHERE id = $1',
      [id],
    );
    return rows[0] ?? null;
  }

  /**
   * Validates an incoming API key by hashing it and comparing against all
   * stored bcrypt hashes. This is O(n partners) but bcrypt makes brute-force
   * infeasible. For scale, add a `api_key_prefix` index lookup first.
   */
  async validateApiKey(rawKey: string): Promise<Partner | null> {
    // Optimise: narrow candidates by prefix before bcrypt comparison
    const prefix = rawKey.slice(0, 11);
    const { rows } = await this.db.query<Partner>(
      'SELECT * FROM partners WHERE api_key_prefix = $1',
      [prefix],
    );

    for (const partner of rows) {
      const match = await bcrypt.compare(rawKey, partner.api_key_hash);
      if (match) return partner;
    }
    return null;
  }

  /** Rotates the API key — old key immediately stops working. */
  async regenerateKey(partnerId: string): Promise<{ apiKey: string }> {
    const partner = await this.findById(partnerId);
    if (!partner) throw new NotFoundException('Partner not found');

    const rawKey = `gw_${randomHex(16)}`;
    const apiKeyHash = await bcrypt.hash(rawKey, BCRYPT_ROUNDS);
    const apiKeyPrefix = rawKey.slice(0, 11);

    await this.db.query(
      `UPDATE partners SET api_key_hash=$1, api_key_prefix=$2, updated_at=NOW()
       WHERE id=$3`,
      [apiKeyHash, apiKeyPrefix, partnerId],
    );

    return { apiKey: rawKey };
  }

  async updateCallbackUrl(partnerId: string, callbackUrl: string): Promise<Partner> {
    const { rows } = await this.db.query<Partner>(
      `UPDATE partners SET callback_url=$1, updated_at=NOW() WHERE id=$2 RETURNING *`,
      [callbackUrl, partnerId],
    );
    if (!rows[0]) throw new NotFoundException('Partner not found');
    return rows[0];
  }
}
