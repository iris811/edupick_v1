import { classChangeParts } from '../src/studio/class-change';
import { createHmac } from 'crypto';
import {
  absenceMessage,
  ALIMTALK_TEMPLATES,
  classChangeMessage,
  enrollConfirmMessage,
  extraChargeMessage,
  invoiceMessage,
  noticeMessage,
  seatOfferMessage,
} from '../src/messaging/message-templates';
import { normalizePhone, smsByteLength } from '../src/messaging/messaging.types';
import { SolapiMessageProvider } from '../src/messaging/providers/solapi.provider';

describe('normalizePhone', () => {
  it.each([
    ['010-1234-5678', '01012345678'],
    ['010 1234 5678', '01012345678'],
    ['+82 10-1234-5678', '01012345678'],
    ['011-123-4567', '0111234567'],
  ])('%s → %s', (input, expected) => expect(normalizePhone(input)).toBe(expected));

  it.each(['02-123-4567', '1234', '', null, '010-12-34'])('rejects %s', (input) => {
    expect(normalizePhone(input as string)).toBeNull();
  });
});

describe('message templates', () => {
  const base = {
    academyName: '스완 발레',
    studentName: '김하린',
    billingMonth: '2026-12',
    amount: 180000,
    dueDate: new Date('2026-12-05T00:00:00+09:00'),
    payUrl: 'https://edupick.kr/pay/abc123',
  };

  it('invoice text includes month, amount, due date, link', () => {
    const msg = invoiceMessage(base, false);
    expect(msg.smsText).toContain('2026년 12월');
    expect(msg.smsText).toContain('180,000원');
    expect(msg.smsText).toContain('12월 5일');
    expect(msg.smsText).toContain(base.payUrl);
    expect(msg.variables['#{토큰}']).toBe('abc123');
  });

  it('reminder variables exclude due date (template has none)', () => {
    const msg = invoiceMessage(base, true);
    expect(msg.variables['#{납부기한}']).toBeUndefined();
    expect(msg.smsText).toContain(base.payUrl);
  });

  it('notice keeps title and content', () => {
    const msg = noticeMessage({ academyName: '스완 발레', title: '발표회', content: '12/20 14시' });
    expect(msg.code).toBe('NOTICE');
    expect(msg.smsText).toContain('[스완 발레] 학원 안내');
    expect(msg.smsText).toContain('발표회\n\n12/20 14시');
  });

  it('extra charge uses the invoice template with the item title', () => {
    const msg = extraChargeMessage(
      { academyName: '해오름 FC', studentName: '김가온', title: '12월 대회 참가비', amount: 30000, dueDate: null, payUrl: 'https://e.kr/pay/t1' },
      false,
    );
    expect(msg.code).toBe('INVOICE');
    expect(msg.variables['#{항목}']).toBe('12월 대회 참가비');
    expect(msg.smsText).toContain('결제 안내 보기: https://e.kr/pay/t1');
  });

  it('every template is fully filled and its variables match the template', () => {
    const messages = [
      invoiceMessage(base, false),
      invoiceMessage(base, true),
      noticeMessage({ academyName: 'A', title: 't', content: 'c' }),
      ...(['CANCEL', 'VENUE', 'TIME'] as const).map((type) =>
        classChangeMessage({
          academyName: 'A',
          ...classChangeParts({ className: 'U9', date: '2026-12-01', startTime: '16:00', type, reason: '강사 사정', venue: '체육관', newStartTime: '17:00' }, '2026-12-01'),
        }),
      ),
      absenceMessage({ academyName: 'A', studentName: '김하린', date: '2026-12-01' }),
      seatOfferMessage({ academyName: 'A', childName: '김하린', slot: '초급(화 14:00)', deadline: '오늘 오후 6시', url: 'https://e.kr/w/tok' }),
      seatOfferMessage({ academyName: 'A', childName: '김하린', slot: '초급(화 14:00)', deadline: '오늘 오후 6시', url: 'https://e.kr/w/tok', sequential: true }),
      enrollConfirmMessage({ academyName: 'A', childName: '김하린', slot: '초급(화 14:00)', startDate: '2026-12-03' }),
    ];
    for (const msg of messages) {
      expect(msg.text).not.toMatch(/#\{/);
      const template = ALIMTALK_TEMPLATES[msg.code];
      const used = new Set([...(template.body + (template.button?.urlPath ?? '')).matchAll(/#\{[^}]+\}/g)].map((m) => m[0]));
      expect(new Set(Object.keys(msg.variables))).toEqual(used);
    }
  });
});

describe('SolapiMessageProvider', () => {
  const originalFetch = global.fetch;
  let lastRequest: { url: string; init: RequestInit } | null = null;

  function mockFetch(status: number, body: unknown) {
    global.fetch = jest.fn(async (url: any, init: any) => {
      lastRequest = { url: String(url), init };
      return { ok: status < 400, status, json: async () => body } as Response;
    }) as any;
  }

  afterEach(() => {
    global.fetch = originalFetch;
    lastRequest = null;
  });

  const sentBody = () => JSON.parse(String(lastRequest!.init.body)).messages;

  it('signs requests with HMAC-SHA256(date+salt)', async () => {
    mockFetch(200, { messageList: [{ to: '01011112222', messageId: 'M1' }], failedMessageList: [] });
    const provider = new SolapiMessageProvider({ apiKey: 'KEY', apiSecret: 'SECRET', sender: '0212345678' });
    await provider.send([{ to: '01011112222', text: 'hi' }]);

    const header = (lastRequest!.init.headers as Record<string, string>).Authorization;
    const match = header.match(/^HMAC-SHA256 apiKey=KEY, date=(.+), salt=([0-9a-f]+), signature=([0-9a-f]+)$/);
    expect(match).not.toBeNull();
    const [, date, salt, signature] = match!;
    expect(createHmac('sha256', 'SECRET').update(date + salt).digest('hex')).toBe(signature);
    expect(lastRequest!.url).toBe('https://api.solapi.com/messages/v4/send-many/detail');
  });

  it('chooses SMS / LMS by byte length when alimtalk is off', async () => {
    mockFetch(200, { messageList: [], failedMessageList: [] });
    const provider = new SolapiMessageProvider({ apiKey: 'K', apiSecret: 'S', sender: '0212345678' });
    const longText = '가'.repeat(46); // 92 bytes
    expect(smsByteLength(longText)).toBe(92);

    const results = await provider.send([
      { to: '01011112222', text: '짧은 문자' },
      { to: '01033334444', text: longText, subject: '제목', alimtalk: { templateId: 'T', variables: {} } },
    ]);

    const [sms, lms] = sentBody();
    expect(sms).toMatchObject({ type: 'SMS', from: '0212345678', to: '01011112222' });
    expect(lms).toMatchObject({ type: 'LMS', subject: '제목' });
    expect(lms.kakaoOptions).toBeUndefined();
    expect(results.map((r) => r.channel)).toEqual(['SMS', 'LMS']);
  });

  it('sends ATA with kakaoOptions and SMS fallback when pfId + template exist', async () => {
    mockFetch(200, { messageList: [{ to: '01011112222', messageId: 'M1' }], failedMessageList: [] });
    const provider = new SolapiMessageProvider({ apiKey: 'K', apiSecret: 'S', sender: '0212345678', pfId: 'PF' });
    const results = await provider.send([
      { to: '01011112222', text: 'fallback', alimtalk: { templateId: 'TPL', variables: { '#{원생명}': '김하린' } } },
    ]);

    const [ata] = sentBody();
    expect(ata).toMatchObject({
      type: 'ATA',
      kakaoOptions: { pfId: 'PF', templateId: 'TPL', variables: { '#{원생명}': '김하린' }, disableSms: false },
    });
    expect(ata.text).toBeUndefined();
    expect(results[0]).toMatchObject({ ok: true, channel: 'ALIMTALK', providerMessageId: 'M1' });
  });

  it('maps per-recipient failures, including duplicate numbers', async () => {
    mockFetch(200, {
      messageList: [{ to: '01011112222', messageId: 'A' }],
      failedMessageList: [{ to: '01011112222', statusCode: '1062', statusMessage: '발신번호 미등록' }],
    });
    const provider = new SolapiMessageProvider({ apiKey: 'K', apiSecret: 'S', sender: '0212345678' });
    const results = await provider.send([
      { to: '01011112222', text: 'a' },
      { to: '01011112222', text: 'b' },
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)?.error).toContain('1062');
  });

  it('marks everything failed on HTTP error', async () => {
    mockFetch(401, { errorCode: 'InvalidAPIKey', errorMessage: 'Invalid API Key' });
    const provider = new SolapiMessageProvider({ apiKey: 'K', apiSecret: 'S', sender: '0212345678' });
    const results = await provider.send([{ to: '01011112222', text: 'a' }]);
    expect(results[0]).toMatchObject({ ok: false, error: 'InvalidAPIKey Invalid API Key' });
  });
});
