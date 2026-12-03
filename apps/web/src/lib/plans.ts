/**
 * 학원 요금제(2026-12-03). **화면에 보이는 요금제 이름은 이 파일 한 곳에서만 정한다.**
 * 이름(2026-12-03 확정): 에듀픽 / 에듀픽 셔틀 / 에듀픽 케어(PREMIUM, 예정).
 * 이름을 바꿀 때는 `label`·`badge`만 고치면 된다(코드 값 BASIC·PLUS는 서버와 같아야 하므로 그대로 둔다).
 * 요금 금액은 서버 `subscription/pricing.ts` 한 곳에서 정하고, 화면은 GET /pricing(`usePricing`)으로 받는다(2026-12-03).
 * 청구는 매달 이용료 청구서 → 계좌이체 → 운영자 입금 확인. 카드 자동 결제는 아직 없다(DevNotes ‘요금제 다음 단계’ 3).
 *
 * - BASIC: 차량을 뺀 모든 기능(원생·수납·공지·출결·대기·수업 변경·선생님)
 * - PLUS: BASIC + 차량(노선·지도, 인솔 운행 화면, 학부모 승하차 카톡)
 * - PREMIUM(예정, ‘에듀픽 케어’): 아이 피드백·학부모 소통. 개발 전이라 아직 코드 값이 없다
 */
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type AcademyPlan = "BASIC" | "PLUS";

export type PlanFeature = "SHUTTLE";

interface PlanInfo {
  /** 화면 이름 */
  label: string;
  /** 작은 표시(홈 바로 가기·운영자 목록)용 짧은 이름 */
  badge: string;
  /** 한 줄 설명 */
  summary: string;
  /** 이 요금제에서 더해지는 것 */
  includes: string[];
}

export const PLANS: Record<AcademyPlan, PlanInfo> = {
  BASIC: {
    label: "에듀픽",
    badge: "기본",
    summary: "수납·공지·출결을 카톡 하나로",
    includes: ["원생·반 관리", "월 수강료 청구와 입금 확인", "납부 안내·다시 안내 카톡", "공지·휴강·수업 변경 카톡", "출결·결석 알림", "대기자·빈자리 안내", "여러 선생님"],
  },
  PLUS: {
    label: "에듀픽 셔틀",
    badge: "셔틀",
    summary: "에듀픽 + 차량 승하차 카톡",
    includes: ["노선·정류장을 지도로", "인솔 선생님 운행 화면(링크+PIN)", "탔어요·내렸어요·곧 도착을 학부모 카톡으로", "안 내린 아이 확인"],
  },
};

const RANK: Record<AcademyPlan, number> = { BASIC: 0, PLUS: 1 };
const REQUIRED: Record<PlanFeature, AcademyPlan> = { SHUTTLE: "PLUS" };

export function planOf(academy: { plan?: AcademyPlan | null } | null | undefined): AcademyPlan {
  return academy?.plan ?? "BASIC";
}

export function planAllows(academy: { plan?: AcademyPlan | null } | null | undefined, feature: PlanFeature) {
  return RANK[planOf(academy)] >= RANK[REQUIRED[feature]];
}

export function requiredPlan(feature: PlanFeature) {
  return REQUIRED[feature];
}

export const planLabel = (plan: AcademyPlan) => PLANS[plan].label;
export const planBadge = (plan: AcademyPlan) => PLANS[plan].badge;

// ─── 요금(서버 요금표) ───

export interface PriceBreakdown {
  supply: number;
  vat: number;
  total: number;
}

export interface Pricing {
  currency: "KRW";
  vatIncluded: boolean;
  vatRate: number;
  trialDays: number;
  dueDays: number;
  graceDays: number;
  plans: Record<AcademyPlan, PriceBreakdown>;
}

/** 공개 요금표. 로그인 없이 볼 수 있고 잘 바뀌지 않는다 */
export function usePricing() {
  return useQuery({ queryKey: ["pricing"], queryFn: () => api.get<Pricing>("/pricing"), staleTime: 60 * 60_000 });
}

/** ‘월 29,000원(부가세 별도)’ */
export function monthlyPriceText(pricing: Pricing | undefined, plan: AcademyPlan) {
  if (!pricing) return "";
  return `월 ${pricing.plans[plan].supply.toLocaleString("ko-KR")}원${pricing.vatIncluded ? "" : "(부가세 별도)"}`;
}
