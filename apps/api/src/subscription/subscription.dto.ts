import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

export class ReportPlatformInvoiceDto {
  @IsString() @MinLength(1, { message: '입금자명을 적어 주세요.' }) @MaxLength(30) depositorName!: string;
}

export class AdminPlatformInvoiceActionDto {
  @IsIn(['CONFIRM', 'UNCONFIRM', 'VOID', 'TAX_INVOICE']) action!: 'CONFIRM' | 'UNCONFIRM' | 'VOID' | 'TAX_INVOICE';
  @IsString() @MinLength(2, { message: '이유를 적어 주세요.' }) @MaxLength(300) reason!: string;
  @IsOptional() @IsString() @MaxLength(500) memo?: string;
}

export class AdminSubscriptionUpdateDto {
  @IsString() @MinLength(2, { message: '수정 이유를 적어 주세요.' }) @MaxLength(300) reason!: string;
  @ApiPropertyOptional({ description: '월 공급가(원). null이면 요금표대로, 0이면 무료', nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  customPrice?: number | null;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) trialEndsAt?: string;
  @IsOptional() @IsBoolean() canceled?: boolean;
}
