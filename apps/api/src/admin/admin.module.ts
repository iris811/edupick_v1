import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StudioModule } from '../studio/studio.module';
import { AdminController } from './admin.controller';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';

@Module({
  imports: [AuthModule, StudioModule],
  controllers: [AdminController],
  providers: [AdminService, AdminGuard],
})
export class AdminModule {}
