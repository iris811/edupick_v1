import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StudioModule } from '../studio/studio.module';
import { AdminController } from './admin.controller';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';
import { AdminConsoleService } from './admin-console.service';

@Module({
  imports: [AuthModule, StudioModule],
  controllers: [AdminController],
  providers: [AdminService, AdminConsoleService, AdminGuard],
})
export class AdminModule {}
