import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';
import { PrismaService } from '../prisma/prisma.service';

export interface PushPayload {
  title: string;
  body: string;
  /** 알림을 누르면 열 주소(웹 경로) */
  url: string;
  /** 같은 tag면 앞 알림을 바꿔 쓴다 */
  tag?: string;
}

/**
 * 학부모 휴대폰 웹 푸시(무료). 차량 알림에 쓴다.
 * VAPID 키(VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT)가 없으면 꺼진 상태로 동작한다(보내지 않음).
 * 만료된 구독(404·410)은 지운다.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly enabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const publicKey = this.config.get<string>('VAPID_PUBLIC_KEY');
    const privateKey = this.config.get<string>('VAPID_PRIVATE_KEY');
    const subject = this.config.get<string>('VAPID_SUBJECT') ?? 'https://edupick.app';
    this.enabled = Boolean(publicKey && privateKey);
    if (this.enabled) webpush.setVapidDetails(subject, publicKey!, privateKey!);
    else this.logger.warn('VAPID 키가 없어 웹 푸시(차량 알림)를 보내지 않습니다.');
  }

  /** 브라우저 구독에 쓰는 공개 키(없으면 null → 화면에서 ‘알림 받기’ 숨김) */
  publicKey() {
    return this.enabled ? (this.config.get<string>('VAPID_PUBLIC_KEY') ?? null) : null;
  }

  /** 원생의 모든 구독 기기로 보낸다. 성공한 기기 수를 돌려준다 */
  async sendToStudent(studentId: string, payload: PushPayload) {
    if (!this.enabled) return 0;
    const subscriptions = await this.prisma.pushSubscription.findMany({ where: { studentId } });
    let sent = 0;
    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
            JSON.stringify(payload),
            { TTL: 60 * 60, urgency: 'high' },
          );
          sent += 1;
          await this.prisma.pushSubscription.update({ where: { id: subscription.id }, data: { lastSuccessAt: new Date() } });
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await this.prisma.pushSubscription.delete({ where: { id: subscription.id } }).catch(() => undefined);
          } else {
            this.logger.warn(`웹 푸시 실패(${status ?? (error as Error).message ?? '알 수 없음'})`);
          }
        }
      }),
    );
    return sent;
  }
}
