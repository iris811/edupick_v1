import { BadRequestException, HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { MESSAGE_PROVIDER, MessageProvider, normalizePhone } from '../messaging/messaging.types';

const CODE_TTL_MS = 10 * 60_000;
const RESEND_INTERVAL_MS = 60_000;
const DAILY_LIMIT = 10;
const MAX_ATTEMPTS = 5;
/** 인증하면 이 시간 동안 다시 묻지 않는다 */
export const ADMIN_2FA_TTL_MS = 12 * 3600_000;
export const ADMIN_2FA_HEADER = 'x-admin-2fa';

const maskPhone = (digits: string) => `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
const maskEmail = (email: string) => {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  return `${name.slice(0, 2)}${'*'.repeat(Math.max(1, name.length - 2))}@${domain}`;
};

/**
 * 인증번호를 보내는 길
 * - sms: 실제 발송(솔라피)일 때 운영자 휴대폰으로 문자
 * - mail: 시험 발송 모드 + 메일 설정(SMTP)이 있을 때 운영자 메일로(휴대폰 번호 없어도 됨)
 * - log: 시험 발송 모드 + 메일 설정 없음 → 서버 로그에만 남는다
 */
export type AdminOtpChannel = 'sms' | 'mail' | 'log';
export const pickOtpChannel = (providerName: string, mailEnabled: boolean): AdminOtpChannel =>
  providerName !== 'mock' ? 'sms' : mailEnabled ? 'mail' : 'log';

/**
 * 운영자 2단계 인증: 6자리 인증번호 → 맞으면 12시간짜리 서명 토큰.
 * 운영자 API는 이 토큰(x-admin-2fa 헤더)이 있어야 열린다(AdminGuard).
 * 실제 발송(솔라피)이면 운영자 휴대폰 문자로, 그 전(시험 발송 모드)에는 운영자 메일(SMTP)로 보낸다.
 * ADMIN_2FA=off는 화면 자동 테스트 전용이다(운영에 넣지 않는다).
 */
@Injectable()
export class AdminAuthService {
  private readonly logger = new Logger('AdminAuth');

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    @Inject(MESSAGE_PROVIDER) private readonly messageProvider: MessageProvider,
  ) {
    if (this.disabled) this.logger.warn('ADMIN_2FA=off — 운영자 2단계 인증이 꺼져 있습니다(자동 테스트 전용).');
  }

  get disabled() {
    return this.config.get<string>('ADMIN_2FA') === 'off';
  }

  private secret() {
    return `${this.config.get<string>('JWT_SECRET') ?? 'edupick-dev-secret'}:admin-2fa`;
  }

  private hashCode(userId: string, code: string) {
    return createHmac('sha256', this.secret()).update(`${userId}:${code}`).digest('hex');
  }

  sign(userId: string, now = Date.now()) {
    const body = Buffer.from(JSON.stringify({ uid: userId, exp: now + ADMIN_2FA_TTL_MS })).toString('base64url');
    return `${body}.${createHmac('sha256', this.secret()).update(body).digest('base64url')}`;
  }

  /** 토큰이 이 사용자 것이고 만료 전인지 */
  verifyToken(token: string | undefined, userId: string, now = Date.now()) {
    if (this.disabled) return true;
    if (!token) return false;
    const [body, mac] = token.split('.');
    if (!body || !mac) return false;
    const expected = createHmac('sha256', this.secret()).update(body).digest('base64url');
    const a = Buffer.from(mac);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as { uid?: string; exp?: number };
      return payload.uid === userId && typeof payload.exp === 'number' && payload.exp > now;
    } catch {
      return false;
    }
  }

  get channel(): AdminOtpChannel {
    return pickOtpChannel(this.messageProvider.name, this.mail.enabled);
  }

  async status(userId: string, token: string | undefined) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true } });
    const phone = normalizePhone(user?.phone);
    return {
      verified: this.verifyToken(token, userId),
      twoFactorOff: this.disabled,
      phone: phone ? maskPhone(phone) : null,
      channel: this.channel,
    };
  }

  async sendCode(userId: string, email: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true } });
    const phone = normalizePhone(user?.phone);
    const channel = this.channel;
    if (channel === 'mail' && !email) throw new BadRequestException('운영자 계정에 이메일이 없어요. 이메일로 가입한 운영자 계정으로 들어와 주세요.');
    if (channel !== 'mail' && !phone) throw new BadRequestException('운영자 계정에 휴대폰 번호가 없어요. 강사 화면 ‘계정’에서 휴대폰 번호를 넣어 주세요.');
    const recent = await this.prisma.adminOtp.findMany({
      where: { userId, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (recent.length >= DAILY_LIMIT) throw new HttpException('오늘은 인증번호를 더 받을 수 없어요. 내일 다시 해 주세요.', HttpStatus.TOO_MANY_REQUESTS);
    if (recent[0] && Date.now() - recent[0].createdAt.getTime() < RESEND_INTERVAL_MS) {
      throw new HttpException('인증번호는 1분에 한 번 받을 수 있어요. 잠시 뒤 다시 눌러 주세요.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const otp = await this.prisma.adminOtp.create({
      data: { userId, codeHash: this.hashCode(userId, code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    });
    const text = `[에듀픽] 운영자 화면 인증번호는 ${code} 입니다. 10분 안에 입력해 주세요. 본인이 요청하지 않았다면 알려 주세요.`;

    if (channel === 'mail') {
      const ok = await this.mail.send([email], '[에듀픽] 운영자 화면 인증번호', text);
      if (!ok) {
        await this.prisma.adminOtp.delete({ where: { id: otp.id } });
        throw new HttpException(
          '인증번호 메일을 보내지 못했어요. 메일 설정(SMTP 주소·앱 비밀번호)을 확인해 주세요.',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      return { channel, to: maskEmail(email) };
    }

    // sms: 실제 문자 / log: 시험 발송기라 서버 로그에만 남는다
    const [result] = await this.messageProvider.send([{ to: phone!, text }]);
    if (!result?.ok) {
      this.logger.warn(`운영자 인증번호 문자 실패: ${result?.error ?? 'unknown'}`);
      if (channel === 'sms') {
        await this.prisma.adminOtp.delete({ where: { id: otp.id } });
        throw new HttpException('인증번호 문자를 보내지 못했어요. 잠시 뒤 다시 받아 주세요.', HttpStatus.SERVICE_UNAVAILABLE);
      }
    }
    return { channel, to: maskPhone(phone!) };
  }

  async verifyCode(userId: string, code: string) {
    const invalid = new BadRequestException('인증번호가 맞지 않거나 만료됐어요. 인증번호를 다시 받아 주세요.');
    const otp = await this.prisma.adminOtp.findFirst({ where: { userId, usedAt: null }, orderBy: { createdAt: 'desc' } });
    if (!otp || otp.expiresAt < new Date() || otp.attempts >= MAX_ATTEMPTS) throw invalid;
    const expected = Buffer.from(otp.codeHash, 'hex');
    const actual = Buffer.from(this.hashCode(userId, code.trim()), 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      await this.prisma.adminOtp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw invalid;
    }
    await this.prisma.adminOtp.update({ where: { id: otp.id }, data: { usedAt: new Date() } });
    return { token: this.sign(userId), expiresInMs: ADMIN_2FA_TTL_MS };
  }
}
