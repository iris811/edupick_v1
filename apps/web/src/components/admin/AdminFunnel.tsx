"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { StatusBadge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Feedback";
import { FilterChip } from "@/components/ui/FilterChip";
import { EmptyState, Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";

interface FunnelStep {
  key: string;
  label: string;
  count: number;
  rateFromSignup: number | null;
  rateFromPrev: number | null;
  medianDaysFromSignup: number | null;
}

interface StuckRow {
  userId: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  academyId: string | null;
  academyName: string | null;
  signedUpAt: string;
  stepLabel: string;
  nextLabel: string;
  daysSince: number;
}

interface Funnel {
  days: number | null;
  includeTest: boolean;
  steps: FunnelStep[];
  stuck: StuckRow[];
}

const PERIODS = [
  { days: 30, label: "최근 30일" },
  { days: 90, label: "최근 90일" },
  { days: 0, label: "전체" },
];

const pct = (value: number | null) => (value == null ? "–" : `${Math.round(value * 100)}%`);
const dayText = (value: number | null) => (value == null ? "" : value < 1 ? "가입 당일" : `가입 후 ${value < 10 ? value.toFixed(1) : Math.round(value)}일`);
const STUCK_LIMIT = 30;

/** 가입 → 첫 청구 → 첫 입금까지 어디서 멈추는지. 파일럿 지표 화면 아래에 둔다 */
export function AdminFunnel({ includeTest, enabled }: { includeTest: boolean | null; enabled: boolean }) {
  const [days, setDays] = useState(90);
  const [showAll, setShowAll] = useState(false);
  const funnel = useQuery({
    queryKey: ["admin-funnel", days, includeTest],
    queryFn: () =>
      api.get<Funnel>("/admin/funnel", {
        days: days ? String(days) : undefined,
        includeTest: includeTest === null ? undefined : String(includeTest),
      }),
    enabled,
    retry: false,
  });
  const data = funnel.data;
  const signups = data?.steps[0]?.count ?? 0;
  const stuck = data ? (showAll ? data.stuck : data.stuck.slice(0, STUCK_LIMIT)) : [];

  return (
    <Section
      title="가입 퍼널"
      action={
        <div className="flex gap-1.5">
          {PERIODS.map((period) => (
            <FilterChip key={period.days} selected={days === period.days} onClick={() => setDays(period.days)}>
              {period.label}
            </FilterChip>
          ))}
        </div>
      }
    >
      {funnel.isLoading ? (
        <Skeleton className="h-72" />
      ) : funnel.error instanceof Error ? (
        <Notice tone="danger">{funnel.error.message}</Notice>
      ) : !data || signups === 0 ? (
        <EmptyState title="이 기간에 가입한 강사가 없어요" description={data?.includeTest ? undefined : "테스트 계정은 빠져 있어요."} />
      ) : (
        <>
          <Card padding="sm">
            <ol className="space-y-3">
              {data.steps.map((step, index) => (
                <li key={step.key}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium text-text-primary">
                      {index + 1}. {step.label}
                    </span>
                    <span className="tabular-nums text-text-secondary">
                      <span className="font-semibold text-text-primary">{step.count}명</span>
                      {index > 0 ? <> · 앞 단계의 {pct(step.rateFromPrev)}</> : null}
                    </span>
                  </div>
                  <div
                    className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-muted"
                    role="img"
                    aria-label={`${step.label} ${step.count}명, 가입한 사람의 ${pct(step.rateFromSignup)}`}
                  >
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max((step.rateFromSignup ?? 0) * 100, step.count ? 2 : 0)}%` }} />
                  </div>
                  <p className="mt-0.5 text-xs text-text-tertiary">
                    가입한 사람의 {pct(step.rateFromSignup)}
                    {step.medianDaysFromSignup != null && index > 0 ? ` · 보통 ${dayText(step.medianDaysFromSignup)}` : ""}
                  </p>
                </li>
              ))}
            </ol>
          </Card>

          <h3 className="mb-2 mt-5 px-1 text-sm font-semibold text-text-primary">
            첫 입금 확인 전에 멈춘 강사 ({data.stuck.length})
          </h3>
          {data.stuck.length === 0 ? (
            <EmptyState title="모두 첫 입금 확인까지 왔어요" />
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
              {stuck.map((row) => (
                <li key={row.userId} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold text-text-primary">
                      {row.academyId ? (
                        <Link href={`/admin/academies/${row.academyId}`} className="hover:underline">
                          {row.academyName}
                        </Link>
                      ) : (
                        "학원 없음"
                      )}
                    </p>
                    <p className="truncate text-xs text-text-tertiary">
                      {[row.name ?? "이름 없음", row.phone, row.email ?? "카카오 가입"].filter(Boolean).join(" · ")}
                    </p>
                    <p className="mt-0.5 text-xs text-text-secondary">다음: {row.nextLabel}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <StatusBadge tone={row.daysSince >= 7 ? "warning" : "neutral"}>{row.stepLabel}에서 멈춤</StatusBadge>
                    <p className="mt-1 text-xs tabular-nums text-text-tertiary">{row.daysSince <= 0 ? "오늘" : `${row.daysSince}일째`}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {!showAll && data.stuck.length > STUCK_LIMIT ? (
            <button type="button" className="mt-2 w-full py-2 text-sm font-medium text-text-secondary" onClick={() => setShowAll(true)}>
              {data.stuck.length - STUCK_LIMIT}명 더 보기
            </button>
          ) : null}
          <p className="mt-3 text-xs leading-5 text-text-tertiary">
            가입일 기준으로 셉니다. 자기 학원을 만든 강사와, 학원 없이 강사로 가입한 사람이 대상이에요(다른 학원에 선생님으로만 들어간 사람은 빠져요). 체험 학원은
            세지 않고, 앞 단계를 건너뛰었으면 그 단계에서 멈춘 것으로 봅니다. ‘시작 설정 끝’은 끝낸 때가 남지 않아 걸린 날이 없어요. 7일 넘게 멈춘 강사는 주황색이에요.
          </p>
        </>
      )}
    </Section>
  );
}
