import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { StudioService } from './studio.service';

/** 매일 오전 10시(한국 시간)에 자동 독촉을 돌린다. 밤·새벽에는 보내지 않는다 */
@Injectable()
export class AutoRemindService {
  private readonly logger = new Logger(AutoRemindService.name);

  constructor(private readonly studio: StudioService) {}

  @Cron('0 10 * * *', { timeZone: 'Asia/Seoul' })
  async run() {
    try {
      await this.studio.runAutoReminders();
    } catch (error) {
      this.logger.error('자동 독촉 실패', error instanceof Error ? error.stack : String(error));
    }
  }
}
