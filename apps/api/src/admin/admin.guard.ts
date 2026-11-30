import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { ADMIN_2FA_HEADER, AdminAuthService } from './admin-auth.service';

/** 2단계 인증 전에도 부를 수 있는 운영자 API(상태 확인, 인증번호 받기·확인) */
export const SKIP_ADMIN_2FA = 'skipAdmin2fa';
export const SkipAdmin2fa = () => SetMetadata(SKIP_ADMIN_2FA, true);

/**
 * 운영자 전용. JwtAuthGuard 다음에 쓴다.
 * 1) 환경 변수 ADMIN_EMAILS(쉼표로 구분)에 있는 이메일만 통과한다. 비어 있으면 아무도 통과하지 못한다.
 * 2) 휴대폰 2단계 인증 토큰(x-admin-2fa)이 있어야 한다. 없으면 403과 code ADMIN_2FA_REQUIRED.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
    private readonly auth: AdminAuthService,
  ) {}

  canActivate(context: ExecutionContext) {
    const allowed = (this.config.get<string>('ADMIN_EMAILS') ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);
    const req = context.switchToHttp().getRequest();
    const email = (req.user?.email ?? '').toLowerCase();
    if (!email || !allowed.includes(email)) throw new ForbiddenException('운영자만 볼 수 있어요.');

    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_ADMIN_2FA, [context.getHandler(), context.getClass()]);
    if (skip) return true;
    const token = req.headers?.[ADMIN_2FA_HEADER] as string | undefined;
    if (!this.auth.verifyToken(token, req.user.id)) {
      throw new ForbiddenException({ statusCode: 403, code: 'ADMIN_2FA_REQUIRED', message: '운영자 화면은 휴대폰 인증이 필요해요.' });
    }
    return true;
  }
}
