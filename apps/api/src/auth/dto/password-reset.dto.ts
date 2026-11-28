import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Matches, MinLength } from 'class-validator';

export class PasswordResetRequestDto {
  @ApiProperty({ example: 'teacher@edupick.kr' })
  @IsEmail({}, { message: '이메일 형식이 올바르지 않습니다.' })
  email: string;
}

export class PasswordResetConfirmDto {
  @ApiProperty({ example: 'teacher@edupick.kr' })
  @IsEmail({}, { message: '이메일 형식이 올바르지 않습니다.' })
  email: string;

  @ApiProperty({ example: '123456', description: '문자로 받은 6자리 인증번호' })
  @Matches(/^\d{6}$/, { message: '인증번호 6자리를 입력해 주세요.' })
  code: string;

  @ApiProperty({ example: 'new-password-1234' })
  @IsString()
  @MinLength(8, { message: '비밀번호는 8자 이상이어야 합니다.' })
  newPassword: string;
}
