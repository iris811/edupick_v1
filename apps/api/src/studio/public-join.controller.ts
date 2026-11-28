import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JoinApplyDto, JoinCancelDto, JoinKakaoDto } from './dto/studio.dto';
import { PublicJoinService } from './public-join.service';

/** 학부모가 학원 링크·QR로 직접 대기 신청하고, 내 대기를 확인·취소한다. 로그인 없음 */
@ApiTags('Public waitlist join')
@Controller('public')
export class PublicJoinController {
  constructor(private readonly join: PublicJoinService) {}

  @Get('join/:code')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: '대기 신청 화면(학원·신청 받는 타임)' })
  page(@Param('code') code: string) {
    return this.join.page(code);
  }

  @Post('join/:code/kakao')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: '카카오로 본인 확인(회원 가입 없음) → 신청용 토큰' })
  kakao(@Param('code') code: string, @Body() dto: JoinKakaoDto) {
    return this.join.kakao(code, dto);
  }

  @Post('join/:code/apply')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: '대기 신청' })
  apply(@Param('code') code: string, @Body() dto: JoinApplyDto) {
    return this.join.apply(code, dto);
  }

  @Get('waitlist-status/:token')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: '내 대기 확인' })
  status(@Param('token') token: string) {
    return this.join.status(token);
  }

  @Post('waitlist-status/:token/cancel')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: '내 대기 취소' })
  cancel(@Param('token') token: string, @Body() dto: JoinCancelDto) {
    return this.join.cancel(token, dto.entryId);
  }
}
