import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsNumber,
  IsBoolean,
  IsArray,
} from 'class-validator';
import { MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateAcademyDto {
  @ApiProperty({ description: '학원 이름', example: '루비 발레 스튜디오' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({
    description: '학원 주소',
    example: '서울시 강남구 역삼동 123-45',
  })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiPropertyOptional({ description: '위도. 비우면 주소로 자동으로 찾는다', example: 37.5012 })
  @IsOptional()
  @IsNumber()
  lat?: number;

  @ApiPropertyOptional({ description: '경도. 비우면 주소로 자동으로 찾는다', example: 127.0396 })
  @IsOptional()
  @IsNumber()
  lng?: number;

  @ApiPropertyOptional({
    description: '전화번호',
    example: '02-1234-5678',
  })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({
    description: '카테고리 목록',
    example: ['발레', '무용'],
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  categories: string[];

  @ApiPropertyOptional({
    description: '학원 설명',
    example: '15년 전통의 발레 전문 스튜디오입니다.',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description: '셔틀 운영 여부',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  hasShuttle?: boolean;

  @ApiPropertyOptional({
    description: '주차 가능 여부',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  hasParking?: boolean;

  @ApiPropertyOptional({
    description: '최소 월 수업료',
    example: 150000,
  })
  @IsOptional()
  @IsNumber()
  monthlyFeeMin?: number;

  @ApiPropertyOptional({
    description: '최대 월 수업료',
    example: 300000,
  })
  @IsOptional()
  @IsNumber()
  monthlyFeeMax?: number;

  @ApiPropertyOptional({ description: '학원 관리자(만든 사람)의 직함: 원장, 실장, 강사, 직접 쓴 말', example: '실장' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ownerTitle?: string;

  @ApiPropertyOptional({ description: '사업자등록번호(선택, 숫자 10자리)', example: '123-45-67890' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  bizNo?: string;

  @ApiPropertyOptional({ description: '처음 설정 마법사에서 만들면 true(다음 단계부터 이어서 한다)' })
  @IsOptional()
  @IsBoolean()
  onboarding?: boolean;
}
