"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, MessageSquareWarning } from "lucide-react";
import { AdminTitle } from "@/components/admin/AdminShell";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Notice, SegmentedTabs } from "@/components/ui/Feedback";
import { FilterChip } from "@/components/ui/FilterChip";
import { EmptyState, Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { ago, dateTime, errorText, maskPhone, MESSAGE_KIND_LABEL } from "@/lib/admin";

interface ErrorRow {
  id: string;
  source: "api" | "web";
  route: string;
  message: string;
  stack: string | null;
  status: number | null;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  lastAcademyId: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

interface Failed {
  days: number;
  total: number;
  byReason: Array<{ reason: string; count: number }>;
  recent: Array<{ id: string; kind: string; channel: string; error: string | null; friendly: string; recipientPhone: string; createdAt: string; academy: { id: string; name: string }; studentName: string | null }>;
}

export default function AdminErrorsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <Errors />
    </Suspense>
  );
}

/** 오류(서버 5xx·화면)와 발송 실패. 같은 오류는 묶어서 몇 번 났는지 센다 */
function Errors() {
  const router = useRouter();
  const search = useSearchParams();
  const tab = search.get("tab") === "messages" ? "messages" : "errors";
  return (
    <>
      <AdminTitle title="오류·발송" description="서버 오류(5xx)와 학부모·강사 화면에서 난 오류, 문자·알림톡 발송 실패를 봐요." />
      <div className="mt-4 max-w-md">
        <SegmentedTabs
          ariaLabel="보기"
          value={tab}
          onChange={(value) => router.replace(value === "messages" ? "/admin/errors?tab=messages" : "/admin/errors", { scroll: false })}
          items={[
            { value: "errors", label: "오류" },
            { value: "messages", label: "발송 실패" },
          ]}
        />
      </div>
      {tab === "errors" ? <ErrorList focusId={search.get("id")} /> : <FailedMessages />}
    </>
  );
}

function ErrorList({ focusId }: { focusId: string | null }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<"open" | "resolved" | "all">("open");
  const [open, setOpen] = useState<string | null>(focusId);
  const list = useQuery({ queryKey: ["admin-errors", status], queryFn: () => api.get<ErrorRow[]>("/admin/errors", { status }) });
  const resolve = useMutation({
    mutationFn: ({ id, resolved }: { id: string; resolved: boolean }) => api.patch(`/admin/errors/${id}`, { resolved }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-errors"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
    },
  });

  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        {(
          [
            ["open", "해결 안 됨"],
            ["resolved", "해결함"],
            ["all", "전체"],
          ] as const
        ).map(([value, label]) => (
          <FilterChip key={value} selected={status === value} onClick={() => setStatus(value)}>
            {label}
          </FilterChip>
        ))}
      </div>
      <p className="mt-2 text-xs leading-5 text-text-tertiary">
        ‘해결함’으로 표시한 오류가 다시 나면 자동으로 ‘해결 안 됨’으로 돌아와요. 자세한 기록은 Sentry(설정했다면)와 Railway 로그에서도 볼 수 있어요.
      </p>
      {list.error ? (
        <Notice tone="danger" className="mt-4">
          {errorText(list.error)}
        </Notice>
      ) : null}
      {resolve.error ? (
        <Notice tone="danger" className="mt-4">
          {errorText(resolve.error)}
        </Notice>
      ) : null}
      {list.isLoading ? <Skeleton className="mt-4 h-64" /> : null}
      {list.data && list.data.length === 0 ? <EmptyState className="mt-6" icon={<AlertTriangle size={22} />} title={status === "open" ? "해결 안 된 오류가 없어요" : "오류가 없어요"} /> : null}
      {list.data && list.data.length > 0 ? (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          {list.data.map((row) => (
            <li key={row.id}>
              <button type="button" onClick={() => setOpen(open === row.id ? null : row.id)} className="block w-full px-4 py-3 text-left hover:bg-surface-muted">
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  <StatusBadge tone={row.source === "api" ? "danger" : "warning"}>{row.source === "api" ? `서버 ${row.status ?? ""}` : "화면"}</StatusBadge>
                  <span className="font-mono text-xs text-text-secondary">{row.route}</span>
                  {row.resolvedAt ? <StatusBadge tone="success">해결함</StatusBadge> : null}
                  <span className="ml-auto text-xs text-text-tertiary">
                    {row.count}번 · 마지막 {ago(row.lastSeenAt)}
                  </span>
                </span>
                <span className="mt-1 block break-words text-sm text-text-primary">{row.message}</span>
              </button>
              {open === row.id ? (
                <div className="space-y-2 px-4 pb-4">
                  <p className="text-xs text-text-tertiary">
                    처음 {dateTime(row.firstSeenAt)} · 마지막 {dateTime(row.lastSeenAt)}
                    {row.resolvedAt ? ` · 해결 표시 ${dateTime(row.resolvedAt)}(${row.resolvedBy ?? ""})` : ""}
                  </p>
                  {row.stack ? <pre className="max-h-72 overflow-auto rounded-xl bg-surface-muted p-3 text-[11px] leading-4 text-text-secondary">{row.stack}</pre> : null}
                  <div className="flex flex-wrap gap-2">
                    {row.lastAcademyId ? (
                      <Link href={`/admin/academies/${row.lastAcademyId}`} className="inline-flex min-h-9 items-center rounded-lg px-3 text-sm font-medium text-primary hover:bg-primary-soft">
                        마지막으로 난 학원 보기
                      </Link>
                    ) : null}
                    <Button size="sm" variant={row.resolvedAt ? "outline" : "primary"} disabled={resolve.isPending} onClick={() => resolve.mutate({ id: row.id, resolved: !row.resolvedAt })}>
                      {row.resolvedAt ? "다시 열기" : "해결함으로 표시"}
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function FailedMessages() {
  const [days, setDays] = useState(7);
  const failed = useQuery({ queryKey: ["admin-failed", days], queryFn: () => api.get<Failed>("/admin/failed-messages", { days }) });
  const data = failed.data;
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        {[1, 7, 30].map((value) => (
          <FilterChip key={value} selected={days === value} onClick={() => setDays(value)}>
            최근 {value}일
          </FilterChip>
        ))}
      </div>
      {failed.error ? (
        <Notice tone="danger" className="mt-4">
          {errorText(failed.error)}
        </Notice>
      ) : null}
      {!data ? <Skeleton className="mt-4 h-64" /> : null}
      {data && data.total === 0 ? <EmptyState className="mt-6" icon={<MessageSquareWarning size={22} />} title={`최근 ${days}일 발송 실패가 없어요`} /> : null}
      {data && data.total > 0 ? (
        <>
          <Section title={`이유별 ${data.total}건`}>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
              {data.byReason.map((row) => (
                <li key={row.reason} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 text-text-primary">{row.reason}</span>
                  <span className="tabular-nums font-semibold text-text-primary">{row.count}건</span>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="최근 실패">
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
              {data.recent.map((row) => (
                <li key={row.id}>
                  <Link href={`/admin/academies/${row.academy.id}?tab=messages`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm hover:bg-surface-muted">
                    <span className="w-24 shrink-0 text-text-tertiary">{dateTime(row.createdAt)}</span>
                    <span className="font-semibold text-text-primary">{row.academy.name}</span>
                    <span className="text-text-secondary">{MESSAGE_KIND_LABEL[row.kind] ?? row.kind}</span>
                    <span className="text-text-secondary">
                      {row.studentName ?? "-"} · {maskPhone(row.recipientPhone)}
                    </span>
                    <span className="w-full text-xs text-danger">
                      {row.friendly} · 원문: {row.error ?? "-"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </>
      ) : null}
    </>
  );
}
