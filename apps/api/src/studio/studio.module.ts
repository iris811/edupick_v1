import { Module } from '@nestjs/common';
import { PublicPayController } from './public-pay.controller';
import { StudioController } from './studio.controller';
import { StudioService } from './studio.service';
import { AutoRemindService } from './auto-remind.service';
import { AttendanceService } from './attendance.service';

@Module({
  controllers: [StudioController, PublicPayController],
  providers: [StudioService, AutoRemindService, AttendanceService],
  exports: [StudioService],
})
export class StudioModule {}
