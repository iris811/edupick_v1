import { ForbiddenException } from '@nestjs/common';
import { AcademyPlan } from '@prisma/client';

/**
 * 요금제별로 쓸 수 있는 기능(2026-12-03).
 * - BASIC: 차량을 뺀 모든 기능(원생·수납·공지·출결·대기·수업 변경·선생님)
 * - PLUS: BASIC + 차량(노선·인솔 운행 화면·학부모 승하차 카톡). 카톡이 운행마다 여러 건 나가 비용이 커서 나눈다
 * - PREMIUM(예정): 아이 피드백·학부모 소통
 * 요금제 이름(화면)은 web `lib/plans.ts`에서 정한다. 여기는 코드 값만 쓴다.
 */
export type PlanFeature = 'SHUTTLE';

const RANK: Record<AcademyPlan, number> = { BASIC: 0, PLUS: 1 };
const REQUIRED: Record<PlanFeature, AcademyPlan> = { SHUTTLE: AcademyPlan.PLUS };

export function planAllows(plan: AcademyPlan, feature: PlanFeature) {
  return RANK[plan] >= RANK[REQUIRED[feature]];
}

/** 요금제에 없는 기능이면 403(code: PLAN_REQUIRED). 화면은 이 코드를 보고 요금제 안내를 띄운다 */
export function assertPlan(plan: AcademyPlan, feature: PlanFeature, message = '지금 요금제에서는 쓸 수 없는 기능이에요.') {
  if (!planAllows(plan, feature)) {
    throw new ForbiddenException({ statusCode: 403, code: 'PLAN_REQUIRED', required: REQUIRED[feature], message });
  }
}
