import { ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Request } from 'express';
import { Sentry, sentryEnabled } from './sentry';

/** 5xx(예상하지 못한 오류)만 로그와 Sentry로 보낸다. 4xx는 사용자 입력 문제라 보내지 않는다 */
@Catch()
export class AllExceptionsFilter extends BaseExceptionFilter {
  private readonly logger = new Logger('Unhandled');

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
    }
    super.catch(exception, host);
  }
}
