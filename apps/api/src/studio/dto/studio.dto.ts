import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AttendanceStatus, DayOfWeek, DiscountType, InvoicePaidMethod, InvoiceStatus, RosterStudentStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export class RosterStudentInputDto {
  @ApiProperty({ example: '김하린' })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name!: string;

  @ApiPropertyOptional({ example: '김지은' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  parentName?: string;

  @ApiProperty({ example: '010-1234-5678' })
  @IsString()
  @MaxLength(20)
  parentPhone!: string;

  @ApiPropertyOptional({ description: '반 ID (선택)' })
  @IsOptional()
  @IsUUID()
  classId?: string;

  @ApiPropertyOptional({ description: '월 수강료. 비우면 반 수강료 사용', example: 220000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  monthlyFee?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  memo?: string;

  @ApiProperty({ example: '2026-12-15', description: '수업 시작일(필수). 납부일과 첫 달 수강료의 기준' })
  @IsDateString({}, { message: '수업 시작일을 넣어 주세요.' })
  startDate!: string;

  @ApiPropertyOptional({ description: '이 원생만 따로 정한 납부일(1~31). 비우면 학원 방식을 따른다' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  payDay?: number;
}

export class BulkRosterDto {
  @ApiProperty({ type: [RosterStudentInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => RosterStudentInputDto)
  students!: RosterStudentInputDto[];
}

export class UpdateRosterStudentDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(40) name?: string;
  @IsOptional() @IsString() @MaxLength(40) parentName?: string;
  @IsOptional() @IsString() @MaxLength(20) parentPhone?: string;
  @IsOptional() @IsUUID() classId?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) monthlyFee?: number | null;
  @IsOptional() @IsString() @MaxLength(200) memo?: string;
  @IsOptional() @IsEnum(RosterStudentStatus) status?: RosterStudentStatus;
  /** 수업 시작일(YYYY-MM-DD). null이면 지운다 */
  @IsOptional() @IsDateString() startDate?: string | null;
  /** null이면 학원 방식으로 되돌린다 */
  @IsOptional() @ValidateIf((_, value) => value !== null) @Type(() => Number) @IsInt() @Min(1) @Max(31) payDay?: number | null;
}

export class MonthQueryDto {
  @ApiProperty({ example: '2026-12' })
  @Matches(MONTH_PATTERN, { message: 'month는 YYYY-MM 형식이어야 합니다.' })
  month!: string;
}

export class GenerateInvoicesDto extends MonthQueryDto {
  @ApiPropertyOptional({ example: '2026-12-05' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiPropertyOptional({ description: '생성 직후 학부모에게 청구 안내 발송', default: false })
  @IsOptional()
  @IsBoolean()
  send?: boolean;

  @ApiPropertyOptional({ description: '이번 달만 다른 금액 [{ studentId, amount }]', type: 'array' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => AmountOverrideDto)
  overrides?: AmountOverrideDto[];
}

export class AmountOverrideDto {
  @IsUUID() studentId!: string;
  @Type(() => Number) @IsInt() @Min(0) amount!: number;
}

export class SiblingDiscountDto {
  @ApiPropertyOptional({ enum: DiscountType, nullable: true, description: 'null이면 형제 할인 끔' })
  @IsOptional()
  @IsEnum(DiscountType)
  type?: DiscountType | null;

  @ApiProperty({ description: '금액(원) 또는 비율(%)' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  value!: number;
}

export class AttendanceQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date는 YYYY-MM-DD 형식이어야 합니다.' })
  date!: string;
}

export class AttendanceRecordDto {
  @IsUUID() studentId!: string;
  /** null이면 기록을 지운다(미체크) */
  @IsOptional() @IsEnum(AttendanceStatus) status?: AttendanceStatus | null;
}

export class SaveAttendanceDto extends AttendanceQueryDto {
  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => AttendanceRecordDto)
  records!: AttendanceRecordDto[];
}

export class NotifyAbsenceDto extends AttendanceQueryDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @IsUUID('all', { each: true })
  studentIds!: string[];
}

export class InvoiceIdsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  invoiceIds!: string[];
}

export class UpdateInvoiceDto {
  @ApiPropertyOptional({ enum: InvoiceStatus })
  @IsOptional()
  @IsEnum(InvoiceStatus)
  status?: InvoiceStatus;

  @ApiPropertyOptional({ enum: InvoicePaidMethod })
  @IsOptional()
  @IsEnum(InvoicePaidMethod)
  paidMethod?: InvoicePaidMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  amount?: number;

  @ApiPropertyOptional({ description: '금액을 바꾼 이유(학부모 안내 페이지에 보임)' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  note?: string;
}

export class BankAccountDto {
  @ApiProperty({ example: '국민은행' })
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  bankName!: string;

  @ApiProperty({ example: '123456-01-123456' })
  @IsString()
  @Matches(/^[0-9-]{6,30}$/, { message: '계좌번호는 숫자와 - 만 입력할 수 있습니다.' })
  bankAccount!: string;

  @ApiProperty({ example: '홍길동' })
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  bankHolder!: string;
}

export class SendBroadcastDto {
  @ApiProperty({ example: '12월 발표회 안내' })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  title!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  content!: string;

  @ApiPropertyOptional({ description: '특정 반에만 발송. 비우면 재원생 전체' })
  @IsOptional()
  @IsUUID()
  classId?: string;
}

export class ReportDepositDto {
  @ApiProperty({ example: '김지은' })
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  depositorName!: string;
}

export class AutoRemindSettingsDto {
  @ApiProperty({ description: '자동 독촉 켜기' })
  @IsBoolean()
  enabled: boolean;

  @ApiProperty({ description: '납부기한 며칠 뒤에 처음 보낼지', enum: [1, 3, 7] })
  @Type(() => Number)
  @IsIn([1, 3, 7])
  daysAfterDue: number;

  @ApiProperty({ description: '첫 독촉 뒤 7일마다 다시 보낼지(청구서당 최대 3번)' })
  @IsBoolean()
  repeatWeekly: boolean;
}

export class PayDaySettingsDto {
  @ApiProperty({ enum: ['FIXED', 'START_DAY'], description: 'FIXED: 모두 같은 날 / START_DAY: 원생마다 수업 시작일의 날짜' })
  @IsIn(['FIXED', 'START_DAY'])
  mode!: 'FIXED' | 'START_DAY';

  @ApiProperty({ description: '매달 납부일(1~31, 없는 날이면 말일)', example: 10 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  day!: number;

  @ApiProperty({ description: '납부일 자동 안내 켜기' })
  @IsBoolean()
  autoNotice!: boolean;

  @ApiProperty({ description: '납부일 며칠 전에 안내할지', enum: [0, 1, 3] })
  @Type(() => Number)
  @IsIn([0, 1, 3])
  daysBefore!: number;
}

// ─── 대기자 ───

export class AddWaitlistDto {
  @ApiProperty() @IsUUID() classId!: string;
  @ApiProperty({ example: '김하린' }) @IsString() @MinLength(1) @MaxLength(40) childName!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) parentName?: string;
  @ApiProperty({ example: '010-1234-5678' }) @IsString() @MaxLength(20) parentPhone!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) note?: string;
}

export class UpdateWaitlistDto {
  @IsOptional() @IsString() @MaxLength(200) note?: string;
  @IsOptional() @IsString() @MaxLength(20) parentPhone?: string;
  /** CANCELLED: 대기에서 빼기, WAITING: 수락을 되돌려 다시 대기로 */
  @IsOptional() @IsIn(['CANCELLED', 'WAITING']) status?: 'CANCELLED' | 'WAITING';
}

export class CreateSeatOfferDto {
  @ApiPropertyOptional({ description: '보낼 대기자. 비우면 그 타임의 대기자 전체' })
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID('all', { each: true }) entryIds?: string[];
  @ApiPropertyOptional({ description: '안내할 자리 수. 비우면 남은 자리 전부' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) seats?: number;
  @ApiProperty({ enum: [1, 2, 6, 24], description: '동시: 응답 마감까지 시간, 순번대로: 한 사람당 응답 시간' })
  @Type(() => Number) @IsIn([1, 2, 6, 24]) expiresInHours!: number;
  @ApiPropertyOptional({ enum: ['SIMULTANEOUS', 'SEQUENTIAL'], description: '동시에(선착순) / 순번대로 한 명씩' })
  @IsOptional() @IsIn(['SIMULTANEOUS', 'SEQUENTIAL']) mode?: 'SIMULTANEOUS' | 'SEQUENTIAL';
}

export class SeatOfferResponseDto {
  @ApiProperty({ description: 'true: 등록할게요, false: 이번엔 괜찮아요' }) @IsBoolean() accept!: boolean;
}

export class EnrollWaitlistDto {
  @ApiProperty({ example: '2026-12-03', description: '수업 시작일(필수). 납부일과 첫 달 수강료의 기준' })
  @IsDateString({}, { message: '수업 시작일을 넣어 주세요.' }) startDate!: string;
  @ApiPropertyOptional({ description: '월 수강료(비우면 반 수강료)' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) monthlyFee?: number;
}

// ─── 추가 청구(대회비·유니폼비 등) ───

export class CreateChargeDto {
  @ApiProperty({ example: '12월 대회 참가비' }) @IsString() @MinLength(1) @MaxLength(30) title!: string;
  @ApiProperty({ example: 30000 }) @Type(() => Number) @IsInt() @Min(1) amount!: number;
  @ApiPropertyOptional({ example: '2026-12-10' }) @IsOptional() @IsDateString() dueDate?: string;
  @ApiPropertyOptional({ description: '반 단위 청구(그 반 재원생 전체)' }) @IsOptional() @IsUUID() classId?: string;
  @ApiPropertyOptional({ description: '원생 직접 선택. classId보다 우선' })
  @IsOptional() @IsArray() @ArrayMaxSize(500) @IsUUID('all', { each: true }) studentIds?: string[];
  @ApiPropertyOptional({ type: [AmountOverrideDto], description: '원생별 금액(예: 유니폼 사이즈별)' })
  @IsOptional() @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => AmountOverrideDto) overrides?: AmountOverrideDto[];
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() send?: boolean;
}

// ─── 수업 변경(휴강·장소·시간) ───

export class ClassChangeDayQueryDto {
  @ApiProperty({ example: '2026-12-02' }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
}

export class CreateClassChangeDto {
  @ApiProperty({ example: '2026-12-02' }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @ApiProperty({ enum: ['CANCEL', 'VENUE', 'TIME'] }) @IsIn(['CANCEL', 'VENUE', 'TIME']) type!: 'CANCEL' | 'VENUE' | 'TIME';
  @ApiProperty() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true }) classIds!: string[];
  @ApiProperty({ example: '강사 사정' }) @IsString() @MinLength(1) @MaxLength(30) reason!: string;
  @ApiPropertyOptional({ example: '○○초 체육관' }) @IsOptional() @IsString() @MaxLength(40) venue?: string;
  @ApiPropertyOptional({ example: '17:00' }) @IsOptional() @Matches(/^\d{2}:\d{2}$/) newStartTime?: string;
  @ApiPropertyOptional({ example: '보강 일정은 따로 알려 드릴게요.' }) @IsOptional() @IsString() @MaxLength(100) makeupNote?: string;
}

/** 발송 실패 화면에서 학부모 번호 바로 고치기(같은 번호를 쓰던 형제도 함께) */
export class FixParentPhoneDto {
  @ApiProperty({ example: '010-1234-5678' }) @IsString() @MaxLength(20) parentPhone!: string;
}

export class MoveWaitlistDto {
  @ApiProperty({ enum: ['up', 'down'] }) @IsIn(['up', 'down']) direction!: 'up' | 'down';
}

// ─── 공개 대기 신청(대기자 C단계) ───

export class JoinKakaoDto {
  @ApiProperty() @IsString() @MaxLength(512) code!: string;
  @ApiProperty() @IsString() @MaxLength(300) redirectUri!: string;
}

export class JoinApplyDto {
  @ApiPropertyOptional({ description: '카카오 확인 토큰(/kakao 응답)' }) @IsOptional() @IsString() @MaxLength(1000) applicantToken?: string;
  @ApiProperty() @IsArray() @ArrayMaxSize(5) @IsUUID('all', { each: true }) classIds!: string[];
  @ApiProperty({ example: '김하린' }) @IsString() @MinLength(1) @MaxLength(40) childName!: string;
  @ApiPropertyOptional({ example: 2019 }) @IsOptional() @Type(() => Number) @IsInt() birthYear?: number;
  @ApiProperty({ example: '김지은' }) @IsString() @MinLength(1) @MaxLength(40) parentName!: string;
  @ApiProperty({ example: '010-1234-5678' }) @IsString() @MaxLength(20) parentPhone!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) note?: string;
  @ApiProperty({ description: '개인정보 수집·이용 동의' }) @IsBoolean() agree!: boolean;
  /** 봇 막기용 빈칸(사람에게는 보이지 않음) */
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}

export class JoinCancelDto {
  @ApiProperty() @IsUUID() entryId!: string;
}

export class JoinSettingsDto {
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiProperty() @IsBoolean() showWaitCount!: boolean;
  @ApiProperty() @IsBoolean() requireKakao!: boolean;
  @ApiPropertyOptional({ description: '신청 링크에 보일 타임' }) @IsOptional() @IsArray() @ArrayMaxSize(200) @IsUUID('all', { each: true }) openClassIds?: string[];
  @ApiPropertyOptional({ description: '링크(코드) 새로 만들기 — 예전 링크·포스터는 열리지 않는다' }) @IsOptional() @IsBoolean() regenerate?: boolean;
}

// ─── 차량(셔틀) 알림 ───

export class VehicleDto {
  @ApiProperty({ example: '1호차' }) @IsString() @MinLength(1) @MaxLength(20) name!: string;
  @ApiPropertyOptional({ example: '스타렉스 · 기사 김기사' }) @IsOptional() @IsString() @MaxLength(60) note?: string;
}

export class BusStopInputDto {
  @IsString() @MinLength(1) @MaxLength(40) name!: string;
  @IsOptional() @Matches(/^\d{2}:\d{2}$/) time?: string;
  @IsArray() @ArrayMaxSize(60) @IsUUID('all', { each: true }) studentIds!: string[];
}

export class BusRouteDto {
  @ApiProperty() @IsUUID() vehicleId!: string;
  @ApiProperty({ example: '하원 1코스' }) @IsString() @MinLength(1) @MaxLength(30) name!: string;
  @ApiProperty({ enum: ['PICKUP', 'DROPOFF'] }) @IsIn(['PICKUP', 'DROPOFF']) direction!: 'PICKUP' | 'DROPOFF';
  @ApiProperty() @IsArray() @ArrayMaxSize(7) @IsIn(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'], { each: true }) days!: DayOfWeek[];
  @ApiProperty({ example: '15:40' }) @Matches(/^\d{2}:\d{2}$/) departTime!: string;
  @ApiProperty({ type: [BusStopInputDto] }) @IsArray() @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => BusStopInputDto) stops!: BusStopInputDto[];
}

export class ShuttleNotifyDto {
  @IsBoolean() board!: boolean;
  @IsBoolean() alight!: boolean;
  @IsBoolean() arriving!: boolean;
  /** 웹 푸시를 못 받는 학부모에게 ‘곧 도착’을 알림톡으로(건당 요금) */
  @IsOptional() @IsBoolean() kakaoFallback?: boolean;
}

export class ShuttleSetupGuideDto {
  /** true면 안내를 이미 받았어도 알림 안 켠 학부모 모두에게 다시 */
  @IsOptional() @IsBoolean() resend?: boolean;
}

export class GuideSessionDto {
  @ApiProperty({ example: '1234' }) @Matches(/^\d{4}$/) pin!: string;
}

export class BusEventDto {
  @ApiProperty({ enum: ['BOARD', 'ALIGHT', 'SKIP', 'ARRIVING'] }) @IsIn(['BOARD', 'ALIGHT', 'SKIP', 'ARRIVING']) type!: 'BOARD' | 'ALIGHT' | 'SKIP' | 'ARRIVING';
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() stopId?: string;
}

export class BusFinishDto {
  /** 등원: 탄 아이를 모두 학원 도착(하차)으로 */
  @IsOptional() @IsBoolean() alightAll?: boolean;
  /** 안 내린 아이가 있어도 끝내기(확인한 뒤) */
  @IsOptional() @IsBoolean() force?: boolean;
}

export class PushKeysDto {
  @IsString() @MaxLength(200) p256dh!: string;
  @IsString() @MaxLength(100) auth!: string;
}

export class PushSubscribeDto {
  @IsString() @MaxLength(1000) endpoint!: string;
  @ValidateNested() @Type(() => PushKeysDto) keys!: PushKeysDto;
  /** 브라우저 PushSubscription.toJSON()에 늘 들어오는 값(대개 null). 쓰지 않지만 받아 둔다 */
  @IsOptional() expirationTime?: number | null;
}

export class PushUnsubscribeDto {
  @IsString() @MaxLength(1000) endpoint!: string;
}

// ─── 선생님(팀) ───

export class CreateInviteDto {
  @ApiProperty({ enum: ['MANAGER', 'TEACHER'] }) @IsIn(['MANAGER', 'TEACHER']) role!: 'MANAGER' | 'TEACHER';
}

export class UpdateMemberRoleDto {
  @ApiProperty({ enum: ['MANAGER', 'TEACHER'] }) @IsIn(['MANAGER', 'TEACHER']) role!: 'MANAGER' | 'TEACHER';
}

export class MemberClassesDto {
  @ApiProperty({ type: [String] }) @IsArray() @IsUUID('all', { each: true }) classIds!: string[];
}

export class TransferOwnerDto {
  @ApiProperty({ description: '새 원장(이 학원 선생님)의 사용자 ID' }) @IsUUID() userId!: string;
}

// ─── 운영팀 요청 ───

export const SUPPORT_CATEGORIES = ['DATA_FIX', 'BILLING', 'MESSAGING', 'SHUTTLE', 'ACCOUNT', 'OTHER'] as const;

export class CreateSupportRequestDto {
  @ApiProperty({ enum: SUPPORT_CATEGORIES }) @IsIn(SUPPORT_CATEGORIES) category!: (typeof SUPPORT_CATEGORIES)[number];
  @IsString() @MinLength(5, { message: '무엇을 도와 드릴지 조금 더 적어 주세요(5자 이상).' }) @MaxLength(2000) content!: string;
}

// ─── 처음 설정·합류 요청·체험 학원 ───

export class OnboardingStepDto {
  /** 다음에 할 단계(2~5). null이면 마법사 끝 */
  @IsOptional() @IsInt() @Min(2) @Max(5) step!: number | null;
}

export class JoinRequestDto {
  @IsOptional() @IsString() @MaxLength(20) title?: string;
  @IsOptional() @IsString() @MaxLength(300) message?: string;
}

export class JoinDecisionDto {
  @IsBoolean() approve!: boolean;
  @IsOptional() @IsIn(['MANAGER', 'TEACHER']) role?: 'MANAGER' | 'TEACHER';
}

export class DemoAcademyDto {
  @IsString() @MaxLength(20) kind!: string;
}

export class MemberTitleDto {
  @IsString() @MaxLength(20) title!: string;
}
