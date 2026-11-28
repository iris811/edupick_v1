import { Logger } from '@nestjs/common';
import { MessageChannel } from '@prisma/client';
import { MessageProvider, OutgoingMessage, SendResult } from '../messaging.types';

/**
 * 실제 발송 없이 로그만 남기는 provider. MESSAGING_PROVIDER 미설정 시 기본값.
 * 발송 기록(MessageLog)은 동일하게 쌓이므로 화면 흐름은 그대로 검증할 수 있다.
 * 9999로 끝나는 번호는 일부러 실패시켜 ‘발송 실패 → 다시 보내기’ 흐름을 확인할 수 있게 한다.
 */
export class MockMessageProvider implements MessageProvider {
  readonly name = 'mock' as const;
  readonly alimtalkEnabled = false;
  private readonly logger = new Logger('MockMessageProvider');

  async send(messages: OutgoingMessage[]): Promise<SendResult[]> {
    return messages.map((message, index) => {
      if (message.to.endsWith('9999')) {
        this.logger.log(`[mock] to=${message.to} 실패(테스트용 없는 번호)`);
        return { to: message.to, ok: false, channel: MessageChannel.MOCK, error: '[mock] invalid number(없는 번호)' };
      }
      this.logger.log(`[mock] to=${message.to}\n${message.text}`);
      return {
        to: message.to,
        ok: true,
        channel: MessageChannel.MOCK,
        providerMessageId: `mock_${Date.now()}_${index}`,
      };
    });
  }
}
