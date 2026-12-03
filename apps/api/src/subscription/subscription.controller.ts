import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ReportPlatformInvoiceDto } from './subscription.dto';
import { SubscriptionService } from './subscription.service';

const userId = (req: Request) => (req as unknown as { user: { id: string } }).user.id;

@ApiTags('Pricing (에듀픽 요금)')
@Controller('pricing')
export class PricingController {
  constructor(private readonly subscriptions: SubscriptionService) {}

  @Get()
  @ApiOperation({ summary: '요금제별 월 요금(부가세 별도)·무료 체험·납부 규칙' })
  pricing() {
    return this.subscriptions.pricing();
  }
}

@ApiTags('Studio (강사 도구)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('studio')
export class StudioSubscriptionController {
  constructor(private readonly subscriptions: SubscriptionService) {}

  @Get('academies/:academyId/subscription')
  @ApiOperation({ summary: '에듀픽 이용료: 요금제·체험·다음 청구·청구서·입금 계좌' })
  subscription(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.subscriptions.forStudio(userId(req), academyId);
  }

  @Post('platform-invoices/:invoiceId/report')
  @ApiOperation({ summary: '에듀픽 이용료 ‘입금했어요’(운영팀이 확인)' })
  report(@Req() req: Request, @Param('invoiceId', ParseUUIDPipe) invoiceId: string, @Body() dto: ReportPlatformInvoiceDto) {
    return this.subscriptions.report(userId(req), invoiceId, dto.depositorName);
  }
}
