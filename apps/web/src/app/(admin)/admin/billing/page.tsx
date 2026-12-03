"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ReceiptText } from "lucide-react";
import { AdminTitle, StatCard } from "@/components/admin/AdminShell";
import { type AdminPlatformInvoice, PlatformInvoiceRow } from "@/components/admin/PlatformInvoiceRow";
import { Button } from "@/components/ui/Button";
import { Notice, SegmentedTabs } from "@/components/ui/Feedback";
import { EmptyState, Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { errorText, won } from "@/lib/admin";
import { PLANS } from "@/lib/plans";

interface Overview {
  month: string;
  bank: { name: string; account: string; holder: string | null } | null;
  prices: Record<"BASIC" | "PLUS", number>;
  subscriptions: Partial<Record<"TRIAL" | "ACTIVE" | "PAST_DUE" | "CANCELED", number>>;
  thisMonth: { billed: number; paid: number };
  untaxed: number;
  invoices: AdminPlatformInvoice[];
}

type Filter = "open" | "paid" | "all";

/** 학원 → 에듀픽 이용료: 입금 알림부터 확인, 미납, 세금계산서 */
export default function AdminBillingPage() {
  const [filter, setFilter] = useState<Filter>("open");
  const [done, setDone] = useState<string | null>(null);
  const query = useQuery({ queryKey: ["admin-billing", filter], queryFn: () => api.get<Overview>("/admin/billing", { filter }) });
  const run = useMutation({
    mutationFn: () => api.post<{ subscriptions: number; created: number; overdueNotified: number; downgraded: number }>("/admin/billing/run", {}),
    onSuccess: (result) => {
      setDone(`이용료 작업: 구독 ${result.subscriptions}곳 · 새 청구서 ${result.created}건 · 미납 안내 ${result.overdueNotified}건 · 요금제 내림 ${result.downgraded}건`);
      void query.refetch();
    },
  });
  const data = query.data;
  const subs = data?.subscriptions ?? {};
  const reported = data?.invoices.filter((invoice) => invoice.status === "REPORTED").length ?? 0;

  return (
    <>
      <AdminTitle
        title="이용료"
        description={`학원이 에듀픽에 내는 월 이용료예요(학부모 수강료와 별개). 요금: ${PLANS.BASIC.label} ${won(data?.prices.BASIC ?? 0)} · ${PLANS.PLUS.label} ${won(data?.prices.PLUS ?? 0)}(공급가). 매일 오전 9시에 청구서를 만들고 미납을 처리해요.`}
        action={
          <Button size="sm" variant="outline" disabled={run.isPending} onClick={() => run.mutate()}>
            {run.isPending ? "도는 중…" : "지금 한 번 돌리기"}
          </Button>
        }
      />
      {done ? (
        <Notice tone="success" className="mt-3" onClose={() => setDone(null)}>
          {done}
        </Notice>
      ) : null}
      {run.error ? <Notice tone="danger" className="mt-3">{errorText(run.error)}</Notice> : null}
      {data && !data.bank ? (
        <Notice tone="warning" className="mt-3">
          에듀픽 입금 계좌가 없어요. 학원 화면에 ‘계좌 준비 중’으로 보여요. api 환경 변수 PLATFORM_BANK_NAME·PLATFORM_BANK_ACCOUNT·PLATFORM_BANK_HOLDER를 넣어 주세요.
        </Notice>
      ) : null}

      {query.isLoading ? (
        <Skeleton className="mt-4 h-28" />
      ) : data ? (
        <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-5">
          <StatCard label="무료 체험" value={`${subs.TRIAL ?? 0}곳`} />
          <StatCard label="이용 중" value={`${subs.ACTIVE ?? 0}곳`} />
          <StatCard label="미납" value={`${subs.PAST_DUE ?? 0}곳`} tone={subs.PAST_DUE ? "danger" : undefined} />
          <StatCard label={`${data.month} 청구`} value={won(data.thisMonth.billed)} sub={`입금 ${won(data.thisMonth.paid)}`} />
          <StatCard label="계산서 발행 전" value={`${data.untaxed}건`} tone={data.untaxed ? "warning" : undefined} sub={`해지 ${subs.CANCELED ?? 0}곳`} />
        </div>
      ) : null}

      <div className="mt-5 max-w-md">
        <SegmentedTabs
          ariaLabel="청구서 상태"
          value={filter}
          onChange={setFilter}
          items={[
            { value: "open", label: reported ? `확인할 것 · 입금 알림 ${reported}` : "확인할 것", count: filter === "open" ? data?.invoices.length : undefined },
            { value: "paid", label: "입금·면제" },
            { value: "all", label: "전체" },
          ]}
        />
      </div>

      <Section title="청구서">
        {query.error ? (
          <Notice tone="danger">{errorText(query.error)}</Notice>
        ) : !data ? null : data.invoices.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
            {data.invoices.map((invoice) => (
              <PlatformInvoiceRow
                key={invoice.id}
                invoice={invoice}
                onChanged={(text) => {
                  setDone(text);
                  void query.refetch();
                }}
              />
            ))}
          </ul>
        ) : (
          <EmptyState icon={<ReceiptText size={22} />} title={filter === "open" ? "확인할 이용료가 없어요" : "청구서가 없어요"} />
        )}
      </Section>
    </>
  );
}
