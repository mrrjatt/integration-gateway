import { Controller, Get, Param, Res } from '@nestjs/common';
import { Response } from 'express';
import { StorageService } from '../storage/storage.service';

/**
 * GET /v1/download/:token
 *
 * No permanent public URLs. The token is a short-lived JWT (1 h) signed
 * with the server's JWT_SECRET. It encodes the stored path and filename.
 * After expiry, this endpoint returns 404 — partners must re-fetch the job
 * detail to get a fresh token.
 */
@Controller('v1/download')
export class DownloadController {
  constructor(private readonly storageService: StorageService) {}

  @Get(':token')
  download(@Param('token') token: string, @Res() res: Response): void {
    const payload = this.storageService.validateDownloadToken(token);

    const fileBuffer = this.storageService.readFile(payload.storedPath);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${payload.filename}"`,
    );
    res.setHeader('Content-Length', fileBuffer.length);
    res.setHeader('Cache-Control', 'no-store');
    res.end(fileBuffer);
  }
}
