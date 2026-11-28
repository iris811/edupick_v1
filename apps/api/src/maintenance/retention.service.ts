import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * 개인정보처리방침의 보유 기간을 지키기 위한 정리 작업(매일 새벽 4시).
 * - 문자 발송 기록, 비밀번호 재설정 인증 기록: 1년 지나면 삭제
 * 기간을 바꾸면 웹의 /privacy(보유 기간)도 함께 고친다.
 */
@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 4 * * *', { timeZone: 'Asia/Seoul' })
  async purgeExpired() {
    const before = new Date(Date.now() - ONE_YEAR_MS);
    const [messages, resets] = await this.prisma.$transaction([
      this.prisma.messageLog.deleteMany({ where: { createdAt: { lt: before } } }),
      this.prisma.passwordReset.deleteMany({ where: { createdAt: { lt: before } } }),
    ]);
    if (messages.count || resets.count) {
      this.logger.log(`보유 기간 지난 기록 삭제: 발송 ${messages.count}건, 인증 ${resets.count}건`);
    }
  }
}
