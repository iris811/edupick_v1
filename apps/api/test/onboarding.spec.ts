import { ConfigService } from '@nestjs/config';
import { MessageKind } from '@prisma/client';
import { isValidBizNo, normalizeBizNo } from '../src/academy/biz-no';
import { DAILY_LIMIT_ERROR, MessagingService, NEW_ACADEMY_DAILY_LIMIT } from '../src/messaging/messaging.service';
import { friendlySendError } from '../src/messaging/messaging.types';

describe('사업자등록번호', () => {
  it('숫자 10자리만 받고 검증번호를 확인한다', () => {
    expect(normalizeBizNo('220-81-62517')).toBe('2208162517');
    expect(normalizeBizNo('12345')).toBeNull();
    expect(isValidBizNo('2208162517')).toBe(true);
    expect(isValidBizNo('2208162518')).toBe(false);
    expect(isValidBizNo('abc')).toBe(false);
  });
});

describe('새 학원 하루 발송 상한', () => {
  const make = (academy: { isDemo: boolean; verifiedAt: Date | null }, sentToday: number) => {
    const created: unknown[] = [];
    const prisma = {
      academy: { findUnique: async () => academy },
      messageLog: {
        count: async () => sentToday,
        createMany: async ({ data }: { data: unknown[] }) => {
          created.push(...data);
          return { count: data.length };
        },
      },
    };
    const provider = { name: 'mock', alimtalkEnabled: false, send: async (messages: Array<{ to: string }>) => messages.map((m) => ({ to: m.to, ok: true, channel: 'MOCK' })) };
    const service = new MessagingService(provider as never, prisma as never, { get: () => undefined } as unknown as ConfigService);
    return { service, created };
  };
  const items = (n: number) => Array.from({ length: n }, (_, i) => ({ kind: MessageKind.ANNOUNCEMENT, message: { to: `0100000${String(i).padStart(4, '0')}`, text: '안내' } }));

  it('확인 전 학원은 남은 건수까지만 보내고, 나머지는 ‘한도’ 실패로 남긴다(순서 유지)', async () => {
    const { service } = make({ isDemo: false, verifiedAt: null }, NEW_ACADEMY_DAILY_LIMIT - 2);
    const list = items(5);
    const outcomes = await service.dispatch('a1', list);
    expect(outcomes.map((o) => o.ok)).toEqual([true, true, false, false, false]);
    expect(outcomes.map((o) => o.item)).toEqual(list);
    expect(outcomes[2].error).toBe(DAILY_LIMIT_ERROR);
    expect(friendlySendError(outcomes[2].error)).toMatch(/하루 50건/);
  });

  it('확인된 학원·체험 학원은 상한이 없다', async () => {
    for (const academy of [{ isDemo: false, verifiedAt: new Date() }, { isDemo: true, verifiedAt: null }]) {
      const { service } = make(academy, 999);
      const outcomes = await service.dispatch('a1', items(3));
      expect(outcomes.every((o) => o.ok)).toBe(true);
    }
  });
});
