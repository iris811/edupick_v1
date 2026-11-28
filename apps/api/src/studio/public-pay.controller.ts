import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ReportDepositDto } from './dto/studio.dto';
import { StudioService } from './studio.service';

/** 학부모가 알림톡/문자 링크로 들어오는 공개 결제 안내. 로그인 없음, payToken으로만 접근. */
@ApiTags('Public pay')
@Controller('public/invoices')
export class PublicPayController {
  constructor(private readonly studio: StudioService) {}

  @Get(':token')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: '결제 안내 조회 (학원 계좌, 금액, 상태)' })
  get(@Param('token') token: string) {
    return this.studio.getPublicInvoice(token);
  }

  @Post(':token/report')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: '학부모 "입금했어요" 신고' })
  report(@Param('token') token: string, @Body() dto: ReportDepositDto) {
    return this.studio.reportDeposit(token, dto.depositorName);
  }
}
