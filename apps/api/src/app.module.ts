import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { MonitoringModule } from './monitoring/monitoring.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { AdminModule } from './admin/admin.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UserModule } from './user/user.module';
import { AcademyModule } from './academy/academy.module';
import { ClassModule } from './class/class.module';
import { EnrollmentModule } from './enrollment/enrollment.module';
import { CalendarModule } from './calendar/calendar.module';
import { PaymentModule } from './payment/payment.module';
import { NotificationModule } from './notification/notification.module';
import { MessagingModule } from './messaging/messaging.module';
import { MailModule } from './mail/mail.service';
import { StudioModule } from './studio/studio.module';
import { SubscriptionModule } from './subscription/subscription.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    // 기본 호출 제한: IP당 1분 120회. 로그인·재설정·공개 결제 안내는 컨트롤러에서 더 엄격하게 정한다
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
    PrismaModule,
    AuthModule,
    UserModule,
    AcademyModule,
    ClassModule,
    EnrollmentModule,
    CalendarModule,
    PaymentModule,
    NotificationModule,
    MessagingModule,
    MailModule,
    StudioModule,
    SubscriptionModule,
    MonitoringModule,
    MaintenanceModule,
    AdminModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
