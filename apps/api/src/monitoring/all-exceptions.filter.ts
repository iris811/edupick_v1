import { ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { HttpServer } from '@nestjs/common';
import { Request } from 'express';
import { Sentry, sentryEnabled } from './sentry';
import { ErrorStoreService } from './error-store.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 5xx(예상하지 못한 오류)만 로그·Sentry·운영자 오류 화면으로 보낸다. 4xx는 사용자 입력 문제라 보내지 않는다 */
@Catch()
export class AllExceptionsFilter extends BaseExceptionFilter {
  private readonly logger = new Logger('Unhandled');

  constructor(
    applicationRef: HttpServer,
    private readonly store?: ErrorStoreService,
  ) {
    super(applicationRef);
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500) {
      const req = host.switchToHttp().getRequest<Request>();
      const route = req ? `${req.method} ${req.route?.path ?? req.path}` : 'unknown';
      this.logger.error(`${route} → ${status}`, exception instanceof Error ? exception.stack : String(exception));
      if (sentryEnabled()) {
        Sentry.withScope((scope) => {
          scope.setTag('route', route);
          Sentry.captureException(exception);
        });
      }
      const param = req?.params?.academyId;
      const academyId = typeof param === 'string' ? param : undefined;
      this.store?.record({
        source: 'api',
        route,
        status,
        message: exception instanceof Error ? `${exception.name}: ${exception.message}` : String(exception),
        stack: exception instanceof Error ? exception.stack : null,
        userId: ((req as unknown as { user?: { id?: string } })?.user?.id as string | undefined) ?? null,
        academyId: academyId && UUID.test(academyId) ? academyId : null,
      });
    }
    super.catch(exception, host);
  }
}
