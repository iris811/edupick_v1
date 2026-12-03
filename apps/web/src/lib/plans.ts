/**
 * 학원 요금제(2026-12-03). **화면에 보이는 요금제 이름은 이 파일 한 곳에서만 정한다.**
 * 이름을 바꿀 때는 `label`만 고치면 된다(코드 값 BASIC·PLUS는 서버와 같아야 하므로 그대로 둔다).
 *
 * - BASIC: 차량을 뺀 모든 기능(원생·수납·공지·출결·대기·수업 변경·선생님)
 * - PLUS: BASIC + 차량(노선·지도, 인솔 운행 화면, 학부모 승하차 카톡)
 * - PREMIUM(예정): 아이 피드백·학부모 소통. 개발 전이라 아직 코드 값이 없다
 */
export type AcademyPlan = "BASIC" | "PLUS";

export type PlanFeature = "SHUTTLE";

interface PlanInfo {
  /** 화면 이름(가칭) */
  label: string;
  /** 한 줄 설명 */
  summary: string;
  /** 이 요금제에서 더해지는 것 */
  includes: string[];
}

export const PLANS: Record<AcademyPlan, PlanInfo> = {
  BASIC: {
    label: "Basic",
    summary: "수납·공지·출결을 카톡 하나로",
    includes: ["원생·반 관리", "월 수강료 청구와 입금 확인", "납부 안내·다시 안내 카톡", "공지·휴강·수업 변경 카톡", "출결·결석 알림", "대기자·빈자리 안내", "여러 선생님"],
  },
  PLUS: {
    label: "Plus",
    summary: "Basic + 차량 승하차 카톡",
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
