import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const ONE_YEAR_MS = 365 * DAY_MS;
const SIX_MONTHS_MS = 183 * DAY_MS;
const TWO_YEARS_MS = 2 * ONE_YEAR_MS;
const FIVE_YEARS_MS = 5 * ONE_YEAR_MS;

/**
 * 개인정보처리방침의 보유 기간을 지키기 위한 정리 작업(매일 새벽 4시).
 * - 문자 발송 기록, 비밀번호 재설정·운영자 인증 기록: 1년 지나면 삭제
 * - 끝난 대기 기록(등록·대기 취소): 6개월 지나면 삭제. 대기 중인 기록은 남긴다
 * - 차량 운행 기록(승하차): 1년 지나면 삭제
 * - 오류 기록: 마지막으로 난 뒤 1년, 완료된 운영팀 요청: 완료 뒤 1년
 * - 운영자 작업·열람 기록: 2년(개인정보 접속기록)
 * - 에듀픽 이용료 청구서: 5년(전자상거래법 대금 결제 기록)
 * 기간을 바꾸면 웹의 /privacy(보유 기간)도 함께 고친다.
 */
@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 4 * * *', { timeZone: 'Asia/Seoul' })
  async purgeExpired() {
    const now = Date.now();
    const before = new Date(now - ONE_YEAR_MS);
    const waitlistBefore = new Date(now - SIX_MONTHS_MS);
    const [messages, resets, busRuns, waitlist, otps, errors, requests, audit, platformInvoices] = await this.prisma.$transaction([
      this.prisma.messageLog.deleteMany({ where: { createdAt: { lt: before } } }),
      this.prisma.passwordReset.deleteMany({ where: { createdAt: { lt: before } } }),
      this.prisma.busRun.deleteMany({ where: { startedAt: { lt: before } } }),
      this.prisma.waitlistEntry.deleteMany({
        where: { status: { in: ['ENROLLED', 'CANCELLED'] }, updatedAt: { lt: waitlistBefore } },
      }),
      this.prisma.adminOtp.deleteMany({ where: { createdAt: { lt: before } } }),
      this.prisma.errorEvent.deleteMany({ where: { lastSeenAt: { lt: before } } }),
      this.prisma.supportRequest.deleteMany({ where: { status: 'DONE', doneAt: { lt: before } } }),
      this.prisma.adminAuditLog.deleteMany({ where: { createdAt: { lt: new Date(now - TWO_YEARS_MS) } } }),
      this.prisma.platformInvoice.deleteMany({ where: { periodEnd: { lt: new Date(now - FIVE_YEARS_MS) } } }),
    ]);
    const counts = { 발송: messages.count, 인증: resets.count + otps.count, 대기: waitlist.count, '차량 운행': busRuns.count, 오류: errors.count, 요청: requests.count, '운영자 기록': audit.count, '이용료 청구서': platformInvoices.count };
    if (Object.values(counts).some(Boolean)) {
      this.logger.log(`보유 기간 지난 기록 삭제: ${Object.entries(counts).map(([key, value]) => `${key} ${value}건`).join(', ')}`);
    }
  }
}
