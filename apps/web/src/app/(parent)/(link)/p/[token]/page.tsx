"use client";

import { use, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bus, ChevronRight, FileText, Megaphone, Phone, Receipt, SearchX } from "lucide-react";
import { StatusBadge, type BadgeTone } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { FilterChip } from "@/components/ui/FilterChip";
import { EmptyState, Section, Skeleton } from "@/components/ui/Layout";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";

type InvoiceStatus = "UNPAID" | "REPORTED" | "PAID";

interface FamilyInvoice {
  id: string;
  billingMonth: string;
  title: string | null;
  amount: number;
  status: InvoiceStatus;
  dueDate: string | null;
  paidAt: string | null;
  payPath: string | null;
}

interface FamilyChild {
  id: string;
  name: string;
  className: string | null;
  status: "ACTIVE" | "PAUSED" | "LEFT";
  isLinkOwner: boolean;
  shuttlePath: string | null;
  invoices: FamilyInvoice[];
  certificateYears: number[];
}

interface Family {
  academy: { name: string; phone: string | null };
  children: FamilyChild[];
  notices: { id: string; title: string; content: string; className: string | null; createdAt: string }[];
}

const STATUS: Record<InvoiceStatus, { label: string; tone: BadgeTone }> = {
  UNPAID: { label: "납부 전", tone: "warning" },
  REPORTED: { label: "확인 중", tone: "info" },
  PAID: { label: "납부 완료", tone: "success" },
};
const CHILD_STATUS: Record<FamilyChild["status"], string | null> = { ACTIVE: null, PAUSED: "휴원", LEFT: "퇴원" };

const won = (amount: number) => `${amount.toLocaleString("ko-KR")}원`;
const monthLabel = (month: string) => `${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`;
const dayLabel = (iso: string) => new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(iso));
const shortDay = (iso: string) => new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(iso));

async function load(token: string): Promise<Family> {
  const res = await fetch(`${BASE_URL}/public/family/${encodeURIComponent(token)}`);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "불러오지 못했어요.");
  return body as Family;
}

function LinkRow({ href, icon, title, sub }: { href: string; icon: React.ReactNode; title: string; sub?: string }) {
  return (
    <a href={href} className="flex min-h-14 items-center gap-3 rounded-2xl bg-surface px-4 py-3 shadow-card hover:bg-surface-muted">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-text-primary">{title}</span>
        {sub ? <span className="block text-sm text-text-secondary">{sub}</span> : null}
      </span>
      <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
    </a>
  );
}

/**
 * 학부모 페이지(/p/[familyToken]): 로그인·앱 설치 없이 자녀별 납부 이력·공지·교육비 납입증명서.
 * 같은 학원에서 학부모 번호가 같은 형제를 함께 보여 준다. 결제 안내 화면에서 들어온다.
 */
export default function FamilyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const family = useQuery({ queryKey: ["public-family", token], queryFn: () => load(token), retry: false });
  const data = family.data;
  const [picked, setPicked] = useState<string | null>(null);
  const child = data ? (data.children.find((item) => item.id === picked) ?? data.children.find((item) => item.isLinkOwner) ?? data.children[0]) : null;
  const due = child ? child.invoices.filter((invoice) => invoice.status === "UNPAID") : [];
  const [showAll, setShowAll] = useState(false);
  const invoices = child ? (showAll ? child.invoices : child.invoices.slice(0, 6)) : [];

  return (
    <main id="main-content" className="mx-auto min-h-screen max-w-lg px-4 pb-12 pt-8">
      {family.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-32" />
          <Skeleton className="h-48" />
        </div>
      ) : null}
      {family.error ? (
        <EmptyState icon={<SearchX size={22} />} title="학부모 페이지를 찾을 수 없어요" description="링크가 바뀌었을 수 있어요. 학원에 문의해 주세요." />
      ) : null}

      {data && child ? (
        <>
          <p className="text-sm font-semibold text-text-secondary">{data.academy.name}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">
            {data.children.length > 1 ? "우리 아이들" : `${child.name}`} 학원 소식
          </h1>

          {data.children.length > 1 ? (
            <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="아이 고르기">
              {data.children.map((item) => (
                <FilterChip key={item.id} selected={item.id === child.id} onClick={() => { setPicked(item.id); setShowAll(false); }}>
                  {item.name}
                  {CHILD_STATUS[item.status] ? <span className="opacity-70">{CHILD_STATUS[item.status]}</span> : null}
                </FilterChip>
              ))}
            </div>
          ) : null}

          <Card className="mt-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-lg font-bold text-text-primary">{child.name}</p>
                <p className="text-sm text-text-secondary">{child.className ?? "반 정보 없음"}</p>
              </div>
              {CHILD_STATUS[child.status] ? <StatusBadge>{CHILD_STATUS[child.status]}</StatusBadge> : null}
            </div>
            {due.length > 0 ? (
              <div className="mt-3 space-y-2">
                {due.map((invoice) => (
                  <a
                    key={invoice.id}
                    href={invoice.payPath ?? undefined}
                    className="flex items-center justify-between gap-3 rounded-xl bg-warning-soft px-4 py-3 text-sm"
                  >
                    <span className="text-text-primary">
                      <b>{invoice.title ?? `${monthLabel(invoice.billingMonth)} 수강료`}</b> {won(invoice.amount)}
                      {invoice.dueDate ? <span className="block text-xs text-text-secondary">{shortDay(invoice.dueDate)}까지</span> : null}
                    </span>
                    <span className="shrink-0 font-semibold text-warning">납부하기</span>
                  </a>
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-xl bg-surface-muted px-4 py-3 text-sm text-text-secondary">지금 낼 수강료가 없어요.</p>
            )}
          </Card>

          {child.shuttlePath ? (
            <div className="mt-3">
              <LinkRow href={child.shuttlePath} icon={<Bus size={20} />} title="오늘 차량 승하차 보기" sub="탔을 때·내렸을 때는 카카오톡으로도 알려 드려요" />
            </div>
          ) : null}

          <Section title="납부 내역">
            {child.invoices.length === 0 ? (
              <EmptyState icon={<Receipt size={22} />} title="아직 납부 내역이 없어요" />
            ) : (
              <>
                <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
                  {invoices.map((invoice) => {
                    const status = STATUS[invoice.status];
                    const inner = (
                      <>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium text-text-primary">
                            {invoice.title ?? `${monthLabel(invoice.billingMonth)} 수강료`}
                          </span>
                          <span className="block text-sm tabular-nums text-text-secondary">
                            {won(invoice.amount)}
                            {invoice.paidAt ? ` · ${shortDay(invoice.paidAt)} 확인` : ""}
                          </span>
                        </span>
                        <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                      </>
                    );
                    return (
                      <li key={invoice.id}>
                        {invoice.payPath ? (
                          <a href={invoice.payPath} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-muted">
                            {inner}
                          </a>
                        ) : (
                          <div className="flex items-center gap-3 px-4 py-3">{inner}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {!showAll && child.invoices.length > invoices.length ? (
                  <button type="button" className="mt-2 w-full py-2 text-sm font-medium text-text-secondary" onClick={() => setShowAll(true)}>
                    {child.invoices.length - invoices.length}건 더 보기
                  </button>
                ) : null}
              </>
            )}
          </Section>

          <Section title="연말정산 · 교육비 납입증명서">
            {child.certificateYears.length ? (
              <div className="space-y-2">
                {child.certificateYears.map((year) => (
                  <LinkRow
                    key={year}
                    href={`/certificate?token=${encodeURIComponent(token)}&student=${child.id}&year=${year}`}
                    icon={<FileText size={20} />}
                    title={`${year}년 교육비 납입증명서`}
                    sub="인쇄하거나 PDF로 저장해 회사에 내세요"
                  />
                ))}
                <p className="px-1 text-xs leading-5 text-text-tertiary">
                  교육비 공제는 보통 초등학교 입학 전 아이의 학원·체육시설 수강료만 됩니다. 월 수강료만 넣었어요.
                </p>
              </div>
            ) : (
              <p className="rounded-2xl bg-surface px-4 py-4 text-sm text-text-secondary shadow-card">학원이 입금을 확인한 수강료가 생기면 여기서 받을 수 있어요.</p>
            )}
          </Section>

          <Section title="학원 공지">
            {data.notices.length === 0 ? (
              <EmptyState icon={<Megaphone size={22} />} title="최근 1년 동안 받은 공지가 없어요" />
            ) : (
              <ul className="space-y-2">
                {data.notices.map((notice) => (
                  <li key={notice.id}>
                    <details className="group rounded-2xl bg-surface px-4 py-3 shadow-card">
                      <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block text-[15px] font-semibold text-text-primary">{notice.title}</span>
                          <span className="block text-xs text-text-tertiary">
                            {dayLabel(notice.createdAt)}
                            {notice.className ? ` · ${notice.className}` : ""}
                          </span>
                        </span>
                        <ChevronRight size={18} className="mt-0.5 shrink-0 text-text-tertiary transition-transform group-open:rotate-90" />
                      </summary>
                      <p className="mt-3 whitespace-pre-line text-sm leading-6 text-text-secondary">{notice.content}</p>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {data.academy.phone ? (
            <a
              href={`tel:${data.academy.phone}`}
              className="mt-6 flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-medium text-text-secondary hover:bg-black/5"
            >
              <Phone size={16} /> 학원에 전화하기 {data.academy.phone}
            </a>
          ) : null}
          <p className="mt-4 text-center text-xs text-text-tertiary">
            이 링크는 가족만 보도록 다른 사람에게 보내지 마세요 · 에듀픽 ·{" "}
            <a href="/privacy" className="underline underline-offset-2 hover:text-text-secondary">개인정보처리방침</a>
          </p>
        </>
      ) : null}
    </main>
  );
}
