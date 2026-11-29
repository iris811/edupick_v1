import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { StudioService } from './studio.service';

/** 매일 오전 10시(한국 시간): 납부일 자동 안내 → 미납 자동 안내(다시 안내). 밤·새벽에는 보내지 않는다 */
@Injectable()
export class AutoRemindService {
  private readonly logger = new Logger(AutoRemindService.name);

  constructor(private readonly studio: StudioService) {}

  @Cron('0 10 * * *', { timeZone: 'Asia/Seoul' })
  async run() {
    try {
      await this.studio.runAutoInvoices();
    } catch (error) {
      this.logger.error('납부일 자동 안내 실패', error instanceof Error ? error.stack : String(error));
    }
    try {
      await this.studio.runAutoReminders();
    } catch (error) {
      this.logger.error('미납 자동 안내 실패', error instanceof Error ? error.stack : String(error));
    }
  }
}
