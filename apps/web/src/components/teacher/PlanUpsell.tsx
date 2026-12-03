"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Feedback";
import { Section } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { monthlyPriceText, PLANS, planOf, requiredPlan, usePricing, type PlanFeature } from "@/lib/plans";
import Link from "next/link";
import type { StudioAcademy } from "@/lib/studio";

const errorText = (error: unknown) => (error instanceof Error ? error.message : "요청에 실패했어요.");

/**
 * 지금 요금제에 없는 기능 화면. 무엇이 더해지는지 보여 주고, 신청은 운영팀 요청(요금제)으로 받는다.
 * 요금은 서버 요금표(GET /pricing). 바뀐 요금은 다음 이용료 청구부터 적용된다.
 */
export function PlanUpsell({ academy, feature, intro }: { academy: StudioAcademy; feature: PlanFeature; intro: string }) {
  const target = requiredPlan(feature);
  const current = planOf(academy);
  const [sent, setSent] = useState(false);
  const pricing = usePricing();
  const apply = useMutation({
    mutationFn: () =>
      api.post(`/studio/academies/${academy.id}/support-requests`, {
        category: "PLAN",
        content: `${PLANS[target].label} 요금제를 신청합니다. (지금: ${PLANS[current].label})`,
      }),
    onSuccess: () => setSent(true),
  });

  return (
    <>
      <div className="mt-5 rounded-2xl bg-primary-soft px-4 py-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-primary">
          <Sparkles size={16} /> {PLANS[target].label} 요금제 기능
        </p>
        <p className="mt-1.5 text-[15px] leading-6 text-text-primary">{intro}</p>
        <p className="mt-1 text-sm text-text-secondary">
          지금 요금제: {PLANS[current].label}
          {pricing.data ? ` · ${PLANS[target].label}는 ${monthlyPriceText(pricing.data, target)}` : ""}
        </p>
      </div>

      <Section title={`${PLANS[target].label}에 더해지는 것`}>
        <ul className="space-y-2 rounded-2xl bg-surface px-4 py-4 shadow-card">
          {PLANS[target].includes.map((item) => (
            <li key={item} className="flex items-start gap-2 text-[15px] text-text-primary">
              <Check size={18} className="mt-0.5 shrink-0 text-success" /> {item}
            </li>
          ))}
        </ul>
        <p className="mt-2 px-1 text-xs leading-5 text-text-tertiary">
          {PLANS.BASIC.label} 기본 기능({PLANS.BASIC.includes.slice(0, 3).join(", ")} 등)은 그대로 쓸 수 있어요.
        </p>
      </Section>

      <div className="mt-5">
        {sent ? (
          <Notice tone="success">신청했어요. 운영팀이 확인하면 바로 켜 드리고, 바뀐 요금은 다음 이용료 청구부터 적용돼요. 답은 ‘운영팀 요청’ 화면에서 볼 수 있어요.</Notice>
        ) : (
          <>
            {apply.error ? (
              <Notice tone="danger" className="mb-3">
                {errorText(apply.error)}
              </Notice>
            ) : null}
            <Button size="lg" className="w-full" disabled={apply.isPending} onClick={() => apply.mutate()}>
              {apply.isPending ? "신청하는 중…" : `${PLANS[target].label} 신청하기`}
            </Button>
            <p className="mt-2 text-center text-xs leading-5 text-text-tertiary">
              바로 결제되지 않아요. 다음 이용료 청구부터 {monthlyPriceText(pricing.data, target) || "바뀐 요금"}이 적용돼요.{" "}
              <Link href="/studio/plan" className="underline">
                요금제·이용료 보기
              </Link>
            </p>
          </>
        )}
      </div>
    </>
  );
}
