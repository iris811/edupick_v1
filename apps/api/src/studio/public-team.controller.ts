import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { TeamService } from './team.service';

/** 선생님 초대 링크(/team/[code]) 안내. 로그인 전에도 어느 학원 초대인지 보여 준다 */
@ApiTags('Public team invite')
@Controller('public/team-invites')
export class PublicTeamController {
  constructor(private readonly team: TeamService) {}

  @Get(':code')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: '초대 링크 정보(학원 이름, 역할, 상태)' })
  get(@Param('code') code: string) {
    return this.team.inviteInfo(code);
  }
}
