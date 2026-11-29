import { DiscountType, PayDayMode } from '@prisma/client';
import { normalizePhone } from '../messaging/messaging.types';

/** 금액은 100원 단위로 반올림한다 */
const round100 = (value: number) => Math.round(value / 100) * 100;

/** 한국 시간 기준 날짜(년, 월, 일) */
function kstParts(date: Date) {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return { year: kst.getUTCFullYear(), month: kst.getUTCMonth() + 1, day: kst.getUTCDate() };
}

export function daysInMonth(month: string) {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m, 0)).getUTCDate();
}

/**
 * 중간 등록 일할 계산(달력 날짜 기준).
 * - 시작일이 없거나 그 달 1일 이전이면 정가
 * - 그 달 중간이면 (남은 날 / 그 달 날 수)만큼, 100원 단위 반올림
 * - 그 달 뒤에 시작하면 null(이 달은 청구하지 않음)
 */
export function prorate(
  amount: number,
  startDate: Date | null,
  month: string,
  /** false면 일할 계산 없이 정가(원생마다 시작일에 내는 학원) */
  partial = true,
): { amount: number; note: string | null } | null {
  if (!startDate) return { amount, note: null };
  const start = kstParts(startDate);
  const [year, m] = month.split('-').map(Number);
  const startKey = start.year * 100 + start.month;
  const monthKey = year * 100 + m;
  if (startKey < monthKey || (startKey === monthKey && start.day === 1)) return { amount, note: null };
  if (startKey > monthKey) return null;
  if (!partial) return { amount, note: `${m}월 ${start.day}일 시작` };

  const total = daysInMonth(month);
  const remaining = total - start.day + 1;
  return {
    amount: round100((amount * remaining) / total),
    note: `${m}월 ${start.day}일 시작 · ${remaining}/${total}일`,
  };
}

export interface SiblingDiscount {
  type: DiscountType | null;
  value: number;
}

/** 형제 할인 금액(할인 뒤 금액이 0보다 작아지지 않게) */
export function siblingDiscountAmount(amount: number, discount: SiblingDiscount) {
  if (!discount.type || discount.value <= 0) return 0;
  const raw = discount.type === DiscountType.PERCENT ? round100((amount * Math.min(discount.value, 100)) / 100) : discount.value;
  return Math.min(raw, amount);
}

export interface DraftStudent {
  id: string;
  name: string;
  parentPhone: string;
  createdAt: Date;
  startDate: Date | null;
  fee: number | null;
  /** 원생만 따로 정한 납부일 */
  payDay?: number | null;
}

export interface PayDaySettings {
  payDayMode: PayDayMode;
  payDay: number;
}

/** 'YYYY-MM'의 day일(그 달에 없는 날이면 말일) 'YYYY-MM-DD' */
export function dateInMonth(month: string, day: number) {
  const clamped = Math.min(Math.max(1, day), daysInMonth(month));
  return `${month}-${String(clamped).padStart(2, '0')}`;
}

/** 원생의 납부일(매달 며칠): 원생 지정 → (시작일 방식이면) 수업 시작일의 날짜 → 학원 납부일 */
export function payDayOf(student: Pick<DraftStudent, 'payDay' | 'startDate'>, settings: PayDaySettings) {
  if (student.payDay) return student.payDay;
  if (settings.payDayMode === PayDayMode.START_DAY && student.startDate) return kstParts(student.startDate).day;
  return settings.payDay;
}

/**
 * 그 달 납부일('YYYY-MM-DD'). 그 달에 수업을 시작하면 시작일보다 앞서지 않게 한다
 * (예: 10일 납부 학원에 15일 시작 → 첫 달은 15일).
 */
export function dueDateOf(student: Pick<DraftStudent, 'payDay' | 'startDate'>, month: string, settings: PayDaySettings) {
  const due = dateInMonth(month, payDayOf(student, settings));
  if (student.startDate) {
    const start = kstParts(student.startDate);
    const startText = `${start.year}-${String(start.month).padStart(2, '0')}-${String(start.day).padStart(2, '0')}`;
    if (startText.slice(0, 7) === month && startText > due) return startText;
  }
  return due;
}

export interface InvoiceDraft {
  studentId: string;
  name: string;
  /** 그 달 납부일 'YYYY-MM-DD' */
  dueDate: string;
  baseAmount: number;
  discountAmount: number;
  amount: number;
  notes: string[];
  overridden: boolean;
}

/**
 * 이번 달 청구서 초안. 순서: 수강료 → 일할 계산 → 형제 할인 → 직접 입력(있으면 그 금액).
 * 형제 할인은 같은 학부모 번호로 이번 달 청구되는 원생 중 먼저 등록한 한 명을 빼고 적용한다.
 */
export function draftInvoices(
  students: DraftStudent[],
  month: string,
  discount: SiblingDiscount,
  overrides: Map<string, number> = new Map(),
  /** 형제 순서를 정할 전체 재원생(이미 이번 달 청구한 원생 포함). 비우면 students로 정한다 */
  siblingPool?: Array<Pick<DraftStudent, 'id' | 'parentPhone' | 'createdAt'>>,
  payDays: PayDaySettings = { payDayMode: PayDayMode.FIXED, payDay: 10 },
) {
  const drafts: InvoiceDraft[] = [];
  const skippedNoFee: string[] = [];
  const notStarted: string[] = [];

  const billable: Array<{ student: DraftStudent; amount: number; note: string | null; fee: number }> = [];
  for (const student of students) {
    if (!student.fee) {
      skippedNoFee.push(student.name);
      continue;
    }
    // 원생마다 시작일에 내는 학원은 첫 달도 정가(시작일부터 한 달)
    const prorated = prorate(student.fee, student.startDate, month, payDays.payDayMode === PayDayMode.FIXED);
    if (!prorated) {
      notStarted.push(student.name);
      continue;
    }
    billable.push({ student, amount: prorated.amount, note: prorated.note, fee: student.fee });
  }

  // 같은 학부모 번호끼리 묶어 먼저 등록한 원생을 첫째로 본다
  const firstByPhone = new Map<string, string>();
  const pool = siblingPool ?? billable.map(({ student }) => student);
  for (const student of [...pool].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const phone = normalizePhone(student.parentPhone) ?? student.parentPhone;
    if (!firstByPhone.has(phone)) firstByPhone.set(phone, student.id);
  }

  for (const { student, amount, note, fee } of billable) {
    const notes = note ? [note] : [];
    const phone = normalizePhone(student.parentPhone) ?? student.parentPhone;
    const isSibling = firstByPhone.get(phone) !== student.id;
    const discountAmount = isSibling ? siblingDiscountAmount(amount, discount) : 0;
    if (discountAmount > 0) notes.push(`형제 할인 -${discountAmount.toLocaleString('ko-KR')}원`);

    const override = overrides.get(student.id);
    const overridden = override != null && override !== amount - discountAmount;
    if (overridden) notes.push('이번 달 금액 조정');

    drafts.push({
      studentId: student.id,
      name: student.name,
      dueDate: dueDateOf(student, month, payDays),
      baseAmount: fee,
      discountAmount: overridden ? 0 : discountAmount,
      amount: overridden ? override! : amount - discountAmount,
      notes,
      overridden,
    });
  }

  return { drafts, skippedNoFee, notStarted };
}

/** 'YYYY-MM'의 다음 달 1일 0시(한국 시간). UTC 날짜로 달을 더하면 하루가 밀리므로 문자열로 계산한다 */
export function nextMonthStartKst(month: string) {
  const [year, m] = month.split('-').map(Number);
  const next = m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, '0')}`;
  return new Date(`${next}-01T00:00:00+09:00`);
}
