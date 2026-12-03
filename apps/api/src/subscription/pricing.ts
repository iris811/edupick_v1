import { AcademyPlan } from '@prisma/client';

/**
 * 에듀픽 이용료 요금표(2026-12-03 대표님 결정). **요금은 이 파일 한 곳에서만 정한다.**
 * 웹은 GET /pricing으로 받아 신청 화면·요금제 화면·요금 안내 페이지에 보여 준다.
 *
 * - 월 정액, 원생 수와 관계없음. 금액은 부가세 별도(공급가)이고 청구서에는 부가세 10%를 더한다.
 * - 첫 30일 무료 체험. 체험이 끝나는 날이 첫 청구일이고, 그 뒤 매달 같은 날 청구한다.
 * - 청구일 + 7일이 납부일. 납부일 + 7일(유예)까지 안 내면 에듀픽 셔틀은 에듀픽으로 내린다(노선·기록은 남음).
 * - 요금제를 바꾸면 다음 청구부터 새 요금(일할 계산 없음).
 * - 파일럿 학원 가격은 운영자 화면에서 학원별로(AcademySubscription.customPrice) 정한다.
 */
export const PLAN_PRICES: Record<AcademyPlan, number> = {
  BASIC: 29_000,
  PLUS: 59_000,
};

export const VAT_RATE = 0.1;
export const TRIAL_DAYS = 30;
/** 청구일부터 납부일까지 */
export const DUE_DAYS = 7;
/** 납부일이 지나고 요금제를 내리기까지 */
export const GRACE_DAYS = 7;
/** 체험이 끝나기 며칠 전에 원장에게 알릴지 */
export const TRIAL_NOTICE_DAYS = 3;

export interface PriceBreakdown {
  supply: number;
  vat: number;
  total: number;
}

export function priceOf(supply: number): PriceBreakdown {
  const vat = Math.round(supply * VAT_RATE);
  return { supply, vat, total: supply + vat };
}

/** 이 학원이 다음에 낼 금액. customPrice가 있으면 그 값(0이면 무료) */
export function priceFor(plan: AcademyPlan, customPrice?: number | null): PriceBreakdown {
  return priceOf(customPrice ?? PLAN_PRICES[plan]);
}

/** 공개 요금표(GET /pricing) */
export function publicPricing() {
  return {
    currency: 'KRW',
    vatIncluded: false,
    vatRate: VAT_RATE,
    trialDays: TRIAL_DAYS,
    dueDays: DUE_DAYS,
    graceDays: GRACE_DAYS,
    plans: Object.fromEntries((Object.keys(PLAN_PRICES) as AcademyPlan[]).map((plan) => [plan, priceOf(PLAN_PRICES[plan])])) as Record<AcademyPlan, PriceBreakdown>,
  };
}
