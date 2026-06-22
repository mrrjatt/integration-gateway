import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import * as jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { encrypt, decrypt } from '../common/utils/crypto.util';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly storagePath: string;
  private readonly encryptionKey: string;
  private readonly jwtSecret: string;
  private readonly downloadTokenTtl: number;

  constructor(private readonly config: ConfigService) {
    this.storagePath = path.resolve(this.config.get<string>('storage.path') ?? './storage');
    this.encryptionKey = this.config.get<string>('security.encryptionKey')!;
    this.jwtSecret = this.config.get<string>('security.jwtSecret')!;
    this.downloadTokenTtl = this.config.get<number>('security.downloadTokenTtlSeconds') ?? 3600;

    // Ensure the root storage directory exists
    if (!fs.existsSync(this.storagePath)) {
      fs.mkdirSync(this.storagePath, { recursive: true });
    }
  }

  private getFullPath(storedPath: string): string {
    if (path.isAbsolute(storedPath)) {
      return storedPath;
    }
    return path.resolve(this.storagePath, storedPath);
  }

  /**
   * Encrypts and stores an uploaded partner attachment.
   * Returns a relative path to store in the database.
   */
  async storeAttachment(jobId: string, file: Express.Multer.File): Promise<string> {
    const jobDir = path.join(this.storagePath, jobId);
    if (!fs.existsSync(jobDir)) {
      fs.mkdirSync(jobDir, { recursive: true });
    }

    const filename = `attachment-${uuidv4()}${path.extname(file.originalname)}`;
    const relativePath = path.join(jobId, filename);
    const absolutePath = path.join(jobDir, filename);

    const encryptedData = encrypt(file.buffer, this.encryptionKey);
    fs.writeFileSync(absolutePath, encryptedData);

    this.logger.log(`Stored encrypted attachment: ${relativePath}`);
    return relativePath;
  }

  /**
   * Encrypts and stores the generated PDF report.
   * Returns a relative path to store in the database.
   */
  async storeReport(jobId: string, pdfBuffer: Buffer): Promise<string> {
    const jobDir = path.join(this.storagePath, jobId);
    if (!fs.existsSync(jobDir)) {
      fs.mkdirSync(jobDir, { recursive: true });
    }

    const filename = `report-${uuidv4()}.pdf`;
    const relativePath = path.join(jobId, filename);
    const absolutePath = path.join(jobDir, filename);

    const encryptedData = encrypt(pdfBuffer, this.encryptionKey);
    fs.writeFileSync(absolutePath, encryptedData);

    this.logger.log(`Stored encrypted report: ${relativePath}`);
    return relativePath;
  }

  /**
   * Reads a stored file and decrypts it.
   */
  readFile(storedPath: string): Buffer {
    const absolutePath = this.getFullPath(storedPath);
    if (!fs.existsSync(absolutePath)) {
      throw new BadRequestException({
        message: 'File not found on storage',
        code: 'FILE_NOT_FOUND',
      });
    }

    const encryptedData = fs.readFileSync(absolutePath);
    try {
      return decrypt(encryptedData, this.encryptionKey);
    } catch (err) {
      this.logger.error(`Decryption failed for file ${storedPath}`, err.stack);
      throw new BadRequestException({
        message: 'Failed to decrypt and read stored file',
        code: 'DECRYPTION_FAILED',
      });
    }
  }

  /**
   * Generates a short-lived signed JWT for report download.
   */
  generateDownloadToken(jobId: string, storedPath: string, filename: string): string {
    return jwt.sign(
      { jobId, storedPath, filename },
      this.jwtSecret,
      { expiresIn: this.downloadTokenTtl },
    );
  }

  /**
   * Decodes and validates the download token.
   * Throws an exception if the token is invalid or expired.
   */
  validateDownloadToken(token: string): { jobId: string; storedPath: string; filename: string } {
    try {
      const decoded = jwt.verify(token, this.jwtSecret) as {
        jobId: string;
        storedPath: string;
        filename: string;
      };
      return {
        jobId: decoded.jobId,
        storedPath: decoded.storedPath,
        filename: decoded.filename,
      };
    } catch (err) {
      const msg = err instanceof jwt.TokenExpiredError ? 'Download token expired' : 'Invalid download token';
      const code = err instanceof jwt.TokenExpiredError ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN';
      throw new BadRequestException({
        message: msg,
        code,
      });
    }
  }
}
