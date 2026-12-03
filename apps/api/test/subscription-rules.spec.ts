import { AcademyPlan, PlatformInvoiceStatus } from '@prisma/client';
import { PLAN_PRICES, priceFor, publicPricing } from '../src/subscription/pricing';
import { ALIMTALK_TEMPLATES, platformNoticeMessage } from '../src/messaging/message-templates';
import { addMonthsKst, dayText, downgradeDateFor, dueDateFor, isFinalNoticeDue, isTrialNoticeDue, kstDate, overdueStage, periodsToBill, trialEndFor } from '../src/subscription/subscription-rules';

const kst = (iso: string) => new Date(`${iso}+09:00`);
const day = (date: string) => kst(`${date}T00:00:00`);

describe('요금', () => {
  it('부가세 10%를 더한다', () => {
    expect(priceFor(AcademyPlan.BASIC)).toEqual({ supply: 29_000, vat: 2_900, total: 31_900 });
    expect(priceFor(AcademyPlan.PLUS)).toEqual({ supply: 59_000, vat: 5_900, total: 64_900 });
  });

  it('파일럿 가격이 있으면 그 값, 0이면 무료', () => {
    expect(priceFor(AcademyPlan.PLUS, 20_000).total).toBe(22_000);
    expect(priceFor(AcademyPlan.PLUS, 0).total).toBe(0);
    expect(priceFor(AcademyPlan.PLUS, null).supply).toBe(PLAN_PRICES.PLUS);
  });

  it('공개 요금표는 부가세 별도·30일 체험', () => {
    const pricing = publicPricing();
    expect(pricing.vatIncluded).toBe(false);
    expect(pricing.trialDays).toBe(30);
    expect(pricing.plans.BASIC.total).toBe(31_900);
  });
});

describe('날짜', () => {
  it('체험은 오늘(한국 날짜) 자정부터 30일', () => {
    // 한국 12/3 오전 1시 = UTC 12/2 16시
    expect(kstDate(trialEndFor(kst('2026-12-03T01:00:00')))).toBe('2027-01-02');
    expect(trialEndFor(kst('2026-12-03T23:59:00')).getTime()).toBe(day('2027-01-02').getTime());
  });

  it('달을 더할 때 없는 날은 말일로', () => {
    expect(kstDate(addMonthsKst(day('2027-01-31'), 1))).toBe('2027-02-28');
    expect(kstDate(addMonthsKst(day('2027-01-31'), 2))).toBe('2027-03-31');
    expect(kstDate(addMonthsKst(day('2027-12-15'), 1))).toBe('2028-01-15');
  });
});

describe('periodsToBill', () => {
  const anchor = day('2027-01-31');

  it('체험 중이면 없음', () => {
    expect(periodsToBill(anchor, null, kst('2027-01-30T23:00:00'))).toEqual([]);
  });

  it('체험이 끝난 날 첫 기간', () => {
    const periods = periodsToBill(anchor, null, kst('2027-01-31T09:00:00'));
    expect(periods.map((p) => [kstDate(p.start), kstDate(p.end)])).toEqual([['2027-01-31', '2027-02-28']]);
  });

  it('이미 청구한 기간은 건너뛰고, 말일 보정이 쌓이지 않는다', () => {
    const lastEnd = day('2027-02-28');
    expect(periodsToBill(anchor, lastEnd, kst('2027-02-27T09:00:00'))).toEqual([]);
    const periods = periodsToBill(anchor, lastEnd, kst('2027-02-28T09:00:00'));
    expect(periods.map((p) => [kstDate(p.start), kstDate(p.end)])).toEqual([['2027-02-28', '2027-03-31']]);
  });

  it('서버가 멈췄던 달도 채운다(최대 개수까지)', () => {
    const periods = periodsToBill(day('2027-01-10'), day('2027-02-10'), kst('2027-04-11T09:00:00'));
    expect(periods.map((p) => kstDate(p.start))).toEqual(['2027-02-10', '2027-03-10', '2027-04-10']);
    expect(periodsToBill(day('2027-01-10'), null, kst('2029-01-11T09:00:00'), 3)).toHaveLength(3);
  });
});

describe('미납 단계', () => {
  const invoice = { status: PlatformInvoiceStatus.UNPAID, dueDate: dueDateFor(day('2027-01-31')) };

  it('납부일은 청구일 + 7일, 요금제 내림은 납부일 + 8일', () => {
    expect(kstDate(invoice.dueDate)).toBe('2027-02-07');
    expect(kstDate(downgradeDateFor(invoice.dueDate))).toBe('2027-02-15');
  });

  it('납부일 그날까지는 괜찮고, 다음 날부터 미납, 유예 뒤 내림', () => {
    expect(overdueStage(invoice, kst('2027-02-07T23:00:00'))).toBe('NONE');
    expect(overdueStage(invoice, kst('2027-02-08T09:00:00'))).toBe('OVERDUE');
    expect(overdueStage(invoice, kst('2027-02-14T23:59:00'))).toBe('OVERDUE');
    expect(overdueStage(invoice, kst('2027-02-15T09:00:00'))).toBe('DOWNGRADE');
  });

  it('입금 알림·입금·면제는 미납이 아니다', () => {
    const late = kst('2027-03-01T09:00:00');
    for (const status of [PlatformInvoiceStatus.REPORTED, PlatformInvoiceStatus.PAID, PlatformInvoiceStatus.VOID]) {
      expect(overdueStage({ ...invoice, status }, late)).toBe('NONE');
    }
  });
});

describe('원장 안내 시점', () => {
  it('체험 끝 3일 전부터 끝나기 전까지', () => {
    const end = day('2027-01-31');
    expect(isTrialNoticeDue(end, kst('2027-01-27T09:00:00'))).toBe(false);
    expect(isTrialNoticeDue(end, kst('2027-01-28T09:00:00'))).toBe(true);
    expect(isTrialNoticeDue(end, kst('2027-01-31T09:00:00'))).toBe(false);
  });

  it('유예 마지막 날(내리기 전날)부터 마지막 안내', () => {
    const due = day('2027-02-07');
    expect(isFinalNoticeDue(due, kst('2027-02-13T09:00:00'))).toBe(false);
    expect(isFinalNoticeDue(due, kst('2027-02-14T09:00:00'))).toBe(true);
    expect(dayText(downgradeDateFor(due))).toBe('2월 15일');
  });
});

describe('원장 이용료 안내 문구', () => {
  it('템플릿 변수만 채우고, 문자로 갈 때는 이용료 화면 링크를 붙인다', () => {
    const message = platformNoticeMessage('PLATFORM_INVOICE', { 학원명: '물빛 수영', 요금제: '에듀픽 셔틀', 기간: '1월 31일 ~ 2월 27일', 금액: '64,900원', 납부일: '2월 7일', 쓰지않음: 'x' }, 'https://edupick.example/studio/plan');
    expect(message.text).toContain('안녕하세요, 물빛 수영 원장님.');
    expect(message.text).toContain('- 금액: 64,900원(부가세 포함)');
    expect(message.text).not.toMatch(/#\{/);
    expect(Object.keys(message.variables)).not.toContain('#{쓰지않음}');
    expect(message.smsText).toContain('이용료 보기: https://edupick.example/studio/plan');
  });

  it('모든 이용료 템플릿은 [에듀픽]으로 시작하고 이용료 화면 버튼이 있다', () => {
    for (const code of ['PLATFORM_TRIAL_END', 'PLATFORM_INVOICE', 'PLATFORM_OVERDUE', 'PLATFORM_SUSPEND_SOON', 'PLATFORM_SUSPENDED'] as const) {
      expect(ALIMTALK_TEMPLATES[code].body.startsWith('[에듀픽]')).toBe(true);
      expect(ALIMTALK_TEMPLATES[code].button?.urlPath).toBe('/studio/plan');
    }
  });
});
