import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';

/**
 * 운영자에게 가는 메일(요청 알림, 2단계 인증번호 예비 전달). SMTP로 보낸다.
 * - SMTP_HOST, SMTP_PORT(기본 465), SMTP_USER, SMTP_PASS, MAIL_FROM(없으면 SMTP_USER)
 *   예: Gmail은 smtp.gmail.com / 465 / 지메일 주소 / 앱 비밀번호
 * - 받는 사람: ADMIN_NOTIFY_EMAILS(없으면 ADMIN_EMAILS)
 * 설정이 없으면 보내지 않고 로그만 남긴다(서비스는 그대로 돈다).
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger('MailService');
  private readonly transporter: Transporter | null;
  private readonly from: string | null;

  constructor(private readonly config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    const user = config.get<string>('SMTP_USER');
    const pass = config.get<string>('SMTP_PASS');
    if (host && user && pass) {
      const port = Number(config.get<string>('SMTP_PORT') ?? 465);
      this.transporter = createTransport({ host, port, secure: port === 465, auth: { user, pass } });
      this.from = config.get<string>('MAIL_FROM') || user;
    } else {
      this.transporter = null;
      this.from = null;
      this.logger.warn('SMTP 설정이 없어 메일을 보내지 않습니다(SMTP_HOST·SMTP_USER·SMTP_PASS).');
    }
  }

  get enabled() {
    return this.transporter !== null;
  }

  /** 운영자 알림을 받을 주소 */
  adminRecipients() {
    const raw = this.config.get<string>('ADMIN_NOTIFY_EMAILS') || this.config.get<string>('ADMIN_EMAILS') || '';
    return raw
      .split(',')
      .map((email) => email.trim())
      .filter(Boolean);
  }

  /** 보내고 성공 여부를 돌려준다. 실패해도 예외를 던지지 않는다 */
  async send(to: string[], subject: string, text: string): Promise<boolean> {
    if (!to.length) return false;
    if (!this.transporter) {
      this.logger.log(`[메일 꺼짐] to=${to.length}명 subject=${subject}`);
      return false;
    }
    try {
      await this.transporter.sendMail({ from: `에듀픽 운영 <${this.from}>`, to: to.join(', '), subject, text });
      return true;
    } catch (error) {
      this.logger.warn(`메일 발송 실패: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  /** 운영자 모두에게 */
  notifyAdmins(subject: string, text: string) {
    return this.send(this.adminRecipients(), subject, text);
  }
}

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
