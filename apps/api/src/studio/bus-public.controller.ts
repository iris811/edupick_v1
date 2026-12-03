import { Body, Controller, Delete, Get, Headers, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { BusEventDto, BusFinishDto, GuideSessionDto } from './dto/studio.dto';
import { BusService } from './bus.service';

/**
 * 차량 알림 공개 API(로그인 없음).
 * - 인솔 교사: /public/shuttle/:guideToken (PIN으로 받은 세션을 x-shuttle-session 헤더로)
 * - 학부모: /public/ride/:token (오늘 승하차 현황, 알림톡 버튼으로 들어온다)
 */
@ApiTags('Public shuttle')
@Controller('public')
export class BusPublicController {
  constructor(private readonly bus: BusService) {}

  @Post('shuttle/:guideToken/session')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: '인솔 교사 PIN 확인 → 운행 세션' })
  session(@Param('guideToken') guideToken: string, @Body() dto: GuideSessionDto) {
    return this.bus.guideSession(guideToken, dto.pin);
  }

  @Get('shuttle/:guideToken/today')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: '오늘 이 차량의 노선·정류장·원생·운행 기록' })
  today(@Param('guideToken') guideToken: string, @Headers('x-shuttle-session') session = '') {
    return this.bus.guideToday(guideToken, session);
  }

  @Post('shuttle/:guideToken/routes/:routeId/start')
  @ApiOperation({ summary: '운행 시작' })
  start(@Param('guideToken') guideToken: string, @Param('routeId') routeId: string, @Headers('x-shuttle-session') session = '') {
    return this.bus.startRun(guideToken, session, routeId);
  }

  @Post('shuttle/:guideToken/runs/:runId/events')
  @Throttle({ default: { limit: 240, ttl: 60_000 } })
  @ApiOperation({ summary: '탔어요·안 탔어요·내렸어요·곧 도착 기록(학부모 알림톡)' })
  event(@Param('guideToken') guideToken: string, @Param('runId') runId: string, @Headers('x-shuttle-session') session = '', @Body() dto: BusEventDto) {
    return this.bus.recordEvent(guideToken, session, runId, dto);
  }

  @Delete('shuttle/:guideToken/runs/:runId/events/:eventId')
  @ApiOperation({ summary: '잘못 누른 기록 되돌리기' })
  undo(
    @Param('guideToken') guideToken: string,
    @Param('runId') runId: string,
    @Param('eventId') eventId: string,
    @Headers('x-shuttle-session') session = '',
  ) {
    return this.bus.undoEvent(guideToken, session, runId, eventId);
  }

  @Post('shuttle/:guideToken/runs/:runId/finish')
  @ApiOperation({ summary: '운행 끝(안 내린 아이 확인)' })
  finish(@Param('guideToken') guideToken: string, @Param('runId') runId: string, @Headers('x-shuttle-session') session = '', @Body() dto: BusFinishDto) {
    return this.bus.finishRun(guideToken, session, runId, dto);
  }

  @Get('ride/:token')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: '학부모: 오늘 승하차 현황' })
  ride(@Param('token') token: string) {
    return this.bus.rideStatus(token);
  }
}
