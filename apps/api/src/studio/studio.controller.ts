import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  AutoRemindSettingsDto,
  BankAccountDto,
  BulkRosterDto,
  GenerateInvoicesDto,
  InvoiceIdsDto,
  MonthQueryDto,
  RosterStudentInputDto,
  SendBroadcastDto,
  UpdateInvoiceDto,
  UpdateRosterStudentDto,
} from './dto/studio.dto';
import { StudioService } from './studio.service';

const userId = (req: Request) => (req as any).user.id as string;

@ApiTags('Studio (강사 도구)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('studio')
export class StudioController {
  constructor(private readonly studio: StudioService) {}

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
}
