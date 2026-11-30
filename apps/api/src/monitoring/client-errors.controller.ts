import { Body, Controller, HttpCode, Logger, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Sentry, sentryEnabled } from './sentry';
import { ErrorStoreService } from './error-store.service';

export class ClientErrorDto {
  @IsString() @MaxLength(500) message: string;
  @IsOptional() @IsString() @MaxLength(4000) stack?: string;
  @IsOptional() @IsString() @MaxLength(300) url?: string;
  @IsOptional() @IsString() @MaxLength(100) digest?: string;
}

/** 웹 화면에서 난 오류를 받아 로그·Sentry로 넘긴다(웹은 Sentry 키를 따로 두지 않는다) */
@ApiTags('Monitoring')
@Controller('client-errors')
export class ClientErrorsController {
  private readonly logger = new Logger('ClientError');

  constructor(private readonly store: ErrorStoreService) {}

  @Post()
  @HttpCode(204)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: '웹 화면 오류 보고' })
  report(@Body() dto: ClientErrorDto) {
    this.logger.warn(`${dto.url ?? '-'} ${dto.message}`);
    this.store.record({ source: 'web', route: dto.url ?? '-', message: dto.message, stack: dto.stack });
    if (sentryEnabled()) {
      Sentry.withScope((scope) => {
        scope.setTag('source', 'web');
        if (dto.url) scope.setTag('url', dto.url);
        if (dto.digest) scope.setTag('digest', dto.digest);
        const error = new Error(dto.message);
        error.name = 'ClientError';
        if (dto.stack) error.stack = dto.stack;
        Sentry.captureException(error);
      });
    }
  }
}
