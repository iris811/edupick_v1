import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * 운영자 전용. JwtAuthGuard 다음에 쓴다.
 * 환경 변수 ADMIN_EMAILS(쉼표로 구분)에 있는 이메일만 통과한다. 비어 있으면 아무도 통과하지 못한다.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext) {
    const allowed = (this.config.get<string>('ADMIN_EMAILS') ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);
    const email = (context.switchToHttp().getRequest().user?.email ?? '').toLowerCase();
    if (!email || !allowed.includes(email)) throw new ForbiddenException('운영자만 볼 수 있어요.');
    return true;
  }
}
