import { Controller, Get, Param, ParseUUIDPipe, Query, Req, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FamilyService } from './family.service';

const userId = (req: Request) => (req as any).user.id as string;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function xlsxFile({ fileName, buffer }: { fileName: string; buffer: Buffer }) {
  return new StreamableFile(buffer, {
    type: XLSX,
    // 한글 파일 이름은 filename*로(옛 브라우저는 영문 이름)
    disposition: `attachment; filename="edupick.xlsx"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    length: buffer.length,
  });
}

/** 학부모 페이지(로그인 없음). familyToken으로만 연다 */
@ApiTags('Public family')
@Controller('public/family')
export class PublicFamilyController {
  constructor(private readonly family: FamilyService) {}

  @Get(':token')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: '학부모 페이지: 자녀별 공지·납부 이력' })
  get(@Param('token') token: string) {
    return this.family.publicFamily(token);
  }

  @Get(':token/certificate')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: '교육비 납입증명서(그 해 입금 확인한 월 수강료)' })
  certificate(@Param('token') token: string, @Query('studentId', ParseUUIDPipe) studentId: string, @Query('year') year: string) {
    return this.family.publicCertificate(token, studentId, Number(year));
  }
}

@ApiTags('Studio (강사 도구)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('studio/academies/:academyId')
export class StudioFamilyController {
  constructor(private readonly family: FamilyService) {}

  @Get('students/:studentId/family-link')
  @ApiOperation({ summary: '학부모 페이지 링크(없으면 만든다)' })
  link(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Param('studentId', ParseUUIDPipe) studentId: string) {
    return this.family.studioFamilyLink(userId(req), academyId, studentId);
  }

  @Get('students/:studentId/certificate')
  @ApiOperation({ summary: '교육비 납입증명서' })
  certificate(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Query('year') year: string,
  ) {
    return this.family.studioCertificate(userId(req), academyId, studentId, Number(year));
  }

  @Get('export/students')
  @ApiOperation({ summary: '원생 엑셀 내보내기' })
  async exportStudents(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return xlsxFile(await this.family.exportStudents(userId(req), academyId));
  }

  @Get('export/invoices')
  @ApiOperation({ summary: '수납 내역 엑셀 내보내기(청구 월 기간)' })
  async exportInvoices(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Query('from') from: string, @Query('to') to: string) {
    return xlsxFile(await this.family.exportInvoices(userId(req), academyId, from, to));
  }
}
