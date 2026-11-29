import { Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';

@ApiTags('Admin (운영자)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('pilot-metrics')
  @ApiOperation({ summary: '파일럿 지표: 강사별 청구, 링크 입금 알림, 완납 기간, 독촉' })
  pilotMetrics(@Query('month') month: string, @Query('includeTest') includeTest?: string) {
    return this.admin.pilotMetrics(month, includeTest === 'true');
  }

  @Post('auto-remind/run')
  @ApiOperation({ summary: '자동 독촉을 지금 한 번 실행(매일 10시 작업과 같은 규칙)' })
  runAutoReminders() {
    return this.admin.runAutoReminders();
  }

  @Post('auto-invoice/run')
  @ApiOperation({ summary: '납부일 자동 안내를 지금 한 번 실행(매일 10시 작업과 같은 규칙)' })
  runAutoInvoices() {
    return this.admin.runAutoInvoices();
  }
}
