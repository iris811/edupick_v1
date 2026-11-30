import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

export interface ErrorReport {
  source: 'api' | 'web';
  route: string;
  message: string;
  stack?: string | null;
  status?: number | null;
  userId?: string | null;
  academyId?: string | null;
}

/** 로그인 없이 받는 화면 오류는 새 종류를 하루 이만큼까지만 만든다 */
export const WEB_NEW_KINDS_PER_DAY = 200;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * 경로의 ID·링크 토큰을 지워 같은 화면 오류끼리 묶는다.
 * 예: /pay/Abc123…(토큰) → /pay/:token, /studio/students/<uuid> → /studio/students/:id
 */
export function normalizeRoute(route: string) {
  return route
    .split('?')[0]
    .replace(UUID, ':id')
    .split('/')
    .map((part) => (/^[A-Za-z0-9_-]{16,}$/.test(part) ? ':token' : /^\d+$/.test(part) ? ':n' : part))
    .join('/')
    .slice(0, 300);
}

/** 메시지 안의 ID·숫자를 지워 같은 종류로 묶는다 */
export function normalizeMessage(message: string) {
  return message.replace(UUID, ':id').replace(/\d{3,}/g, ':n').slice(0, 300);
}

export function errorFingerprint(report: Pick<ErrorReport, 'source' | 'route' | 'message'>) {
  return createHash('sha1')
    .update(`${report.source}|${normalizeRoute(report.route)}|${normalizeMessage(report.message.split('\n')[0])}`)
    .digest('hex');
}

/**
 * 오류를 DB(ErrorEvent)에 모은다. 운영자 화면 ‘오류’에서 본다.
 * 기록이 실패해도 원래 응답에는 영향을 주지 않는다.
 */
@Injectable()
export class ErrorStoreService {
  private readonly logger = new Logger('ErrorStore');

  constructor(private readonly prisma: PrismaService) {}

  record(report: ErrorReport) {
    void this.recordAsync(report).catch((error: unknown) => this.logger.warn(`오류 기록 실패: ${error instanceof Error ? error.message : String(error)}`));
  }

  private async recordAsync(report: ErrorReport) {
    // 화면 오류 보고는 로그인 없이 받으므로, 새 종류는 하루 WEB_NEW_KINDS_PER_DAY개까지만 만든다(가짜 보고로 목록이 넘치지 않게)
    if (report.source === 'web') {
      const fingerprint = errorFingerprint(report);
      const known = await this.prisma.errorEvent.findUnique({ where: { fingerprint }, select: { id: true } });
      if (!known) {
        const fresh = await this.prisma.errorEvent.count({ where: { source: 'web', firstSeenAt: { gte: new Date(Date.now() - 24 * 3600_000) } } });
        if (fresh >= WEB_NEW_KINDS_PER_DAY) return;
      }
    }
    const now = new Date();
    const route = normalizeRoute(report.route);
    const message = report.message.slice(0, 500);
    const data = {
      stack: report.stack?.slice(0, 4000) ?? null,
      status: report.status ?? null,
      lastSeenAt: now,
      lastUserId: report.userId ?? null,
      lastAcademyId: report.academyId ?? null,
    };
    await this.prisma.errorEvent.upsert({
      where: { fingerprint: errorFingerprint(report) },
      create: { fingerprint: errorFingerprint(report), source: report.source, route, message, ...data },
      // 해결로 표시했던 오류가 다시 나면 ‘해결’을 푼다
      update: { ...data, message, count: { increment: 1 }, resolvedAt: null, resolvedBy: null },
    });
  }
}
