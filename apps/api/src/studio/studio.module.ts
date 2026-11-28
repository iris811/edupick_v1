import { Module } from '@nestjs/common';
import { PublicPayController } from './public-pay.controller';
import { StudioController } from './studio.controller';
import { StudioService } from './studio.service';
import { AutoRemindService } from './auto-remind.service';
import { AttendanceService } from './attendance.service';
import { WaitlistService } from './waitlist.service';
import { ChargesService } from './charges.service';
import { ClassChangesService } from './class-changes.service';
import { PublicJoinService } from './public-join.service';
import { PublicJoinController } from './public-join.controller';
import { PublicWaitlistController } from './public-waitlist.controller';

@Module({
  controllers: [StudioController, PublicPayController, PublicWaitlistController, PublicJoinController],
  providers: [StudioService, AutoRemindService, AttendanceService, WaitlistService, ChargesService, ClassChangesService, PublicJoinService],
  exports: [StudioService],
})
export class StudioModule {}
