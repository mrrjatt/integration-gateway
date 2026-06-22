import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { PartnersService } from '../../partners/partners.service';

/**
 * Validates the X-API-Key header, resolves the partner, and attaches it
 * to the request as `req.partner` for downstream use.
 *
 * Choice rationale: API keys over JWTs for server-to-server integration
 * because they are simpler to rotate, log, and revoke. Partners store
 * the key securely and send it on every request — there is no token expiry
 * to manage. We store only a bcrypt hash in the DB so a DB breach doesn't
 * expose live keys.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly partnersService: PartnersService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const apiKey = request.headers['x-api-key'];

    if (!apiKey || typeof apiKey !== 'string') {
      throw new UnauthorizedException({
        message: 'Missing X-API-Key header',
        code: 'MISSING_API_KEY',
      });
    }

    const partner = await this.partnersService.validateApiKey(apiKey);
    if (!partner) {
      throw new UnauthorizedException({
        message: 'Invalid or revoked API key',
        code: 'INVALID_API_KEY',
      });
    }

    // Attach to request for controllers and interceptors
    (request as Request & { partner: typeof partner }).partner = partner;
    return true;
  }
}
