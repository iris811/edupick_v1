import { Module } from '@nestjs/common';
import { PublicPayController } from './public-pay.controller';
import { StudioController } from './studio.controller';
import { StudioService } from './studio.service';
import { AcademyAccessService } from './academy-access.service';
import { TeamService } from './team.service';
import { PublicTeamController } from './public-team.controller';
import { AutoRemindService } from './auto-remind.service';
import { AttendanceService } from './attendance.service';
import { WaitlistService } from './waitlist.service';
import { ChargesService } from './charges.service';
import { ClassChangesService } from './class-changes.service';
import { PublicJoinService } from './public-join.service';
import { PublicJoinController } from './public-join.controller';
import { BusService } from './bus.service';
import { SupportService } from './support.service';
import { OnboardingService } from './onboarding.service';
import { PushService } from './push.service';
import { BusPublicController } from './bus-public.controller';
import { PublicWaitlistController } from './public-waitlist.controller';

@Module({
  controllers: [StudioController, PublicPayController, PublicWaitlistController, PublicJoinController, BusPublicController, PublicTeamController],
  providers: [StudioService, AcademyAccessService, TeamService, AutoRemindService, AttendanceService, WaitlistService, ChargesService, ClassChangesService, PublicJoinService, BusService, PushService, SupportService, OnboardingService],
  exports: [StudioService, AcademyAccessService],
})
export class StudioModule {}
