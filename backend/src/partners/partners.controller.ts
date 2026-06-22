import {
  Controller,
  Post,
  Get,
  Body,
  Patch,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { IsString, IsUrl, IsOptional, MinLength } from 'class-validator';
import { PartnersService } from './partners.service';
import { ApiKeyGuard } from '../common/guards/api-key.guard';
import { Partner } from '../types';
import { Request } from 'express';

class CreatePartnerDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsUrl()
  callbackUrl?: string;
}

class UpdateCallbackDto {
  @IsUrl()
  callbackUrl!: string;
}

type AuthReq = Request & { partner: Partner };

@Controller('v1/partners')
export class PartnersController {
  constructor(private readonly partnersService: PartnersService) {}

  /**
   * Self-service registration (open in dev; lock behind admin auth in prod).
   * Returns the plaintext API key — shown exactly once.
   */
  @Post('register')
  async register(@Body() dto: CreatePartnerDto) {
    const { partner, apiKey } = await this.partnersService.create(
      dto.name,
      dto.callbackUrl,
    );
    return {
      partnerId: partner.id,
      name: partner.name,
      apiKeyPrefix: partner.api_key_prefix,
      // Shown once — store it immediately, it cannot be recovered
      apiKey,
      callbackUrl: partner.callback_url,
      createdAt: partner.created_at,
    };
  }

  @UseGuards(ApiKeyGuard)
  @Get('me')
  async getMe(@Req() req: AuthReq) {
    const p = req.partner;
    return {
      partnerId: p.id,
      name: p.name,
      apiKeyPrefix: p.api_key_prefix,
      callbackUrl: p.callback_url,
      createdAt: p.created_at,
    };
  }

  @UseGuards(ApiKeyGuard)
  @Post('me/regenerate-key')
  @HttpCode(HttpStatus.OK)
  async regenerateKey(@Req() req: AuthReq) {
    const { apiKey } = await this.partnersService.regenerateKey(req.partner.id);
    return { apiKey };
  }

  @UseGuards(ApiKeyGuard)
  @Patch('me/callback-url')
  async updateCallbackUrl(@Req() req: AuthReq, @Body() dto: UpdateCallbackDto) {
    const partner = await this.partnersService.updateCallbackUrl(
      req.partner.id,
      dto.callbackUrl,
    );
    return { callbackUrl: partner.callback_url };
  }
}
