import * as Sentry from '@sentry/node';

/**
 * SENTRY_DSN이 있으면 Sentry를 켠다. 없으면 아무것도 하지 않고 오류는 로그에만 남는다.
 * 성능 추적은 끄고 오류만 모은다(무료 한도 절약).
 */
export function initSentry() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
    tracesSampleRate: 0,
    sendDefaultPii: false,
  });
  return true;
}

export const sentryEnabled = () => Boolean(process.env.SENTRY_DSN);
export { Sentry };
