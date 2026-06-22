import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, EMPTY } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request, Response } from 'express';
import { RedisService } from '../../redis/redis.service';
import { Partner } from '../../types';

const TTL_SECONDS = 86_400; // 24 h

/**
 * Idempotency mechanism:
 *
 * Partners send an `Idempotency-Key: <uuid>` header on every submission.
 * On first receipt we process normally and cache the 202 response body in
 * Redis under `idempotency:{partnerId}:{key}` for 24 hours.
 * On any retry with the same key within that window we return the cached
 * response immediately with `Idempotency-Replayed: true` — no new job is
 * created.
 *
 * If a partner omits the header, the request is processed without
 * idempotency protection (useful for playground / test submissions).
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly redis: RedisService) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { partner: Partner }>();
    const res = http.getResponse<Response>();

    const key = req.headers['idempotency-key'];
    if (!key || typeof key !== 'string' || !req.partner) {
      return next.handle();
    }

    const cacheKey = `idempotency:${req.partner.id}:${key}`;
    const cached = await this.redis.get(cacheKey);

    if (cached) {
      res.setHeader('Idempotency-Replayed', 'true');
      res.status(202).json(JSON.parse(cached));
      return EMPTY;
    }

    return next.handle().pipe(
      tap(async (data: unknown) => {
        await this.redis.setex(cacheKey, TTL_SECONDS, JSON.stringify(data));
      }),
    );
  }
}
