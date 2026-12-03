import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StudioModule } from '../studio/studio.module';
import { SubscriptionModule } from '../subscription/subscription.module';
import { AdminController } from './admin.controller';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';
import { AdminConsoleService } from './admin-console.service';
import { AdminAuthService } from './admin-auth.service';

@Module({
  imports: [AuthModule, StudioModule, SubscriptionModule],
  controllers: [AdminController],
  providers: [AdminService, AdminConsoleService, AdminAuthService, AdminGuard],
})
export class AdminModule {}
