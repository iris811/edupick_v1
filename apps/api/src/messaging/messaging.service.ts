import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MessageChannel, MessageKind, MessageStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MESSAGE_PROVIDER, MessageProvider, OutgoingMessage } from './messaging.types';
import { MockMessageProvider } from './providers/mock.provider';
import { TEMPLATE_CODES, TemplateCode, TemplateMessage } from './message-templates';

export interface DispatchItem {
  message: OutgoingMessage;
  kind: MessageKind;
  studentId?: string;
  invoiceId?: string;
  broadcastId?: string;
}

export interface DispatchOutcome {
  item: DispatchItem;
  ok: boolean;
  error?: string;
}

const BATCH_SIZE = 500;
/** 운영팀이 확인하기 전의 새 학원이 하루(한국 시간)에 보낼 수 있는 학부모 메시지 수 */
export const NEW_ACADEMY_DAILY_LIMIT = Number(process.env.NEW_ACADEMY_DAILY_LIMIT) || 50;
export const DAILY_LIMIT_ERROR = `DAILY_LIMIT 새 학원 하루 발송 한도(${NEW_ACADEMY_DAILY_LIMIT}건)`;

function kstDayStart(now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3600_000);
  return new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) - 9 * 3600_000);
}

@Injectable()
export class MessagingService {
  private readonly demoProvider = new MockMessageProvider();

  constructor(
    @Inject(MESSAGE_PROVIDER) private readonly provider: MessageProvider,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  status() {
    // 알림톡 템플릿별로 승인 ID가 들어 있는지(없으면 그 메시지는 문자로 나간다)
    const templates = Object.fromEntries(TEMPLATE_CODES.map((code) => [code, Boolean(this.templateId(code))]));
    return {
      provider: this.provider.name,
      testMode: this.provider.name === 'mock',
      alimtalkEnabled: this.provider.alimtalkEnabled,
      templates,
    };
  }

  templateId(code: TemplateCode): string | undefined {
    if (!this.provider.alimtalkEnabled) return undefined;
    return this.config.get<string>(`ALIMTALK_TEMPLATE_${code}`) || undefined;
  }

  /**
   * 템플릿 메시지를 보낼 모양으로: 승인된 알림톡 템플릿이 있으면 알림톡, 없거나 실패하면 같은 내용의 문자.
   * 학부모에게 가는 모든 메시지는 이 함수를 거친다.
   */
  compose(message: TemplateMessage): Omit<OutgoingMessage, 'to'> {
    const templateId = this.templateId(message.code);
    return {
      text: message.smsText,
      subject: message.subject,
      alimtalk: templateId ? { templateId, variables: message.variables } : undefined,
    };
  }

  /**
   * 알림톡으로만 보낸다(문자 대체 없음). 승인된 템플릿이 없으면 null(보내지 않음).
   * 테스트 발송기(mock)에서는 발송 기록만 남도록 그대로 보낸다.
   */
  composeAlimtalkOnly(message: TemplateMessage): Omit<OutgoingMessage, 'to'> | null {
    const templateId = this.templateId(message.code);
    if (!templateId && this.provider.name !== 'mock') return null;
    return {
      text: message.smsText,
      subject: message.subject,
      alimtalk: templateId ? { templateId, variables: message.variables } : undefined,
      noSmsFallback: true,
    };
  }

  payUrl(token: string) {
    const base = (this.config.get<string>('WEB_BASE_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
    return `${base}/pay/${token}`;
  }

  /** 빈자리 안내 응답 링크 */
  waitlistUrl(token: string) {
    const base = (this.config.get<string>('WEB_BASE_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
    return `${base}/w/${token}`;
  }

  /** 메시지를 발송하고 결과를 MessageLog에 남긴다. */
  async dispatch(academyId: string, items: DispatchItem[]): Promise<DispatchOutcome[]> {
    const outcomes: DispatchOutcome[] = [];
    // 체험(데모) 학원은 실제 발송 대신 테스트 발송기로 보낸다(가짜 번호로 문자가 나가지 않게)
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { isDemo: true, verifiedAt: true } });
    const provider = academy?.isDemo ? this.demoProvider : this.provider;

    // 운영팀 확인 전의 새 학원은 하루 NEW_ACADEMY_DAILY_LIMIT건까지. 넘친 것은 보내지 않고 ‘실패(한도)’로 남겨 다시 보낼 수 있게 한다
    let sendable = items;
    // 넘친 것(목록 뒤쪽)은 보낸 것 뒤에 붙여, 결과 순서가 items 순서와 같게 한다(호출하는 쪽이 순서로 맞춘다)
    let blockedOutcomes: DispatchOutcome[] = [];
    if (academy && !academy.isDemo && !academy.verifiedAt) {
      // 에듀픽이 원장에게 보내는 이용료 안내는 한도와 상관없이 보내고, 세지도 않는다
      const used = await this.prisma.messageLog.count({ where: { academyId, status: MessageStatus.SENT, kind: { not: MessageKind.PLATFORM }, createdAt: { gte: kstDayStart() } } });
      const room = Math.max(0, NEW_ACADEMY_DAILY_LIMIT - used);
      if (items.some((item) => item.kind !== MessageKind.PLATFORM) && items.length > room) {
        sendable = items.slice(0, room);
        const blocked = items.slice(room);
        await this.prisma.messageLog.createMany({
          data: blocked.map((item) => ({
            academyId,
            kind: item.kind,
            channel: item.message.alimtalk ? MessageChannel.ALIMTALK : MessageChannel.SMS,
            status: MessageStatus.FAILED,
            recipientPhone: item.message.to,
            studentId: item.studentId,
            invoiceId: item.invoiceId,
            broadcastId: item.broadcastId,
            text: item.message.text,
            error: DAILY_LIMIT_ERROR,
          })),
        });
        blockedOutcomes = blocked.map((item) => ({ item, ok: false, error: DAILY_LIMIT_ERROR }));
      }
    }

    for (let start = 0; start < sendable.length; start += BATCH_SIZE) {
      const chunk = sendable.slice(start, start + BATCH_SIZE);
      const results = await provider.send(chunk.map((item) => item.message));

      await this.prisma.messageLog.createMany({
        data: chunk.map((item, index) => ({
          academyId,
          kind: item.kind,
          channel: results[index].channel,
          status: results[index].ok ? MessageStatus.SENT : MessageStatus.FAILED,
          recipientPhone: item.message.to,
          studentId: item.studentId,
          invoiceId: item.invoiceId,
          broadcastId: item.broadcastId,
          text: item.message.text,
          providerMessageId: results[index].providerMessageId,
          error: results[index].error?.slice(0, 500),
        })),
      });

      chunk.forEach((item, index) =>
        outcomes.push({ item, ok: results[index].ok, error: results[index].error }),
      );
    }

    return [...outcomes, ...blockedOutcomes];
  }
}
