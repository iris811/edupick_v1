import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MessageKind, MessageStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MESSAGE_PROVIDER, MessageProvider, OutgoingMessage } from './messaging.types';
import { MockMessageProvider } from './providers/mock.provider';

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

@Injectable()
export class MessagingService {
  private readonly demoProvider = new MockMessageProvider();

  constructor(
    @Inject(MESSAGE_PROVIDER) private readonly provider: MessageProvider,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  status() {
    const templates = {
      invoice: Boolean(this.templateId('INVOICE')),
      reminder: Boolean(this.templateId('REMINDER')),
      notice: Boolean(this.templateId('NOTICE')),
    };
    return {
      provider: this.provider.name,
      testMode: this.provider.name === 'mock',
      alimtalkEnabled: this.provider.alimtalkEnabled,
      templates,
    };
  }

  templateId(kind: 'INVOICE' | 'REMINDER' | 'NOTICE'): string | undefined {
    if (!this.provider.alimtalkEnabled) return undefined;
    return this.config.get<string>(`ALIMTALK_TEMPLATE_${kind}`) || undefined;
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
    const academy = await this.prisma.academy.findUnique({ where: { id: academyId }, select: { isDemo: true } });
    const provider = academy?.isDemo ? this.demoProvider : this.provider;

    for (let start = 0; start < items.length; start += BATCH_SIZE) {
      const chunk = items.slice(start, start + BATCH_SIZE);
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

    return outcomes;
  }
}
