import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MESSAGE_PROVIDER, MessageProvider } from './messaging.types';
import { MessagingService } from './messaging.service';
import { MockMessageProvider } from './providers/mock.provider';
import { SolapiMessageProvider } from './providers/solapi.provider';

@Global()
@Module({
  providers: [
    {
      provide: MESSAGE_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): MessageProvider => {
        const logger = new Logger('MessagingModule');
        const mode = (config.get<string>('MESSAGING_PROVIDER') ?? 'mock').toLowerCase();

        if (mode === 'solapi') {
          const apiKey = config.get<string>('SOLAPI_API_KEY');
          const apiSecret = config.get<string>('SOLAPI_API_SECRET');
          const sender = config.get<string>('SOLAPI_SENDER');
          if (!apiKey || !apiSecret || !sender) {
            throw new Error(
              'MESSAGING_PROVIDER=solapi 이지만 SOLAPI_API_KEY / SOLAPI_API_SECRET / SOLAPI_SENDER 가 비어 있습니다.',
            );
          }
          const pfId = config.get<string>('SOLAPI_PFID') || undefined;
          logger.log(`Solapi provider enabled (alimtalk: ${pfId ? 'on' : 'off, SMS/LMS only'})`);
          return new SolapiMessageProvider({ apiKey, apiSecret, sender: sender.replace(/\D/g, ''), pfId });
        }

        logger.warn('MESSAGING_PROVIDER=mock — 실제 문자/알림톡은 발송되지 않습니다.');
        return new MockMessageProvider();
      },
    },
    MessagingService,
  ],
  exports: [MessagingService, MESSAGE_PROVIDER],
})
export class MessagingModule {}
