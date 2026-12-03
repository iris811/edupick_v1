import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

/** 운영자 수정에는 늘 이유를 받는다(요청 번호, 전화 문의 등). 작업 기록에 남는다 */
class ReasonDto {
  @ApiProperty({ description: '수정 이유(작업 기록에 남음)' })
  @IsString()
  @MinLength(2, { message: '수정 이유를 적어 주세요.' })
  @MaxLength(300)
  reason!: string;

  @ApiPropertyOptional({ description: '이 수정이 처리하는 운영팀 요청' })
  @IsOptional()
  @IsUUID()
  requestId?: string;
}

export class AdminAcademyUpdateDto extends ReasonDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(60) name?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) address?: string;
  @IsOptional() @IsString() @MaxLength(30) bankName?: string;
  @IsOptional() @IsString() @MaxLength(40) bankAccount?: string;
  @IsOptional() @IsString() @MaxLength(30) bankHolder?: string;
  @IsOptional() @IsIn(['ACTIVE', 'INACTIVE']) status?: 'ACTIVE' | 'INACTIVE';
  @IsOptional() @IsBoolean() isDemo?: boolean;
  /** 요금제(차량 기능은 PLUS) */
  @IsOptional() @IsIn(['BASIC', 'PLUS']) plan?: 'BASIC' | 'PLUS';
}

export class AdminStudentUpdateDto extends ReasonDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(30) name?: string;
  @IsOptional() @IsString() @MaxLength(20) parentPhone?: string;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) monthlyFee?: number;
  @IsOptional() @IsIn(['ACTIVE', 'PAUSED', 'LEFT']) status?: 'ACTIVE' | 'PAUSED' | 'LEFT';
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) startDate?: string;
}

export class AdminRequestUpdateDto {
  @IsOptional() @IsIn(['OPEN', 'IN_PROGRESS', 'DONE']) status?: 'OPEN' | 'IN_PROGRESS' | 'DONE';
  /** 학원에 보이는 답변 */
  @IsOptional() @IsString() @MaxLength(2000) reply?: string;
  /** 운영자끼리만 보는 메모 */
  @IsOptional() @IsString() @MaxLength(2000) adminNote?: string;
}

export class AdminErrorResolveDto {
  @IsBoolean() resolved!: boolean;
}

export class AdminVerifyAcademyDto {
  @IsBoolean() verified!: boolean;
  @IsString() @MinLength(2, { message: '확인 이유를 적어 주세요.' }) @MaxLength(300) reason!: string;
}

export class AdminOtpVerifyDto {
  @Matches(/^\d{6}$/, { message: '인증번호 6자리를 넣어 주세요.' }) code!: string;
}
