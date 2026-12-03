"use client";

import { Check } from "lucide-react";
import { Skeleton } from "@/components/ui/Layout";
import { type AcademyPlan, PLANS, usePricing } from "@/lib/plans";

const won = (amount: number) => `${amount.toLocaleString("ko-KR")}원`;

/** 요금표(서버 GET /pricing). 요금 안내 페이지에서 쓴다 */
export function PriceTable() {
  const pricing = usePricing();
  if (pricing.isLoading) return <Skeleton className="h-48" />;
  if (!pricing.data) return <p>요금표를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>;
  const data = pricing.data;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(PLANS) as AcademyPlan[]).map((plan) => (
          <div key={plan} className="rounded-2xl bg-surface p-5 shadow-card">
            <p className="text-base font-bold text-text-primary">{PLANS[plan].label}</p>
            <p className="text-sm text-text-secondary">{PLANS[plan].summary}</p>
            <p className="mt-3 text-2xl font-bold tabular-nums text-text-primary">
              월 {won(data.plans[plan].supply)}
            </p>
            <p className="text-xs text-text-tertiary">부가세 별도 · 부가세 포함 {won(data.plans[plan].total)}</p>
            <ul className="mt-3 space-y-1">
              {(plan === "PLUS" ? [`${PLANS.BASIC.label}의 모든 기능`, ...PLANS.PLUS.includes] : PLANS.BASIC.includes).map((item) => (
                <li key={item} className="flex items-start gap-1.5 text-sm">
                  <Check size={15} className="mt-1 shrink-0 text-success" /> {item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p>
        원생 수와 관계없는 월 정액이에요. 가입하면 <b className="text-text-primary">{data.trialDays}일 무료</b>로 모든 기능을 써 볼 수 있어요.
      </p>
    </>
  );
}

/** 납부 규칙 숫자(납부 기한·유예 기간) */
export function PaymentRules() {
  const pricing = usePricing();
  const dueDays = pricing.data?.dueDays ?? 7;
  const graceDays = pricing.data?.graceDays ?? 7;
  const trialDays = pricing.data?.trialDays ?? 30;
  return (
    <ul className="list-disc space-y-1 pl-5">
      <li>무료 체험({trialDays}일)이 끝나는 날이 첫 청구일이고, 그 뒤 매달 같은 날 그 달 이용료를 청구해요(말일이 없는 달은 그달 말일).</li>
      <li>청구서는 학원 화면 ‘요금제·이용료’에서 보고, 학원 관리자 휴대폰 카카오톡(안 되면 문자)과 가입 이메일로도 안내해요. 체험이 끝나기 3일 전, 납부일이 지났을 때, 기능이 멈추기 전날에도 알려 드려요. 청구일부터 {dueDays}일 안에 안내된 계좌로 보내고 ‘입금했어요’를 눌러 주세요.</li>
      <li>
        납부일이 지나고 {graceDays}일 안에 입금이 확인되지 않으면 {PLANS.PLUS.label}는 {PLANS.BASIC.label}로 바뀌어 차량 기능이 잠겨요. 노선·운행 기록은 지우지 않고, 입금이 확인되면 다시 켜져요.
      </li>
      <li>요금제를 바꾸면 다음 청구부터 새 요금이 적용돼요. 남은 기간을 나눠 계산하지 않아요.</li>
      <li>세금계산서는 요청하시면 사업자 정보로 발행해 드려요.</li>
    </ul>
  );
}
