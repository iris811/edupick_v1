import { Logger } from '@nestjs/common';
import { MessageChannel } from '@prisma/client';
import { createHmac, randomBytes } from 'crypto';
import {
  MessageProvider,
  OutgoingMessage,
  SendResult,
  smsByteLength,
} from '../messaging.types';

export interface SolapiConfig {
  apiKey: string;
  apiSecret: string;
  /** 솔라피에 등록·인증된 발신번호 */
  sender: string;
  /** 카카오 비즈니스 채널 연동 후 발급되는 pfId. 없으면 SMS/LMS로만 발송 */
  pfId?: string;
  baseUrl?: string;
}

const SMS_MAX_BYTES = 90;

/**
 * Solapi REST v4 연동.
 * - 알림톡(ATA): pfId + templateId가 있으면 우선 발송, 실패 시 text로 SMS/LMS 대체 발송(disableSms=false)
 * - SMS/LMS: 본문 90byte 초과 시 LMS
 * 문서: https://developers.solapi.com/references/messages/sendManyDetail
 */
export class SolapiMessageProvider implements MessageProvider {
  readonly name = 'solapi' as const;
  private readonly logger = new Logger('SolapiMessageProvider');
  private readonly baseUrl: string;

  constructor(private readonly config: SolapiConfig) {
    this.baseUrl = config.baseUrl ?? 'https://api.solapi.com';
  }

  get alimtalkEnabled() {
    return Boolean(this.config.pfId);
  }

  async send(messages: OutgoingMessage[]): Promise<SendResult[]> {
    if (messages.length === 0) return [];

    const payload = messages.map((message) => this.toSolapiMessage(message));
    const channels = payload.map((item) => item.channel);

    try {
      const response = await fetch(`${this.baseUrl}/messages/v4/send-many/detail`, {
        method: 'POST',
        headers: {
          Authorization: this.authHeader(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messages: payload.map((item) => item.body) }),
      });

      const json: any = await response.json().catch(() => ({}));

      if (!response.ok) {
        const error = `${json?.errorCode ?? response.status} ${json?.errorMessage ?? ''}`.trim();
        this.logger.error(`Solapi send failed: ${error}`);
        return messages.map((message, index) => ({
          to: message.to,
          ok: false,
          channel: channels[index],
          error,
        }));
      }

      const failed: Array<{ to: string; statusCode?: string; statusMessage?: string }> =
        json?.failedMessageList ?? [];
      const accepted: Array<{ to: string; messageId?: string }> = json?.messageList ?? [];

      // 응답은 수신번호 기준으로 매칭한다. 같은 번호가 여러 번이면 순서대로 소비.
      const takeFrom = <T extends { to: string }>(list: T[], to: string) => {
        const index = list.findIndex((item) => item.to === to);
        return index >= 0 ? list.splice(index, 1)[0] : undefined;
      };

      return messages.map((message, index) => {
        const failure = takeFrom(failed, message.to);
        if (failure) {
          return {
            to: message.to,
            ok: false,
            channel: channels[index],
            error: `${failure.statusCode ?? ''} ${failure.statusMessage ?? ''}`.trim(),
          };
        }
        const ok = takeFrom(accepted, message.to);
        return {
          to: message.to,
          ok: true,
          channel: channels[index],
          providerMessageId: ok?.messageId,
        };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Solapi request error: ${message}`);
      return messages.map((item, index) => ({
        to: item.to,
        ok: false,
        channel: channels[index],
        error: message,
      }));
    }
  }

  private toSolapiMessage(message: OutgoingMessage) {
    const base = { to: message.to, from: this.config.sender, text: message.text };

    if (message.alimtalk && this.config.pfId) {
      // 알림톡은 본문을 템플릿+변수로 만들기 때문에 text를 보내지 않는다.
      // 대체 발송(SMS/LMS)도 솔라피가 치환된 템플릿 내용으로 보낸다.
      return {
        channel: MessageChannel.ALIMTALK,
        body: {
          to: base.to,
          from: base.from,
          type: 'ATA',
          kakaoOptions: {
            pfId: this.config.pfId,
            templateId: message.alimtalk.templateId,
            variables: message.alimtalk.variables,
            disableSms: Boolean(message.noSmsFallback),
          },
        },
      };
    }

    if (smsByteLength(message.text) > SMS_MAX_BYTES) {
      return {
        channel: MessageChannel.LMS,
        body: { ...base, type: 'LMS', subject: message.subject ?? '에듀픽 안내' },
      };
    }

    return { channel: MessageChannel.SMS, body: { ...base, type: 'SMS' } };
  }

  private authHeader() {
    const date = new Date().toISOString();
    const salt = randomBytes(16).toString('hex');
    const signature = createHmac('sha256', this.config.apiSecret)
      .update(date + salt)
      .digest('hex');
    return `HMAC-SHA256 apiKey=${this.config.apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
  }
}
