import { PlatformInvoiceStatus } from '@prisma/client';
import { DUE_DAYS, GRACE_DAYS, TRIAL_DAYS, TRIAL_NOTICE_DAYS } from './pricing';

/**
 * 이용료 날짜 규칙(순수 함수, 테스트: test/subscription-rules.spec.ts).
 * 날짜는 모두 한국 시간 자정으로 맞춘 Date다.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const KST_MS = 9 * 60 * 60 * 1000;

/** 그 시각이 속한 한국 날짜의 자정 */
export function kstMidnight(date: Date) {
  const kst = new Date(date.getTime() + KST_MS);
  return new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) - KST_MS);
}

export function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * DAY_MS);
}

/** 한국 날짜 기준 n달 뒤 같은 날 자정. 그 달에 없는 날이면 말일(1/31 → 2/28) */
export function addMonthsKst(date: Date, months: number) {
  const kst = new Date(date.getTime() + KST_MS);
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth() + months;
  const day = kst.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last)) - KST_MS);
}

/** 한국 날짜 문자열 YYYY-MM-DD */
export function kstDate(date: Date) {
  return new Date(date.getTime() + KST_MS).toISOString().slice(0, 10);
}

/** 새 구독의 체험 종료: 오늘(한국 날짜) 자정 + 30일 */
export function trialEndFor(now: Date) {
  return addDays(kstMidnight(now), TRIAL_DAYS);
}

export interface Period {
  start: Date;
  end: Date;
}

/**
 * 체험 종료일(anchor)부터 매달 같은 날로 나눈 기간 중 k번째. 말일 보정이 쌓이지 않게 늘 anchor에서 센다
 * (1/31 → 2/28 → 3/31).
 */
export function periodAt(anchor: Date, k: number): Period {
  return { start: addMonthsKst(anchor, k), end: addMonthsKst(anchor, k + 1) };
}

/**
 * 이번에 새로 시작된 청구 기간들(아직 청구서가 없는 것). lastEnd는 지난 기간의 끝(없으면 체험 중).
 * 서버가 며칠 멈춰도 빠진 달을 채우되, 한 번에 최대 maxPeriods개까지.
 */
export function periodsToBill(anchor: Date, lastEnd: Date | null, now: Date, maxPeriods = 12): Period[] {
  const out: Period[] = [];
  if (now < anchor) return out;
  let k = 0;
  if (lastEnd) {
    while (periodAt(anchor, k).start < lastEnd && k < 1200) k += 1;
  }
  while (out.length < maxPeriods) {
    const period = periodAt(anchor, k);
    if (period.start > now) break;
    out.push(period);
    k += 1;
  }
  return out;
}

export function dueDateFor(periodStart: Date) {
  return addDays(periodStart, DUE_DAYS);
}

export type OverdueStage = 'NONE' | 'OVERDUE' | 'DOWNGRADE';

/**
 * 미납 단계. 납부일 그날까지는 괜찮고, 다음 날부터 미납(OVERDUE), 납부일 + 유예 기간이 지난 다음 날부터 DOWNGRADE.
 * ‘입금했어요’(REPORTED)는 운영팀 확인을 기다리므로 미납으로 보지 않는다.
 */
export function overdueStage(invoice: { status: PlatformInvoiceStatus; dueDate: Date }, now: Date): OverdueStage {
  if (invoice.status !== PlatformInvoiceStatus.UNPAID) return 'NONE';
  const overdueFrom = addDays(invoice.dueDate, 1);
  if (now < overdueFrom) return 'NONE';
  if (now < addDays(overdueFrom, GRACE_DAYS)) return 'OVERDUE';
  return 'DOWNGRADE';
}

/** 요금제를 내리는 날(한국 날짜 자정) */
export function downgradeDateFor(dueDate: Date) {
  return addDays(dueDate, 1 + GRACE_DAYS);
}

/** 안내 문구용 ‘1월 31일’(한국 날짜) */
export function dayText(date: Date) {
  const kst = new Date(date.getTime() + KST_MS);
  return `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
}

/** 체험 끝 안내: 체험이 끝나기 TRIAL_NOTICE_DAYS일 전부터 끝나기 전까지 */
export function isTrialNoticeDue(trialEndsAt: Date, now: Date) {
  return now >= addDays(trialEndsAt, -TRIAL_NOTICE_DAYS) && now < trialEndsAt;
}

/** 유예 마지막 날(요금제를 내리기 전날)부터 */
export function isFinalNoticeDue(dueDate: Date, now: Date) {
  return now >= addDays(downgradeDateFor(dueDate), -1);
}
