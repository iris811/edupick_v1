import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const SIX_MONTHS_MS = 183 * 24 * 60 * 60 * 1000;

/**
 * 개인정보처리방침의 보유 기간을 지키기 위한 정리 작업(매일 새벽 4시).
 * - 문자 발송 기록, 비밀번호 재설정 인증 기록: 1년 지나면 삭제
 * - 끝난 대기 기록(등록·대기 취소): 6개월 지나면 삭제. 대기 중인 기록은 남긴다
 * - 차량 운행 기록(승하차): 1년 지나면 삭제
 * 기간을 바꾸면 웹의 /privacy(보유 기간)도 함께 고친다.
 */
@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 4 * * *', { timeZone: 'Asia/Seoul' })
  async purgeExpired() {
    const before = new Date(Date.now() - ONE_YEAR_MS);
    const waitlistBefore = new Date(Date.now() - SIX_MONTHS_MS);
    const [messages, resets, busRuns, waitlist] = await this.prisma.$transaction([
      this.prisma.messageLog.deleteMany({ where: { createdAt: { lt: before } } }),
      this.prisma.passwordReset.deleteMany({ where: { createdAt: { lt: before } } }),
      this.prisma.busRun.deleteMany({ where: { startedAt: { lt: before } } }),
      this.prisma.waitlistEntry.deleteMany({
        where: { status: { in: ['ENROLLED', 'CANCELLED'] }, updatedAt: { lt: waitlistBefore } },
      }),
    ]);
    if (messages.count || resets.count || busRuns.count || waitlist.count) {
      this.logger.log(`보유 기간 지난 기록 삭제: 발송 ${messages.count}건, 인증 ${resets.count}건, 대기 ${waitlist.count}건, 차량 운행 ${busRuns.count}건`);
    }
  }
}
