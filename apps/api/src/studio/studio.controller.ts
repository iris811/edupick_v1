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
import { AcademyRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  BusRouteDto,
  ShuttleNotifyDto,
  ShuttleSetupGuideDto,
  CreateSupportRequestDto,
  OnboardingStepDto,
  JoinRequestDto,
  JoinDecisionDto,
  DemoAcademyDto,
  MemberTitleDto,
  VehicleDto,
  JoinSettingsDto,
  MoveWaitlistDto,
  FixParentPhoneDto,
  ClassChangeDayQueryDto,
  CreateClassChangeDto,
  CreateChargeDto,
  AddWaitlistDto,
  CreateSeatOfferDto,
  EnrollWaitlistDto,
  UpdateWaitlistDto,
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
  CreateInviteDto,
  UpdateMemberRoleDto,
  MemberClassesDto,
  PayDaySettingsDto,
  TransferOwnerDto,
} from './dto/studio.dto';
import { OnboardingService } from './onboarding.service';
import { SupportService } from './support.service';
import { TeamService } from './team.service';
import { StudioService } from './studio.service';
import { AttendanceService } from './attendance.service';
import { WaitlistService } from './waitlist.service';
import { ChargesService } from './charges.service';
import { ClassChangesService } from './class-changes.service';
import { PublicJoinService } from './public-join.service';
import { BusService } from './bus.service';

const userId = (req: Request) => (req as any).user.id as string;

@ApiTags('Studio (강사 도구)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('studio')
export class StudioController {
  constructor(
    private readonly studio: StudioService,
    private readonly attendance: AttendanceService,
    private readonly waitlist: WaitlistService,
    private readonly charges: ChargesService,
    private readonly classChanges: ClassChangesService,
    private readonly publicJoin: PublicJoinService,
    private readonly bus: BusService,
    private readonly team: TeamService,
    private readonly support: SupportService,
    private readonly onboarding: OnboardingService,
  ) {}

  // ─── 처음 설정·합류 요청·체험 학원 ───

  @Get('academy-duplicates')
  @ApiOperation({ summary: '같은 학원이 이미 있는지(학원 전화, 또는 이름+주소). 상대 학원은 이름과 동네만' })
  academyDuplicates(@Req() req: Request, @Query('name') name?: string, @Query('phone') phone?: string, @Query('address') address?: string) {
    return this.onboarding.duplicates(userId(req), { name, phone, address });
  }

  @Put('academies/:academyId/onboarding')
  @ApiOperation({ summary: '처음 설정 마법사 단계 저장(null이면 끝)' })
  onboardingStep(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: OnboardingStepDto) {
    return this.onboarding.setStep(userId(req), academyId, dto.step ?? null);
  }

  @Post('academies/:academyId/join-requests')
  @ApiOperation({ summary: '이미 등록된 학원에 합류 요청' })
  requestJoin(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: JoinRequestDto) {
    return this.onboarding.requestJoin(userId(req), academyId, dto.title, dto.message);
  }

  @Get('join-requests/mine')
  @ApiOperation({ summary: '내가 보낸 합류 요청' })
  myJoinRequests(@Req() req: Request) {
    return this.onboarding.myJoinRequests(userId(req));
  }

  @Get('academies/:academyId/join-requests')
  @ApiOperation({ summary: '학원에 온 합류 요청(학원 관리자·관리자)' })
  academyJoinRequests(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.onboarding.academyJoinRequests(userId(req), academyId);
  }

  @Post('join-requests/:requestId/decision')
  @ApiOperation({ summary: '합류 요청 승인(권한 고르기)·거절' })
  decideJoin(@Req() req: Request, @Param('requestId', ParseUUIDPipe) requestId: string, @Body() dto: JoinDecisionDto) {
    return this.onboarding.decideJoinRequest(userId(req), requestId, dto.approve, dto.role as AcademyRole | undefined);
  }

  @Get('demo-academies/kinds')
  @ApiOperation({ summary: '체험 학원 종류' })
  demoKinds() {
    return this.onboarding.demoKinds();
  }

  @Post('demo-academies')
  @ApiOperation({ summary: '체험 학원 만들기(가짜 데이터, 발송은 기록만). 10초쯤 걸린다' })
  createDemo(@Req() req: Request, @Body() dto: DemoAcademyDto) {
    return this.onboarding.createDemo(userId(req), dto.kind);
  }

  @Delete('demo-academies/:academyId')
  @ApiOperation({ summary: '내 체험 학원 지우기' })
  removeDemo(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.onboarding.removeDemo(userId(req), academyId);
  }

  @Put('academies/:academyId/members/me/title')
  @ApiOperation({ summary: '이 학원에서 내 직함(원장·실장·강사 등)' })
  myTitle(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: MemberTitleDto) {
    return this.team.setMyTitle(userId(req), academyId, dto.title);
  }

  @Get('messaging/status')
  @ApiOperation({ summary: '발송 채널 상태 (테스트 모드 / 알림톡 사용 여부)' })
  messagingStatus() {
    return this.studio.messagingStatus();
  }

  @Get('messaging/templates')
  @ApiOperation({ summary: '알림톡 템플릿 문구(미리보기용)와 승인 여부' })
  messagingTemplates() {
    return this.studio.messagingTemplates();
  }

  @Get('academies')
  @ApiOperation({ summary: '내 학원 목록 (반, 계좌, 재원생 수 포함)' })
  listAcademies(@Req() req: Request) {
    return this.studio.listAcademies(userId(req));
  }

  @Patch('academies/:academyId/pay-day')
  @ApiOperation({ summary: '납부일 방식(모두 같은 날 / 원생마다 수업 시작일)과 납부일 자동 안내' })
  updatePayDay(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: PayDaySettingsDto) {
    return this.studio.updatePayDay(userId(req), academyId, dto);
  }

  @Patch('academies/:academyId/auto-remind')
  @ApiOperation({ summary: '미납 자동 안내 설정(켜기, 기한 며칠 뒤, 매주 반복)' })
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

  @Post('students/:id/parent-phone')
  @ApiOperation({ summary: '발송 실패 화면에서 학부모 번호 고치기(같은 번호 형제 포함)' })
  fixParentPhone(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FixParentPhoneDto) {
    return this.studio.fixParentPhone(userId(req), id, dto.parentPhone);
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

  // ─── 대기자 ───

  @Get('academies/:academyId/slots')
  @ApiOperation({ summary: '타임(반)별 정원·재원생·대기·빈자리' })
  slots(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.waitlist.slots(userId(req), academyId);
  }

  @Get('academies/:academyId/waitlist/accepted')
  @ApiOperation({ summary: '수락했지만 아직 원생 등록 전인 대기자' })
  acceptedWaitlist(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.waitlist.pendingAccepted(userId(req), academyId);
  }

  @Post('academies/:academyId/waitlist')
  @ApiOperation({ summary: '대기자 추가' })
  addWaitlist(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: AddWaitlistDto) {
    return this.waitlist.addEntry(userId(req), academyId, dto);
  }

  @Get('classes/:classId/waitlist')
  @ApiOperation({ summary: '한 타임의 대기자(순번순)' })
  listWaitlist(@Req() req: Request, @Param('classId', ParseUUIDPipe) classId: string) {
    return this.waitlist.listEntries(userId(req), classId);
  }

  @Patch('waitlist/:entryId')
  @ApiOperation({ summary: '대기자 메모 수정, 대기에서 빼기, 다시 대기로' })
  updateWaitlist(@Req() req: Request, @Param('entryId', ParseUUIDPipe) entryId: string, @Body() dto: UpdateWaitlistDto) {
    return this.waitlist.updateEntry(userId(req), entryId, dto);
  }

  // ─── 차량(셔틀) 알림 ───

  @Get('academies/:academyId/shuttle')
  @ApiOperation({ summary: '차량·노선·오늘 운행·알림 설정' })
  shuttle(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.bus.overview(userId(req), academyId);
  }

  @Put('academies/:academyId/shuttle-notify')
  @ApiOperation({ summary: '차량 알림 종류(탑승·하차·곧 도착)' })
  shuttleNotify(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: ShuttleNotifyDto) {
    return this.bus.updateNotify(userId(req), academyId, dto);
  }

  @Post('academies/:academyId/support-requests')
  @ApiOperation({ summary: '운영팀에 요청 보내기(데이터 수정·문의)' })
  createSupportRequest(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: CreateSupportRequestDto) {
    return this.support.create(userId(req), academyId, dto);
  }

  @Get('academies/:academyId/support-requests')
  @ApiOperation({ summary: '이 학원이 보낸 운영팀 요청과 답변' })
  supportRequests(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.support.list(userId(req), academyId);
  }

  @Post('academies/:academyId/shuttle/setup-guide')
  @ApiOperation({ summary: '알림 안 켠 학부모에게 차량 알림 켜기 안내(알림톡)' })
  shuttleSetupGuide(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: ShuttleSetupGuideDto) {
    return this.bus.sendSetupGuide(userId(req), academyId, dto.resend ?? false);
  }

  @Post('academies/:academyId/vehicles')
  @ApiOperation({ summary: '차량 추가(인솔 교사 링크·PIN은 이때만 보여 줌)' })
  createVehicle(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: VehicleDto) {
    return this.bus.createVehicle(userId(req), academyId, dto);
  }

  @Patch('vehicles/:vehicleId')
  @ApiOperation({ summary: '차량 이름·메모' })
  updateVehicle(@Req() req: Request, @Param('vehicleId', ParseUUIDPipe) vehicleId: string, @Body() dto: VehicleDto) {
    return this.bus.updateVehicle(userId(req), vehicleId, dto);
  }

  @Post('vehicles/:vehicleId/guide-access')
  @ApiOperation({ summary: '인솔 교사 링크·PIN 새로 만들기' })
  resetGuide(@Req() req: Request, @Param('vehicleId', ParseUUIDPipe) vehicleId: string) {
    return this.bus.resetGuideAccess(userId(req), vehicleId);
  }

  @Delete('vehicles/:vehicleId')
  @ApiOperation({ summary: '차량 지우기(노선도 함께)' })
  removeVehicle(@Req() req: Request, @Param('vehicleId', ParseUUIDPipe) vehicleId: string) {
    return this.bus.removeVehicle(userId(req), vehicleId);
  }

  @Post('academies/:academyId/bus-routes')
  @ApiOperation({ summary: '노선 만들기(정류장·원생)' })
  createBusRoute(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: BusRouteDto) {
    return this.bus.createRoute(userId(req), academyId, dto);
  }

  @Put('bus-routes/:routeId')
  @ApiOperation({ summary: '노선 고치기' })
  updateBusRoute(@Req() req: Request, @Param('routeId', ParseUUIDPipe) routeId: string, @Body() dto: BusRouteDto) {
    return this.bus.updateRoute(userId(req), routeId, dto);
  }

  @Delete('bus-routes/:routeId')
  @ApiOperation({ summary: '노선 지우기' })
  removeBusRoute(@Req() req: Request, @Param('routeId', ParseUUIDPipe) routeId: string) {
    return this.bus.removeRoute(userId(req), routeId);
  }

  @Get('students/:studentId/shuttle-link')
  @ApiOperation({ summary: '학부모 차량 알림 링크' })
  shuttleLink(@Req() req: Request, @Param('studentId', ParseUUIDPipe) studentId: string) {
    return this.bus.studentLink(userId(req), studentId);
  }

  @Get('academies/:academyId/join-settings')
  @ApiOperation({ summary: '공개 대기 신청 링크 설정' })
  joinSettings(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.publicJoin.settings(userId(req), academyId);
  }

  @Put('academies/:academyId/join-settings')
  @ApiOperation({ summary: '공개 대기 신청 켜기·끄기, 타임 고르기, 링크 새로 만들기' })
  updateJoinSettings(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: JoinSettingsDto) {
    return this.publicJoin.updateSettings(userId(req), academyId, dto);
  }

  @Post('waitlist/:entryId/move')
  @ApiOperation({ summary: '대기 순서 바꾸기(위로·아래로)' })
  moveWaitlist(@Req() req: Request, @Param('entryId', ParseUUIDPipe) entryId: string, @Body() dto: MoveWaitlistDto) {
    return this.waitlist.moveEntry(userId(req), entryId, dto);
  }

  @Post('waitlist/:entryId/enroll')
  @ApiOperation({ summary: '대기자를 원생으로 등록하고 확정 문자 발송' })
  enrollWaitlist(@Req() req: Request, @Param('entryId', ParseUUIDPipe) entryId: string, @Body() dto: EnrollWaitlistDto) {
    return this.waitlist.enroll(userId(req), entryId, dto);
  }

  @Post('classes/:classId/seat-offers')
  @ApiOperation({ summary: '빈자리 안내(대기자에게 동시 발송, 선착순 수락)' })
  createSeatOffer(@Req() req: Request, @Param('classId', ParseUUIDPipe) classId: string, @Body() dto: CreateSeatOfferDto) {
    return this.waitlist.createOffer(userId(req), classId, dto);
  }

  @Post('seat-offers/:offerId/close')
  @ApiOperation({ summary: '빈자리 안내 마감' })
  closeSeatOffer(@Req() req: Request, @Param('offerId', ParseUUIDPipe) offerId: string) {
    return this.waitlist.closeOffer(userId(req), offerId);
  }

  // ─── 추가 청구 ───

  @Get('academies/:academyId/charges')
  @ApiOperation({ summary: '추가 청구(대회비 등) 목록과 납부 현황' })
  listCharges(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.charges.list(userId(req), academyId);
  }

  @Post('academies/:academyId/charges')
  @ApiOperation({ summary: '추가 청구 만들기(반·원생 선택, 원생별 금액) 후 안내 발송' })
  createCharge(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: CreateChargeDto) {
    return this.charges.create(userId(req), academyId, dto);
  }

  @Get('charges/:chargeId')
  @ApiOperation({ summary: '추가 청구 한 건의 원생별 청구서' })
  chargeDetail(@Req() req: Request, @Param('chargeId', ParseUUIDPipe) chargeId: string) {
    return this.charges.detail(userId(req), chargeId);
  }

  @Post('charges/:chargeId/cancel')
  @ApiOperation({ summary: '추가 청구의 미납분 취소(입금 알림·완납은 유지)' })
  cancelCharge(@Req() req: Request, @Param('chargeId', ParseUUIDPipe) chargeId: string) {
    return this.charges.cancel(userId(req), chargeId);
  }

  // ─── 수업 변경(휴강·장소·시간) ───

  @Get('academies/:academyId/class-changes/day')
  @ApiOperation({ summary: '그날 수업이 있는 반과 이미 등록한 변경' })
  classChangeDay(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Query() query: ClassChangeDayQueryDto) {
    return this.classChanges.day(userId(req), academyId, query.date);
  }

  @Get('academies/:academyId/class-changes')
  @ApiOperation({ summary: '최근·다가오는 수업 변경' })
  listClassChanges(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.classChanges.list(userId(req), academyId);
  }

  @Post('academies/:academyId/class-changes')
  @ApiOperation({ summary: '휴강·장소·시간 변경을 등록하고 그 반 학부모에게 공지' })
  createClassChange(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: CreateClassChangeDto) {
    return this.classChanges.create(userId(req), academyId, dto);
  }

  @Delete('class-changes/:changeId')
  @ApiOperation({ summary: '수업 변경 기록 지우기(보낸 공지는 그대로)' })
  removeClassChange(@Req() req: Request, @Param('changeId', ParseUUIDPipe) changeId: string) {
    return this.classChanges.remove(userId(req), changeId);
  }

  // ─── 선생님(팀) ───

  @Get('academies/:academyId/team')
  @ApiOperation({ summary: '학원 선생님(원장·관리자·강사)과 담당 반, 열린 초대 링크' })
  listTeam(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string) {
    return this.team.list(userId(req), academyId);
  }

  @Post('academies/:academyId/team-invites')
  @ApiOperation({ summary: '선생님 초대 링크 만들기(7일, 한 번)' })
  createInvite(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: CreateInviteDto) {
    return this.team.createInvite(userId(req), academyId, dto.role);
  }

  @Delete('team-invites/:inviteId')
  @ApiOperation({ summary: '초대 링크 지우기' })
  revokeInvite(@Req() req: Request, @Param('inviteId', ParseUUIDPipe) inviteId: string) {
    return this.team.revokeInvite(userId(req), inviteId);
  }

  @Post('team-invites/:code/accept')
  @ApiOperation({ summary: '초대 링크로 학원에 들어가기(로그인한 선생님)' })
  acceptInvite(@Req() req: Request, @Param('code') code: string) {
    return this.team.accept(userId(req), code);
  }

  @Patch('team-members/:memberId')
  @ApiOperation({ summary: '선생님 역할 바꾸기' })
  updateMemberRole(@Req() req: Request, @Param('memberId', ParseUUIDPipe) memberId: string, @Body() dto: UpdateMemberRoleDto) {
    return this.team.updateRole(userId(req), memberId, dto.role);
  }

  @Delete('team-members/:memberId')
  @ApiOperation({ summary: '선생님 내보내기(본인이면 나가기)' })
  removeMember(@Req() req: Request, @Param('memberId', ParseUUIDPipe) memberId: string) {
    return this.team.remove(userId(req), memberId);
  }

  @Post('academies/:academyId/transfer-owner')
  @ApiOperation({ summary: '원장 넘기기(원장만). 넘긴 사람은 관리자가 된다' })
  transferOwner(@Req() req: Request, @Param('academyId', ParseUUIDPipe) academyId: string, @Body() dto: TransferOwnerDto) {
    return this.team.transferOwner(userId(req), academyId, dto.userId);
  }

  @Put('academies/:academyId/team/:teacherId/classes')
  @ApiOperation({ summary: '선생님 담당 반 정하기' })
  setMemberClasses(
    @Req() req: Request,
    @Param('academyId', ParseUUIDPipe) academyId: string,
    @Param('teacherId', ParseUUIDPipe) teacherId: string,
    @Body() dto: MemberClassesDto,
  ) {
    return this.team.setClasses(userId(req), academyId, teacherId, dto.classIds);
  }
}
