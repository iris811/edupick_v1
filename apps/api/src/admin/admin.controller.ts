import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard, SkipAdmin2fa } from './admin.guard';
import { ADMIN_2FA_HEADER, AdminAuthService } from './admin-auth.service';
import { AdminService } from './admin.service';
import { AdminConsoleService, parsePicked } from './admin-console.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { AdminPlatformInvoiceActionDto, AdminSubscriptionUpdateDto } from '../subscription/subscription.dto';
import { AdminAcademyUpdateDto, AdminErrorResolveDto, AdminOtpVerifyDto, AdminRequestUpdateDto, AdminStudentUpdateDto, AdminVerifyAcademyDto } from './dto/admin.dto';

const adminUserId = (req: Request) => String((req as unknown as { user: { id: string } }).user.id);
const adminEmail = (req: Request) => String((req as unknown as { user: { email: string } }).user.email).toLowerCase();

@ApiTags('Admin (운영자)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly console: AdminConsoleService,
    private readonly auth: AdminAuthService,
    private readonly subscriptions: SubscriptionService,
  ) {}

  @Get('me')
  @SkipAdmin2fa()
  @ApiOperation({ summary: '운영자 확인(운영자인지, 휴대폰 인증을 했는지)' })
  async me(@Req() req: Request, @Headers(ADMIN_2FA_HEADER) token?: string) {
    return { email: adminEmail(req), ...(await this.auth.status(adminUserId(req), token)) };
  }

  @Post('2fa/send')
  @SkipAdmin2fa()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: '운영자 휴대폰 인증번호 보내기' })
  sendCode(@Req() req: Request) {
    return this.auth.sendCode(adminUserId(req), adminEmail(req));
  }

  @Post('2fa/verify')
  @SkipAdmin2fa()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: '운영자 인증번호 확인 → 12시간 인증 토큰' })
  verifyCode(@Req() req: Request, @Body() dto: AdminOtpVerifyDto) {
    return this.auth.verifyCode(adminUserId(req), dto.code);
  }

  @Get('overview')
  @ApiOperation({ summary: '현황: 학원·원생·이번 달 청구·발송·요청·오류' })
  overview(@Query('includeTest') includeTest?: string) {
    return this.console.overview(parsePicked(includeTest));
  }

  @Get('academies')
  @ApiOperation({ summary: '학원 찾기(학원명·원장 이름·이메일·전화·원생 이름·학부모 번호)' })
  academies(@Query('q') q?: string, @Query('includeTest') includeTest?: string) {
    return this.console.academies(q, parsePicked(includeTest));
  }

  @Get('academies/:academyId')
  @ApiOperation({ summary: '학원 상세(열람 기록이 남음)' })
  academy(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Query('month') month?: string) {
    return this.console.academy(adminEmail(req), academyId, month);
  }

  @Patch('academies/:academyId')
  @ApiOperation({ summary: '학원 정보 고치기(이유 필수, 작업 기록)' })
  updateAcademy(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: AdminAcademyUpdateDto) {
    return this.console.updateAcademy(adminEmail(req), academyId, dto);
  }

  @Patch('academies/:academyId/verify')
  @ApiOperation({ summary: '새 학원 확인(하루 발송 상한 해제) / 확인 취소' })
  verifyAcademy(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: AdminVerifyAcademyDto) {
    return this.console.verifyAcademy(adminEmail(req), academyId, dto.verified, dto.reason);
  }

  @Patch('students/:studentId')
  @ApiOperation({ summary: '원생 정보 고치기(이유 필수, 작업 기록)' })
  updateStudent(@Req() req: Request, @Param('studentId', ParseUUIDPipe) studentId: string, @Body() dto: AdminStudentUpdateDto) {
    return this.console.updateStudent(adminEmail(req), studentId, dto);
  }

  @Get('requests')
  @ApiOperation({ summary: '운영팀 요청(기본: 끝나지 않은 것)' })
  requests(@Query('status') status?: string) {
    return this.console.requests(status);
  }

  @Patch('requests/:requestId')
  @ApiOperation({ summary: '요청 답변·상태·내부 메모' })
  updateRequest(@Req() req: Request, @Param('requestId', ParseUUIDPipe) requestId: string, @Body() dto: AdminRequestUpdateDto) {
    return this.console.updateRequest(adminEmail(req), requestId, dto);
  }

  @Get('errors')
  @ApiOperation({ summary: '서버·화면 오류(같은 종류끼리 묶음)' })
  errors(@Query('status') status?: string) {
    return this.console.errors(status);
  }

  @Patch('errors/:errorId')
  @ApiOperation({ summary: '오류 해결 표시/다시 열기' })
  resolveError(@Req() req: Request, @Param('errorId', ParseUUIDPipe) errorId: string, @Body() dto: AdminErrorResolveDto) {
    return this.console.resolveError(adminEmail(req), errorId, dto.resolved);
  }

  @Get('failed-messages')
  @ApiOperation({ summary: '최근 발송 실패(이유별)' })
  failedMessages(@Query('days') days?: string) {
    return this.console.failedMessages(Number(days) || 7);
  }

  // ─── 에듀픽 이용료 ───

  @Get('billing')
  @ApiOperation({ summary: '이용료 청구서(기본: 미납·입금 알림)·구독 현황' })
  billing(@Query('filter') filter?: string) {
    return this.subscriptions.adminOverview(filter === 'paid' || filter === 'all' ? filter : 'open');
  }

  @Post('billing/run')
  @ApiOperation({ summary: '이용료 작업을 지금 한 번(매일 9시 작업과 같은 규칙: 청구서 만들기·미납 안내·요금제 내림)' })
  runBilling() {
    return this.subscriptions.runDaily();
  }

  @Patch('platform-invoices/:invoiceId')
  @ApiOperation({ summary: '이용료 입금 확인·되돌리기·면제·세금계산서 표시(이유 필수, 작업 기록)' })
  platformInvoice(@Req() req: Request, @Param('invoiceId', ParseUUIDPipe) invoiceId: string, @Body() dto: AdminPlatformInvoiceActionDto) {
    return this.subscriptions.adminInvoiceAction(adminEmail(req), invoiceId, dto);
  }

  @Get('academies/:academyId/subscription')
  @ApiOperation({ summary: '학원 이용료(구독·청구서)' })
  academySubscription(@Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.subscriptions.adminForAcademy(academyId);
  }

  @Patch('academies/:academyId/subscription')
  @ApiOperation({ summary: '학원 이용료 고치기: 파일럿 가격·체험 종료일·해지(이유 필수)' })
  updateSubscription(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: AdminSubscriptionUpdateDto) {
    return this.subscriptions.adminUpdateSubscription(adminEmail(req), academyId, dto);
  }

  @Get('audit')
  @ApiOperation({ summary: '운영자 작업 기록' })
  audit(@Query('academyId') academyId?: string, @Query('views') views?: string) {
    return this.console.auditLog(academyId || undefined, views === 'true');
  }

  @Get('pilot-metrics')
  @ApiOperation({ summary: '파일럿 지표: 강사별 청구, 링크 입금 알림, 완납 기간, 독촉' })
  pilotMetrics(@Query('month') month: string, @Query('includeTest') includeTest?: string) {
    return this.admin.pilotMetrics(month, parsePicked(includeTest));
  }

  @Get('funnel')
  @ApiOperation({ summary: '가입 퍼널: 가입 → 학원 → 시작 설정 → 원생 → 첫 청구 → 첫 입금 → 이용료' })
  funnel(@Query('days') days?: string, @Query('includeTest') includeTest?: string) {
    return this.admin.funnel(days ? Number(days) : undefined, parsePicked(includeTest));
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
