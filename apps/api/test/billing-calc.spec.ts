import { DiscountType, PayDayMode } from '@prisma/client';
import { dateInMonth, daysInMonth, draftInvoices, dueDateOf, nextMonthStartKst, payDayOf, prorate, siblingDiscountAmount } from '../src/studio/billing-calc';
import { depositorMatches } from '../src/studio/depositor-match';

const kst = (iso: string) => new Date(`${iso}T00:00:00+09:00`);
const student = (id: string, patch: Partial<Parameters<typeof draftInvoices>[0][number]> = {}) => ({
  id,
  name: id,
  parentPhone: '010-1111-0000',
  createdAt: kst('2026-11-01'),
  startDate: null,
  fee: 200000,
  ...patch,
});

describe('일할 계산', () => {
  it('그 달 날 수', () => {
    expect(daysInMonth('2026-12')).toBe(31);
    expect(daysInMonth('2027-02')).toBe(28);
  });

  it('시작일이 없거나 이전 달이거나 1일이면 정가', () => {
    expect(prorate(200000, null, '2026-12')).toEqual({ amount: 200000, note: null });
    expect(prorate(200000, kst('2026-11-20'), '2026-12')).toEqual({ amount: 200000, note: null });
    expect(prorate(200000, kst('2026-12-01'), '2026-12')).toEqual({ amount: 200000, note: null });
  });

  it('그 달 중간이면 남은 날만큼, 100원 단위', () => {
    // 12월 15일 시작 → 17/31일 → 200,000 × 17 / 31 = 109,677 → 109,700
    expect(prorate(200000, kst('2026-12-15'), '2026-12')).toEqual({ amount: 109700, note: '12월 15일 시작 · 17/31일' });
  });

  it('그 달 뒤에 시작하면 청구하지 않는다', () => {
    expect(prorate(200000, kst('2027-01-05'), '2026-12')).toBeNull();
  });
});

describe('형제 할인', () => {
  it('금액·비율 할인, 0원 아래로 내려가지 않음', () => {
    expect(siblingDiscountAmount(200000, { type: DiscountType.AMOUNT, value: 20000 })).toBe(20000);
    expect(siblingDiscountAmount(185000, { type: DiscountType.PERCENT, value: 10 })).toBe(18500);
    expect(siblingDiscountAmount(10000, { type: DiscountType.AMOUNT, value: 20000 })).toBe(10000);
    expect(siblingDiscountAmount(200000, { type: null, value: 0 })).toBe(0);
  });

  it('같은 학부모 번호 중 먼저 등록한 원생은 정가, 나머지는 할인', () => {
    const { drafts } = draftInvoices(
      [
        student('동생', { createdAt: kst('2026-11-05'), parentPhone: '01011110000' }),
        student('첫째', { createdAt: kst('2026-11-01') }),
        student('다른집', { parentPhone: '010-2222-0000' }),
      ],
      '2026-12',
      { type: DiscountType.AMOUNT, value: 20000 },
    );
    const byName = Object.fromEntries(drafts.map((d) => [d.name, d]));
    expect(byName['첫째'].amount).toBe(200000);
    expect(byName['동생'].amount).toBe(180000);
    expect(byName['동생'].discountAmount).toBe(20000);
    expect(byName['동생'].notes).toContain('형제 할인 -20,000원');
    expect(byName['다른집'].amount).toBe(200000);
  });
});

describe('형제 할인 - 첫째가 이미 청구된 경우', () => {
  it('이번 달 나중에 추가한 동생도 할인받는다', () => {
    const first = student('첫째', { createdAt: kst('2026-10-01') });
    const { drafts } = draftInvoices(
      [student('동생', { createdAt: kst('2026-12-10') })],
      '2026-12',
      { type: DiscountType.PERCENT, value: 10 },
      new Map(),
      [first, student('동생', { createdAt: kst('2026-12-10') })],
    );
    expect(drafts[0]).toMatchObject({ name: '동생', amount: 180000, discountAmount: 20000 });
  });
});

describe('청구서 초안', () => {
  it('수강료 없음·아직 시작 전은 빼고, 직접 입력한 금액을 우선한다', () => {
    const { drafts, skippedNoFee, notStarted } = draftInvoices(
      [
        student('수강료없음', { fee: null }),
        student('다음달시작', { startDate: kst('2027-01-03') }),
        student('중간등록', { startDate: kst('2026-12-15'), parentPhone: '010-3333-0000' }),
        student('조정', { parentPhone: '010-4444-0000' }),
      ],
      '2026-12',
      { type: null, value: 0 },
      new Map([['조정', 150000]]),
    );
    expect(skippedNoFee).toEqual(['수강료없음']);
    expect(notStarted).toEqual(['다음달시작']);
    const byName = Object.fromEntries(drafts.map((d) => [d.name, d]));
    expect(byName['중간등록'].amount).toBe(109700);
    expect(byName['조정']).toMatchObject({ amount: 150000, baseAmount: 200000, overridden: true });
    expect(byName['조정'].notes).toContain('이번 달 금액 조정');
  });
});

describe('입금자명 확인', () => {
  it('원생·학부모 이름과 맞으면 true', () => {
    expect(depositorMatches('김지은', ['김하린', '김지은'])).toBe(true);
    expect(depositorMatches('하린맘', ['김하린', null])).toBe(true);
    expect(depositorMatches('김하린 학부모', ['김하린', null])).toBe(true);
    expect(depositorMatches('하린', ['김하린', null])).toBe(true);
    expect(depositorMatches('', ['김하린'])).toBe(true);
  });

  it('전혀 다른 이름이면 false', () => {
    expect(depositorMatches('박민수', ['김하린', '김지은'])).toBe(false);
    expect(depositorMatches('(주)테스트', ['김하린', null])).toBe(false);
  });
});

describe('nextMonthStartKst', () => {
  it('다음 달 1일 0시(한국 시간), 연말 넘김', () => {
    expect(nextMonthStartKst('2026-11').toISOString()).toBe('2026-11-30T15:00:00.000Z');
    expect(nextMonthStartKst('2026-12').toISOString()).toBe('2026-12-31T15:00:00.000Z');
    // 12월 1일 시작 원생은 11월 기준 ‘다음 달부터’다
    expect(new Date('2026-12-01T00:00:00+09:00') >= nextMonthStartKst('2026-11')).toBe(true);
  });
});

describe('납부일', () => {
  const fixed = { payDayMode: PayDayMode.FIXED, payDay: 10 };
  const startDay = { payDayMode: PayDayMode.START_DAY, payDay: 10 };

  it('그 달에 없는 날은 말일', () => {
    expect(dateInMonth('2027-02', 31)).toBe('2027-02-28');
    expect(dateInMonth('2026-12', 31)).toBe('2026-12-31');
  });

  it('원생 지정 → 시작일 방식이면 시작일의 날짜 → 학원 납부일', () => {
    expect(payDayOf({ payDay: 5, startDate: kst('2026-11-28') }, startDay)).toBe(5);
    expect(payDayOf({ payDay: null, startDate: kst('2026-11-28') }, startDay)).toBe(28);
    expect(payDayOf({ payDay: null, startDate: null }, startDay)).toBe(10);
    expect(payDayOf({ payDay: null, startDate: kst('2026-11-28') }, fixed)).toBe(10);
  });

  it('그 달에 시작하면 시작일보다 앞서지 않는다(고정일 학원의 첫 달)', () => {
    expect(dueDateOf({ payDay: null, startDate: kst('2026-12-15') }, '2026-12', fixed)).toBe('2026-12-15');
    expect(dueDateOf({ payDay: null, startDate: kst('2026-12-15') }, '2027-01', fixed)).toBe('2027-01-10');
    expect(dueDateOf({ payDay: null, startDate: kst('2026-12-03') }, '2026-12', fixed)).toBe('2026-12-10');
  });

  it('시작일 방식: 매달 시작일의 날짜, 31일 시작은 짧은 달에 말일', () => {
    expect(dueDateOf({ payDay: null, startDate: kst('2026-11-28') }, '2026-12', startDay)).toBe('2026-12-28');
    expect(dueDateOf({ payDay: null, startDate: kst('2026-12-31') }, '2027-02', startDay)).toBe('2027-02-28');
  });

  it('시작일 방식은 첫 달도 정가, 고정일 방식은 일할 계산', () => {
    const one = [student('a', { startDate: kst('2026-12-15') })];
    const fixedDraft = draftInvoices(one, '2026-12', { type: null, value: 0 }, new Map(), undefined, fixed).drafts[0];
    expect(fixedDraft.amount).toBe(109700);
    expect(fixedDraft.dueDate).toBe('2026-12-15');
    const startDraft = draftInvoices(one, '2026-12', { type: null, value: 0 }, new Map(), undefined, startDay).drafts[0];
    expect(startDraft.amount).toBe(200000);
    expect(startDraft.notes).toEqual(['12월 15일 시작']);
    expect(startDraft.dueDate).toBe('2026-12-15');
  });
});
