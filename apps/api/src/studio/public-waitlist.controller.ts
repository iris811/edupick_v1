import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { SeatOfferResponseDto } from './dto/studio.dto';
import { WaitlistService } from './waitlist.service';

/** 대기자 학부모가 빈자리 안내 문자 링크로 들어와 등록 여부를 답한다. 로그인 없음, 토큰으로만 접근. */
@ApiTags('Public waitlist')
@Controller('public/seat-offers')
export class PublicWaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Get(':token')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: '빈자리 안내 조회' })
  get(@Param('token') token: string) {
    return this.waitlist.getPublic(token);
  }

  @Post(':token/respond')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: '등록할게요 / 이번엔 괜찮아요 (먼저 수락한 사람부터 배정)' })
  respond(@Param('token') token: string, @Body() dto: SeatOfferResponseDto) {
    return this.waitlist.respond(token, dto.accept);
  }
}
