import { Module } from '@nestjs/common';
import { PublicPayController } from './public-pay.controller';
import { StudioController } from './studio.controller';
import { StudioService } from './studio.service';
import { AutoRemindService } from './auto-remind.service';

@Module({
  controllers: [StudioController, PublicPayController],
  providers: [StudioService, AutoRemindService],
  exports: [StudioService],
})
export class StudioModule {}
