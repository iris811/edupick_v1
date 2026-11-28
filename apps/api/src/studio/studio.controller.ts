import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Put,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  AttendanceQueryDto,
  AutoRemindSettingsDto,
  BankAccountDto,
  BulkRosterDto,
  NotifyAbsenceDto,
  SaveAttendanceDto,
  SiblingDiscountDto,
  GenerateInvoicesDto,
  InvoiceIdsDto,
  MonthQueryDto,
  RosterStudentInputDto,
  SendBroadcastDto,
  UpdateInvoiceDto,
  UpdateRosterStudentDto,
} from './dto/studio.dto';
import { StudioService } from './studio.service';
import { AttendanceService } from './attendance.service';

const userId = (req: Request) => (req as any).user.id as string;

@ApiTags('Studio (강사 도구)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('studio')
export class StudioController {
  constructor(
    private readonly studio: StudioService,
    private readonly attendance: AttendanceService,
  ) {}

  @Get('messaging/status')
  @ApiOperation({ summary: '발송 채널 상태 (테스트 모드 / 알림톡 사용 여부)' })
  messagingStatus() {
    return this.studio.messagingStatus();
  }

  @Get('academies')
  @ApiOperation({ summary: '내 학원 목록 (반, 계좌, 재원생 수 포함)' })
  listAcademies(@Req() req: Request) {
    return this.studio.listAcademies(userId(req));
  }

  @Patch('academies/:academyId/auto-remind')
  @ApiOperation({ summary: '자동 독촉 설정(켜기, 기한 며칠 뒤, 매주 반복)' })
  updateAutoRemind(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Body() dto: AutoRemindSettingsDto,
  ) {
    return this.studio.updateAutoRemind(userId(req), academyId, dto);
  }

  @Patch('academies/:academyId/bank-account')
  @ApiOperation({ summary: '수강료 입금 계좌 등록/수정' })
  updateBankAccount(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Body() dto: BankAccountDto,
  ) {
    return this.studio.updateBankAccount(userId(req), academyId, dto);
  }

  // ─── 원생 ───

  @Get('academies/:academyId/students')
  listStudents(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.studio.listStudents(userId(req), academyId);
  }

  @Post('academies/:academyId/students')
  @ApiOperation({ summary: '원생 1명 등록' })
  createStudent(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Body() dto: RosterStudentInputDto,
  ) {
    return this.studio.createStudents(userId(req), academyId, [dto]);
  }

  @Post('academies/:academyId/students/bulk')
  @ApiOperation({ summary: '원생 일괄 등록 (엑셀 붙여넣기)' })
  createStudentsBulk(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Body() dto: BulkRosterDto,
  ) {
    return this.studio.createStudents(userId(req), academyId, dto.students);
  }

  @Patch('students/:id')
  updateStudent(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRosterStudentDto,
  ) {
    return this.studio.updateStudent(userId(req), id, dto);
  }

  @Delete('students/:id')
  @ApiOperation({ summary: '원생 삭제 (청구 이력이 있으면 퇴원 처리)' })
  removeStudent(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.studio.removeStudent(userId(req), id);
  }

  // ─── 청구 ───

  @Get('academies/:academyId/invoices')
  @ApiOperation({ summary: '월별 청구 현황' })
  listInvoices(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Query() query: MonthQueryDto,
  ) {
    return this.studio.listInvoices(userId(req), academyId, query.month);
  }

  @Get('academies/:academyId/invoices/preview')
  @ApiOperation({ summary: '이번 달 청구서 미리보기(일할 계산·형제 할인 반영 금액)' })
  previewInvoices(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Query() query: MonthQueryDto,
  ) {
    return this.studio.previewInvoices(userId(req), academyId, query.month);
  }

  @Patch('academies/:academyId/sibling-discount')
  @ApiOperation({ summary: '형제 할인 설정(금액 또는 비율, 끄기)' })
  updateSiblingDiscount(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Body() dto: SiblingDiscountDto,
  ) {
    return this.studio.updateSiblingDiscount(userId(req), academyId, dto);
  }

  @Post('academies/:academyId/invoices/generate')
  @ApiOperation({ summary: '재원생 전체 월 청구서 생성 (선택: 즉시 발송)' })
  generateInvoices(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Body() dto: GenerateInvoicesDto,
  ) {
    return this.studio.generateInvoices(userId(req), academyId, dto);
  }

  @Post('invoices/send')
  @ApiOperation({ summary: '청구 안내 발송' })
  sendInvoices(@Req() req: Request, @Body() dto: InvoiceIdsDto) {
    return this.studio.sendInvoiceMessages(userId(req), dto.invoiceIds, 'invoice');
  }

  @Post('invoices/remind')
  @ApiOperation({ summary: '미납 독촉 발송' })
  remindInvoices(@Req() req: Request, @Body() dto: InvoiceIdsDto) {
    return this.studio.sendInvoiceMessages(userId(req), dto.invoiceIds, 'reminder');
  }

  @Patch('invoices/:id')
  @ApiOperation({ summary: '입금 확인 / 미납 되돌리기 / 취소 / 금액 수정' })
  updateInvoice(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInvoiceDto,
  ) {
    return this.studio.updateInvoice(userId(req), id, dto);
  }

  // ─── 공지 ───

  @Post('academies/:academyId/broadcasts')
  @ApiOperation({ summary: '학부모 공지 발송' })
  sendBroadcast(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Body() dto: SendBroadcastDto,
  ) {
    return this.studio.sendBroadcast(userId(req), academyId, dto);
  }

  @Get('academies/:academyId/broadcasts')
  listBroadcasts(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.studio.listBroadcasts(userId(req), academyId);
  }

  @Get('academies/:academyId/messages')
  @ApiOperation({ summary: '최근 발송 기록 100건' })
  listMessages(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.studio.listMessages(userId(req), academyId);
  }

  // ─── 공지 실패 다시 보내기 ───

  @Get('broadcasts/:broadcastId/failures')
  @ApiOperation({ summary: '공지 발송 실패한 수신자와 이유' })
  broadcastFailures(@Req() req: Request, @Param('broadcastId', ParseUUIDPipe) broadcastId: string) {
    return this.studio.listBroadcastFailures(userId(req), broadcastId);
  }

  @Post('broadcasts/:broadcastId/retry')
  @ApiOperation({ summary: '공지 발송 실패한 수신자에게만 다시 보내기' })
  retryBroadcast(@Req() req: Request, @Param('broadcastId', ParseUUIDPipe) broadcastId: string) {
    return this.studio.retryBroadcast(userId(req), broadcastId);
  }

  // ─── 출결 ───

  @Get('academies/:academyId/attendance')
  @ApiOperation({ summary: '날짜별 출결' })
  attendanceDay(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Query() query: AttendanceQueryDto,
  ) {
    return this.attendance.getDay(userId(req), academyId, query.date);
  }

  @Put('academies/:academyId/attendance')
  @ApiOperation({ summary: '출결 저장(여러 명, status null이면 지움)' })
  saveAttendance(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Body() dto: SaveAttendanceDto,
  ) {
    return this.attendance.save(userId(req), academyId, dto);
  }

  @Post('academies/:academyId/attendance/notify-absence')
  @ApiOperation({ summary: '결석 학부모에게 알림 보내기' })
  notifyAbsence(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Body() dto: NotifyAbsenceDto,
  ) {
    return this.attendance.notifyAbsence(userId(req), academyId, dto);
  }

  @Get('students/:studentId/attendance')
  @ApiOperation({ summary: '원생 한 명의 한 달 출결 요약' })
  studentAttendance(
    @Req() req: Request,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Query() query: MonthQueryDto,
  ) {
    return this.attendance.studentMonth(userId(req), studentId, query.month);
  }
}
