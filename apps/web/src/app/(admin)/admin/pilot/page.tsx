"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronLeft, ChevronRight, CircleDashed, ShieldAlert, Timer } from "lucide-react";
import { AdminFunnel } from "@/components/admin/AdminFunnel";
import { LoginRequiredCard } from "@/components/auth/LoginRequiredCard";
import { StatusBadge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmSheet, Notice } from "@/components/ui/Feedback";
import { FilterChip } from "@/components/ui/FilterChip";
import { EmptyState, Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { currentMonth, monthLabel, shiftMonth } from "@/lib/studio";
import { useProtectedPage } from "@/lib/use-protected-page";
import { cn } from "@/lib/utils";

interface MetricRow {
  academyId: string;
  academyName: string;
  ownerName: string | null;
  ownerEmail: string | null;
  activeStudents: number;
  autoRemindEnabled: boolean;
  broadcasts: number;
  lastActiveAt: string | null;
  activeLast7Days: boolean;
  sentThisMonth: boolean;
  sentLastMonth: boolean;
  invoiceCount: number;
  sentCount: number;
  paidCount: number;
  settledCount: number;
  viaLinkCount: number;
  linkRate: number | null;
  paidRate: number | null;
  medianDaysToPaid: number | null;
  manualReminders: number;
  autoReminders: number;
}

interface PilotMetrics {
  month: string;
  includeTest: boolean;
  prevMonth: string;
  generatedAt: string;
  totals: {
    teachers: number;
    sentThisMonth: number;
    consecutive: number;
    activeLast7Days: number;
    autoRemindOn: number;
    invoiceCount: number;
    sentCount: number;
    paidCount: number;
    settledCount: number;
    linkRate: number | null;
    paidRate: number | null;
    medianDaysToPaid: number | null;
    manualReminders: number;
    autoReminders: number;
  };
  rows: MetricRow[];
}

/** 진행 보고서 8.1의 ‘다음 단계로 넘어가는 기준’ */
const CRITERIA = { consecutiveShare: 0.5, linkRate: 0.7 };

const pct = (value: number | null) => (value == null ? "–" : `${Math.round(value * 100)}%`);
const days = (value: number | null) => (value == null ? "–" : `${value < 10 ? value.toFixed(1) : Math.round(value)}일`);
const relative = (iso: string | null) => {
  if (!iso) return "활동 없음";
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return diff <= 0 ? "오늘" : `${diff}일 전`;
};

function StatTile({
  label,
  value,
  sub,
  status,
}: {
  label: string;
  value: string;
  sub?: string;
  status?: { met: boolean; text: string };
}) {
  return (
    <Card padding="sm" className="flex flex-col">
      <p className="text-sm text-text-secondary">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-text-primary">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-text-tertiary">{sub}</p> : null}
      {status ? (
        <span className="mt-2">
          <StatusBadge tone={status.met ? "success" : "neutral"}>
            {status.met ? <CheckCircle2 size={12} aria-hidden="true" /> : <CircleDashed size={12} aria-hidden="true" />}
            {status.text}
          </StatusBadge>
        </span>
      ) : null}
    </Card>
  );
}

export default function AdminPilotPage() {
  const { mounted, canUseProtectedApi } = useProtectedPage();
  const [month, setMonth] = useState(currentMonth());
  // 고르지 않으면 서버가 정한다(실제 학원이 없으면 테스트·체험 학원까지)
  const [picked, setPicked] = useState<boolean | null>(null);
  const [confirmRun, setConfirmRun] = useState(false);

  const metrics = useQuery({
    queryKey: ["admin-pilot-metrics", month, picked],
    queryFn: () => api.get<PilotMetrics>("/admin/pilot-metrics", { month, includeTest: picked === null ? undefined : String(picked) }),
    enabled: canUseProtectedApi,
    retry: false,
  });

  const runReminders = useMutation({
    mutationFn: () => api.post<{ checked: number; sent: number; failed: unknown[] }>("/admin/auto-remind/run", {}),
    onSuccess: () => {
      setConfirmRun(false);
      void metrics.refetch();
    },
  });

  if (!mounted) return <Skeleton className="m-4 h-64" />;
  if (!canUseProtectedApi) return <div className="p-4"><LoginRequiredCard description="운영자 계정으로 로그인해 주세요." /></div>;

  const forbidden = metrics.error instanceof Error && /운영자|403|Forbidden/i.test(metrics.error.message);
  const data = metrics.data;
  const includeTest = picked ?? data?.includeTest ?? false;
  const t = data?.totals;
  const consecutiveShare = t && t.teachers ? t.consecutive / t.teachers : 0;

  return (
    <div>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">파일럿 지표</h1>
          <p className="mt-1 text-sm text-text-secondary">강사가 매달 다시 쓰는지, 학부모가 링크로 납부하는지, 가입한 강사가 어디서 멈추는지 봐요.</p>
        </div>
      </header>

      {/* 조작은 한 줄에: 월 이동, 테스트 계정 포함, 미납 자동 안내 실행 */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-xl bg-surface shadow-card">
          <IconButton aria-label="이전 달" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft size={20} />
          </IconButton>
          <span className="min-w-28 text-center text-[15px] font-semibold text-text-primary">{monthLabel(month)}</span>
          <IconButton aria-label="다음 달" onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight size={20} />
          </IconButton>
        </div>
        <FilterChip selected={includeTest} onClick={() => setPicked(!includeTest)}>
          테스트 계정 포함
        </FilterChip>
        <Button variant="outline" size="sm" className="ml-auto" onClick={() => setConfirmRun(true)}>
          <Timer size={16} /> 미납 자동 안내 지금 실행
        </Button>
      </div>

      {runReminders.data ? (
        <Notice tone="success" className="mt-4" onClose={() => runReminders.reset()}>
          미납 자동 안내 대상 {runReminders.data.checked}건 확인, {runReminders.data.sent}건 보냈어요.
        </Notice>
      ) : null}
      {runReminders.error instanceof Error ? <Notice tone="danger" className="mt-4">{runReminders.error.message}</Notice> : null}

      {forbidden ? (
        <EmptyState
          className="mt-6"
          icon={<ShieldAlert size={22} />}
          title="운영자만 볼 수 있어요"
          description="서버 환경 변수 ADMIN_EMAILS에 이 계정의 이메일을 넣으면 볼 수 있어요."
        />
      ) : metrics.isLoading ? (
        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-28" />)}
        </div>
      ) : metrics.error instanceof Error ? (
        <Notice tone="danger" className="mt-6">{metrics.error.message}</Notice>
      ) : data && t ? (
        <>
          <Section title="다음 단계 기준">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatTile
                label="두 달 연속 청구한 강사"
                value={`${t.consecutive}명`}
                sub={`전체 ${t.teachers}명 중 · ${monthLabel(data.prevMonth)}과 ${monthLabel(month)}`}
                status={{ met: t.teachers > 0 && consecutiveShare >= CRITERIA.consecutiveShare, text: `기준: 과반` }}
              />
              <StatTile
                label="링크로 입금 알림"
                value={pct(t.linkRate)}
                sub={`납부한 ${t.settledCount}건 중`}
                status={{ met: t.linkRate != null && t.linkRate >= CRITERIA.linkRate, text: "기준: 70% 이상" }}
              />
              <StatTile label="안내 후 완납까지" value={days(t.medianDaysToPaid)} sub="중앙값" />
              <StatTile label="완납률" value={pct(t.paidRate)} sub={`보낸 ${t.sentCount}건 중 ${t.paidCount}건`} />
            </div>
          </Section>

          <Section title="이번 달 활동">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatTile label="이달 청구 보낸 강사" value={`${t.sentThisMonth}명`} sub={`전체 ${t.teachers}명 중`} />
              <StatTile label="최근 7일 활동 강사" value={`${t.activeLast7Days}명`} sub="문자 발송 또는 입금 확인" />
              <StatTile label="다시 안내" value={`${t.manualReminders + t.autoReminders}건`} sub={`직접 ${t.manualReminders} · 자동 ${t.autoReminders}`} />
              <StatTile label="미납 자동 안내 켠 강사" value={`${t.autoRemindOn}명`} sub={`전체 ${t.teachers}명 중`} />
            </div>
          </Section>

          <Section title={`강사별 (${data.rows.length})`}>
            {data.rows.length === 0 ? (
              <EmptyState title="아직 원생을 등록한 강사가 없어요" description={includeTest ? undefined : "테스트 계정은 빠져 있어요."} />
            ) : (
              <>
                {/* 좁은 화면: 카드 */}
                <ul className="space-y-2 lg:hidden">
                  {data.rows.map((row) => (
                    <li key={row.academyId} className="rounded-2xl bg-surface p-4 shadow-card">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[15px] font-semibold text-text-primary">{row.academyName}</p>
                          <p className="truncate text-xs text-text-tertiary">{row.ownerName ?? "-"} · {row.ownerEmail}</p>
                        </div>
                        <StatusBadge tone={row.activeLast7Days ? "success" : "neutral"}>{relative(row.lastActiveAt)}</StatusBadge>
                      </div>
                      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                        {[
                          ["청구", `${row.sentCount}/${row.invoiceCount}`],
                          ["완납률", pct(row.paidRate)],
                          ["링크 알림", pct(row.linkRate)],
                          ["완납까지", days(row.medianDaysToPaid)],
                          ["다시 안내", `${row.manualReminders}·${row.autoReminders}`],
                          ["재원생", `${row.activeStudents}명`],
                        ].map(([k, v]) => (
                          <div key={k} className="rounded-xl bg-surface-muted py-2">
                            <dt className="text-xs text-text-tertiary">{k}</dt>
                            <dd className="text-sm font-semibold tabular-nums text-text-primary">{v}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="mt-2 text-xs text-text-tertiary">
                        {row.sentLastMonth && row.sentThisMonth ? "두 달 연속 청구 · " : ""}
                        미납 자동 안내 {row.autoRemindEnabled ? "켜짐" : "꺼짐"} · 공지 {row.broadcasts}건
                      </p>
                    </li>
                  ))}
                </ul>

                {/* 넓은 화면: 표 */}
                <div className="hidden overflow-hidden rounded-2xl bg-surface shadow-card lg:block">
                  <table className="w-full text-sm">
                    <thead className="bg-surface-muted text-left text-xs text-text-tertiary">
                      <tr>
                        {["학원 · 강사", "재원생", "청구 보냄/전체", "완납률", "링크 알림", "완납까지", "다시 안내 직접·자동", "연속", "미납 자동 안내", "최근 활동"].map((h) => (
                          <th key={h} scope="col" className={cn("px-4 py-3 font-medium", h !== "학원 · 강사" && "text-right")}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {data.rows.map((row) => (
                        <tr key={row.academyId} className="hover:bg-surface-muted">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-text-primary">{row.academyName}</p>
                            <p className="text-xs text-text-tertiary">{row.ownerName ?? "-"} · {row.ownerEmail}</p>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">{row.activeStudents}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{row.sentCount}/{row.invoiceCount}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{pct(row.paidRate)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{pct(row.linkRate)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{days(row.medianDaysToPaid)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{row.manualReminders}·{row.autoReminders}</td>
                          <td className="px-4 py-3 text-right">{row.sentLastMonth && row.sentThisMonth ? "✓" : "–"}</td>
                          <td className="px-4 py-3 text-right">{row.autoRemindEnabled ? "켜짐" : "꺼짐"}</td>
                          <td className="px-4 py-3 text-right">
                            <StatusBadge tone={row.activeLast7Days ? "success" : "neutral"}>{relative(row.lastActiveAt)}</StatusBadge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Section>

          <p className="mt-6 text-xs leading-5 text-text-tertiary">
            링크로 입금 알림 = 완납·입금 알림 건 중 학부모가 링크에서 ‘입금했어요’를 누른 비율. 완납까지 = 안내를 보낸 때부터 학원이 입금을 확인한 때까지.
            원생을 한 명 이상 등록한 학원만 셉니다. 이메일이 .local로 끝나는 테스트 계정은 기본으로 빠집니다.
          </p>
        </>
      ) : null}

      {!forbidden ? <AdminFunnel includeTest={picked} enabled={canUseProtectedApi} /> : null}

      <ConfirmSheet
        open={confirmRun}
        title="미납 자동 안내를 지금 실행할까요?"
        description="매일 오전 10시 작업과 같은 규칙으로, 지금 보낼 대상에게만 문자가 나가요."
        confirmLabel="실행"
        busy={runReminders.isPending}
        onClose={() => setConfirmRun(false)}
        onConfirm={() => runReminders.mutate()}
      />
    </div>
  );
}
