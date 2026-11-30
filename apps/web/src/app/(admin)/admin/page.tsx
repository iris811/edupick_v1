"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronRight, Inbox, MessageSquareWarning } from "lucide-react";
import { AdminTitle, StatCard } from "@/components/admin/AdminShell";
import { StatusBadge } from "@/components/ui/Badge";
import { Notice } from "@/components/ui/Feedback";
import { EmptyState, Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { ago, errorText, MESSAGE_KIND_LABEL, SUPPORT_CATEGORY_LABEL, SUPPORT_STATUS_LABEL, SUPPORT_STATUS_TONE, type SupportCategory, type SupportStatus, won } from "@/lib/admin";

interface Overview {
  month: string;
  includeTest: boolean;
  academies: { total: number; real: number; test: number; new7d: number; active7d: number };
  students: number;
  invoices: { count: number; paid: number; paidAmount: number; unpaidAmount: number };
  messages7d: { sent: number; failed: number; failRate: number | null };
  requests: { open: number; recent: Array<{ id: string; category: SupportCategory; content: string; status: SupportStatus; createdAt: string; academy: { id: string; name: string } }> };
  errors: { last24h: number; open: number; recent: Array<{ id: string; source: string; route: string; message: string; count: number; lastSeenAt: string }> };
  recentFailed: Array<{ id: string; kind: string; friendly: string; createdAt: string; academy: { id: string; name: string } }>;
  newAcademies: Array<{ id: string; name: string; ownerTitle: string | null; ownerName: string | null; ownerEmail: string | null; bizNo: string | null; bizStatus: string | null; createdAt: string; students: number; messages: number }>;
}

const pct = (value: number | null) => (value == null ? "–" : `${(value * 100).toFixed(value < 0.1 ? 1 : 0)}%`);

/** 운영 현황: 숫자 한눈에, 그리고 지금 손볼 것(요청·오류·발송 실패) */
export default function AdminOverviewPage() {
  const overview = useQuery({ queryKey: ["admin-overview"], queryFn: () => api.get<Overview>("/admin/overview"), refetchInterval: 60_000 });
  const data = overview.data;

  return (
    <>
      <AdminTitle
        title="현황"
        description={
          data?.includeTest
            ? "아직 실제 학원이 없어서 체험(데모)·테스트 학원까지 셌어요. 실제 학원이 생기면 자동으로 빠져요. 1분마다 새로 고쳐요."
            : "테스트·체험 학원은 빼고 셌어요. 1분마다 새로 고쳐요."
        }
      />
      {overview.error ? (
        <Notice tone="danger" className="mt-4">
          {errorText(overview.error)}
        </Notice>
      ) : null}
      {!data ? (
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="학원" value={`${data.academies.total}곳`} sub={data.includeTest ? `실제 학원 ${data.academies.real} · 체험·테스트 ${data.academies.test}` : `최근 7일 새 학원 ${data.academies.new7d} · 테스트 ${data.academies.test}`} href="/admin/academies" />
            <StatCard label="최근 7일 쓴 학원" value={`${data.academies.active7d}곳`} sub="메시지를 보낸 학원" />
            <StatCard label="재원생" value={`${data.students.toLocaleString("ko-KR")}명`} />
            <StatCard label={`${Number(data.month.slice(5))}월 청구`} value={`${data.invoices.count}건`} sub={`완납 ${data.invoices.paid}건 · ${won(data.invoices.paidAmount)}`} />
            <StatCard label="미납·입금 확인 대기" value={won(data.invoices.unpaidAmount)} />
            <StatCard
              label="7일 발송 실패"
              value={`${data.messages7d.failed}건`}
              sub={`성공 ${data.messages7d.sent}건 · 실패율 ${pct(data.messages7d.failRate)}`}
              tone={data.messages7d.failRate && data.messages7d.failRate > 0.05 ? "danger" : undefined}
              href="/admin/errors?tab=messages"
            />
            <StatCard label="처리할 요청" value={`${data.requests.open}건`} tone={data.requests.open ? "warning" : undefined} href="/admin/requests" />
            <StatCard label="해결 안 된 오류" value={`${data.errors.open}종류`} sub={`최근 24시간에 난 오류 ${data.errors.last24h}종류`} tone={data.errors.last24h ? "danger" : undefined} href="/admin/errors" />
          </div>

          {data.newAcademies.length ? (
            <Section title={`새 학원 확인 ${data.newAcademies.length}곳`}>
              <p className="mb-2 text-sm text-text-secondary">확인하면 학부모 발송 상한(하루 50건)이 풀려요. 학원을 열어 정보·첫 발송 내용을 보고 ‘확인하기’를 눌러 주세요.</p>
              <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
                {data.newAcademies.map((item) => (
                  <li key={item.id}>
                    <Link href={`/admin/academies/${item.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-3 text-sm hover:bg-surface-muted">
                      <span className="font-semibold text-text-primary">{item.name}</span>
                      <span className="text-text-secondary">
                        {item.ownerName ?? "-"}
                        {item.ownerTitle ? ` ${item.ownerTitle}` : ""} · {item.ownerEmail ?? ""}
                      </span>
                      <span className="text-text-tertiary">
                        원생 {item.students} · 발송 {item.messages} · 사업자 {item.bizNo ? (item.bizStatus === "01" ? "계속사업자" : item.bizStatus ?? "번호만") : "없음"}
                      </span>
                      <span className="ml-auto text-xs text-text-tertiary">{ago(item.createdAt)} 가입</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <div className="grid gap-x-6 lg:grid-cols-2">
            <Section title="처리할 요청(오래된 순)" action={<MoreLink href="/admin/requests" />}>
              {data.requests.recent.length === 0 ? (
                <EmptyState icon={<Inbox size={22} />} title="처리할 요청이 없어요" description="학원이 ‘운영팀에 요청하기’로 보낸 글이 여기에 와요." />
              ) : (
                <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
                  {data.requests.recent.map((request) => (
                    <li key={request.id}>
                      <Link href={`/admin/requests?id=${request.id}`} className="block px-4 py-3 hover:bg-surface-muted">
                        <span className="flex items-center gap-2 text-sm">
                          <StatusBadge tone={SUPPORT_STATUS_TONE[request.status]}>{SUPPORT_STATUS_LABEL[request.status]}</StatusBadge>
                          <span className="font-semibold text-text-primary">{request.academy.name}</span>
                          <span className="text-text-tertiary">{SUPPORT_CATEGORY_LABEL[request.category]} · {ago(request.createdAt)}</span>
                        </span>
                        <span className="mt-1 block truncate text-sm text-text-secondary">{request.content}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="해결 안 된 오류" action={<MoreLink href="/admin/errors" />}>
              {data.errors.recent.length === 0 ? (
                <EmptyState icon={<AlertTriangle size={22} />} title="해결 안 된 오류가 없어요" description="서버 오류(5xx)와 화면 오류가 종류별로 모여요." />
              ) : (
                <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
                  {data.errors.recent.map((error) => (
                    <li key={error.id}>
                      <Link href={`/admin/errors?id=${error.id}`} className="block px-4 py-3 hover:bg-surface-muted">
                        <span className="flex items-center gap-2 text-sm">
                          <StatusBadge tone={error.source === "api" ? "danger" : "warning"}>{error.source === "api" ? "서버" : "화면"}</StatusBadge>
                          <span className="truncate font-mono text-xs text-text-secondary">{error.route}</span>
                          <span className="ml-auto shrink-0 text-xs text-text-tertiary">{error.count}번 · {ago(error.lastSeenAt)}</span>
                        </span>
                        <span className="mt-1 block truncate text-sm text-text-primary">{error.message}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>

          <Section title="최근 발송 실패" action={<MoreLink href="/admin/errors?tab=messages" />}>
            {data.recentFailed.length === 0 ? (
              <EmptyState icon={<MessageSquareWarning size={22} />} title="최근 7일 발송 실패가 없어요" />
            ) : (
              <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
                {data.recentFailed.map((row) => (
                  <li key={row.id}>
                    <Link href={`/admin/academies/${row.academy.id}?tab=messages`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-surface-muted">
                      <span className="w-28 shrink-0 truncate font-semibold text-text-primary">{row.academy.name}</span>
                      <span className="shrink-0 text-text-tertiary">{MESSAGE_KIND_LABEL[row.kind] ?? row.kind}</span>
                      <span className="min-w-0 flex-1 truncate text-text-secondary">{row.friendly}</span>
                      <span className="shrink-0 text-xs text-text-tertiary">{ago(row.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </>
  );
}

function MoreLink({ href }: { href: string }) {
  return (
    <Link href={href} className="inline-flex items-center text-sm font-medium text-primary">
      모두 보기 <ChevronRight size={16} />
    </Link>
  );
}
