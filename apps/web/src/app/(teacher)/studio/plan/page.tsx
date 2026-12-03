"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ReceiptText } from "lucide-react";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice, Sheet } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { EmptyState, Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { type AcademyPlan, PLANS } from "@/lib/plans";
import type { StudioAcademy } from "@/lib/studio";
import { won } from "@/lib/studio";
import {
  daysUntil,
  kstDay,
  PLATFORM_INVOICE_STATUS_LABEL,
  PLATFORM_INVOICE_STATUS_TONE,
  periodText,
  type StudioPlatformInvoice,
  type StudioSubscription,
  SUBSCRIPTION_STATUS_LABEL,
  useStudioSubscription,
} from "@/lib/subscription";
import { cn } from "@/lib/utils";

const errorText = (error: unknown) => (error instanceof Error ? error.message : "요청에 실패했어요.");

/** 학원 관리자·관리자: 지금 요금제와 에듀픽 이용료(체험·청구서·입금 계좌·입금했어요) */
export default function StudioPlanPage() {
  return (
    <StudioPageShell title="요금제·이용료" backHref="/studio/account" managerOnly>
      {(academy) => <PlanBody key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}

function PlanBody({ academy }: { academy: StudioAcademy }) {
  const query = useStudioSubscription(academy.id);
  const [reporting, setReporting] = useState<StudioPlatformInvoice | null>(null);

  if (query.isLoading) return <Skeleton className="mt-5 h-64" />;
  if (query.error) return <Notice tone="danger" className="mt-5">{errorText(query.error)}</Notice>;
  const data = query.data!;

  if (data.demo) {
    return (
      <Notice tone="info" className="mt-5">
        체험 학원이라 이용료가 없어요. 실제 학원을 등록하면 {data.pricing.trialDays}일 무료 체험 뒤 이용료가 청구돼요.
      </Notice>
    );
  }

  const unpaid = data.invoices.filter((invoice) => invoice.status === "UNPAID" || invoice.status === "REPORTED");

  return (
    <>
      {!data.contact.phone ? (
        <Notice tone="warning" className="mt-5">
          이용료 안내는 학원 관리자 휴대폰으로 카카오톡(안 되면 문자)으로 보내 드려요. 등록된 휴대폰 번호가 없어요.{" "}
          <Link href="/studio/account" className="font-semibold underline">
            계정에서 휴대폰 넣기
          </Link>
        </Notice>
      ) : null}
      <CurrentPlan data={data} />

      {unpaid.length ? (
        <Section title="낼 이용료">
          <div className="space-y-2">
            {unpaid.map((invoice) => (
              <InvoiceCard key={invoice.id} invoice={invoice} plan={data.plan} onReport={() => setReporting(invoice)} />
            ))}
          </div>
          <BankCard bank={data.bank} />
        </Section>
      ) : null}

      <PlanCompare academy={academy} data={data} />

      <Section title="이용료 기록">
        {data.invoices.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
            {data.invoices.map((invoice) => (
              <li key={invoice.id} className="flex items-center gap-3 px-4 py-3">
                <ReceiptText size={18} className="shrink-0 text-text-tertiary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold tabular-nums text-text-primary">{won(invoice.amount)}</span>
                  <span className="block text-sm text-text-secondary">
                    {PLANS[invoice.plan].label} · {periodText(invoice.periodStart, invoice.periodEnd)}
                    {invoice.taxInvoiceAt ? " · 세금계산서 발행" : ""}
                  </span>
                </span>
                <StatusBadge tone={invoice.overdue ? "danger" : PLATFORM_INVOICE_STATUS_TONE[invoice.status]}>
                  {invoice.overdue ? "납부일 지남" : PLATFORM_INVOICE_STATUS_LABEL[invoice.status]}
                </StatusBadge>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<ReceiptText size={22} />} title="아직 청구된 이용료가 없어요" description={data.nextCharge ? `첫 청구일은 ${kstDay(data.nextCharge.date)}이에요.` : undefined} />
        )}
      </Section>

      <Section title="알아 두세요">
        <ul className="list-disc space-y-1.5 rounded-2xl bg-surface py-4 pl-8 pr-4 text-sm leading-6 text-text-secondary shadow-card">
          <li>요금은 원생 수와 관계없는 월 정액이고, 표시 금액은 부가세 별도예요. 청구서에는 부가세 10%가 더해져요.</li>
          <li>
            청구일부터 {data.pricing.dueDays}일 안에 계좌로 보내 주세요. 납부일이 지나고 {data.pricing.graceDays}일 안에 입금이 확인되지 않으면 {PLANS.PLUS.label}는 {PLANS.BASIC.label}로 바뀌어요(노선·기록은 남고, 입금이 확인되면 다시 켜져요).
          </li>
          <li>요금제를 바꾸면 다음 청구부터 새 요금이 적용돼요(남은 기간을 나눠 계산하지 않아요).</li>
          <li>체험이 끝나기 3일 전, 청구할 때, 납부일이 지났을 때, 기능이 멈추기 전날에 학원 관리자 휴대폰으로 카카오톡(안 되면 문자)과 가입 이메일로 알려 드려요.</li>
          <li>세금계산서가 필요하면 ‘운영팀에 요청하기’로 사업자 정보를 보내 주세요.</li>
          <li>
            해지·환불 기준은{" "}
            <Link href="/pricing" className="underline">
              요금 안내
            </Link>
            에 있어요.
          </li>
        </ul>
      </Section>

      {reporting ? <ReportSheet invoice={reporting} academyId={academy.id} onClose={() => setReporting(null)} /> : null}
    </>
  );
}

function CurrentPlan({ data }: { data: StudioSubscription }) {
  const sub = data.subscription!;
  const trialLeft = daysUntil(sub.trialEndsAt);
  const lastTrialDay = new Date(new Date(sub.trialEndsAt).getTime() - 1).toISOString();
  return (
    <Card className="mt-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-text-secondary">지금 요금제</p>
          <p className="mt-0.5 text-xl font-bold text-text-primary">{PLANS[data.plan].label}</p>
          <p className="mt-0.5 text-sm text-text-secondary">{PLANS[data.plan].summary}</p>
        </div>
        <StatusBadge tone={sub.status === "PAST_DUE" ? "danger" : sub.status === "TRIAL" ? "info" : sub.status === "CANCELED" ? "neutral" : "success"}>
          {SUBSCRIPTION_STATUS_LABEL[sub.status]}
        </StatusBadge>
      </div>
      <dl className="mt-4 space-y-1.5 border-t border-line pt-3 text-sm">
        {sub.status === "TRIAL" ? (
          <div className="flex justify-between gap-3">
            <dt className="text-text-secondary">무료 체험</dt>
            <dd className="font-semibold text-text-primary">
              {kstDay(lastTrialDay)}까지{trialLeft > 0 ? ` (${trialLeft}일 남음)` : ""}
            </dd>
          </div>
        ) : null}
        {data.nextCharge ? (
          <>
            <div className="flex justify-between gap-3">
              <dt className="text-text-secondary">{sub.status === "TRIAL" ? "첫 청구일" : "다음 청구일"}</dt>
              <dd className="font-semibold text-text-primary">{kstDay(data.nextCharge.date)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-text-secondary">청구 금액</dt>
              <dd className="text-right font-semibold tabular-nums text-text-primary">
                {data.nextCharge.total === 0 ? "무료" : won(data.nextCharge.total)}
                {data.nextCharge.total > 0 ? (
                  <span className="block text-xs font-normal text-text-tertiary">
                    공급가 {won(data.nextCharge.supply)} + 부가세 {won(data.nextCharge.vat)}
                  </span>
                ) : null}
              </dd>
            </div>
            {sub.hasCustomPrice ? <p className="text-xs text-text-tertiary">운영팀과 정한 학원 가격이 적용돼요.</p> : null}
          </>
        ) : (
          <p className="text-text-secondary">해지되어 더 청구되지 않아요. 다시 쓰려면 운영팀에 요청해 주세요.</p>
        )}
      </dl>
    </Card>
  );
}

function InvoiceCard({ invoice, plan, onReport }: { invoice: StudioPlatformInvoice; plan: AcademyPlan; onReport: () => void }) {
  return (
    <div className={cn("rounded-2xl px-4 py-4 shadow-card", invoice.overdue ? "bg-danger-soft" : "bg-surface")}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-2xl font-bold tabular-nums text-text-primary">{won(invoice.amount)}</p>
          <p className="mt-0.5 text-sm text-text-secondary">
            {PLANS[invoice.plan].label} · {periodText(invoice.periodStart, invoice.periodEnd)}
          </p>
        </div>
        <StatusBadge tone={invoice.overdue ? "danger" : PLATFORM_INVOICE_STATUS_TONE[invoice.status]}>
          {invoice.overdue ? "납부일 지남" : PLATFORM_INVOICE_STATUS_LABEL[invoice.status]}
        </StatusBadge>
      </div>
      <p className="mt-2 text-sm text-text-secondary">납부일 {kstDay(invoice.dueDate)}</p>
      {invoice.overdue && plan === "PLUS" && invoice.plan === "PLUS" ? (
        <p className="mt-1 text-sm font-semibold text-danger">
          {kstDay(invoice.downgradeOn)}까지 입금이 확인되지 않으면 {PLANS.BASIC.label}로 바뀌고 차량 기능이 잠겨요.
        </p>
      ) : null}
      {invoice.downgradedAt ? <p className="mt-1 text-sm font-semibold text-danger">미납으로 차량 기능이 잠겼어요. 입금이 확인되면 다시 켜져요.</p> : null}
      {invoice.status === "REPORTED" ? (
        <p className="mt-2 text-sm text-text-secondary">
          입금자명 ‘{invoice.depositorName}’으로 알렸어요. 운영팀이 통장을 확인하면 ‘입금 완료’로 바뀌어요.
        </p>
      ) : (
        <Button className="mt-3 w-full" onClick={onReport}>
          입금했어요
        </Button>
      )}
    </div>
  );
}

function BankCard({ bank }: { bank: StudioSubscription["bank"] }) {
  const [copied, setCopied] = useState(false);
  if (!bank) {
    return <Notice tone="info" className="mt-2">에듀픽 입금 계좌를 준비하고 있어요. 운영팀이 따로 안내드릴게요.</Notice>;
  }
  return (
    <div className="mt-2 flex items-center gap-3 rounded-2xl bg-surface px-4 py-3 shadow-card">
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-text-secondary">에듀픽 입금 계좌</span>
        <span className="block text-[15px] font-semibold tabular-nums text-text-primary">
          {bank.name} {bank.account}
        </span>
        {bank.holder ? <span className="block text-sm text-text-secondary">예금주 {bank.holder}</span> : null}
      </span>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          void navigator.clipboard?.writeText(bank.account.replace(/[^\d]/g, "")).then(() => setCopied(true));
        }}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "복사됨" : "복사"}
      </Button>
    </div>
  );
}

function ReportSheet({ invoice, academyId, onClose }: { invoice: StudioPlatformInvoice; academyId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const report = useMutation({
    mutationFn: () => api.post(`/studio/platform-invoices/${invoice.id}/report`, { depositorName: name.trim() }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["studio-subscription", academyId] });
      onClose();
    },
  });
  return (
    <Sheet open onClose={onClose} title="입금했어요" description={`${won(invoice.amount)} · ${periodText(invoice.periodStart, invoice.periodEnd)}`}>
      <Field label="입금자명" hint="통장에 찍힌 이름이에요. 운영팀이 이 이름으로 확인해요.">
        <Input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="예: 김원장 또는 학원 이름" autoFocus />
      </Field>
      {report.error ? <Notice tone="danger" className="mt-3">{errorText(report.error)}</Notice> : null}
      <Button size="lg" className="mt-4 w-full" disabled={!name.trim() || report.isPending} onClick={() => report.mutate()}>
        {report.isPending ? "알리는 중…" : "운영팀에 알리기"}
      </Button>
    </Sheet>
  );
}

/** 두 요금제 비교와 바꾸기 신청(운영팀 요청 ‘요금제’) */
function PlanCompare({ academy, data }: { academy: StudioAcademy; data: StudioSubscription }) {
  const [sent, setSent] = useState<AcademyPlan | null>(null);
  const apply = useMutation({
    mutationFn: (target: AcademyPlan) =>
      api.post(`/studio/academies/${academy.id}/support-requests`, {
        category: "PLAN",
        content: `${PLANS[target].label} 요금제로 바꾸고 싶어요. (지금: ${PLANS[data.plan].label})`,
      }),
    onSuccess: (_, target) => setSent(target),
  });
  return (
    <Section title="요금제">
      <div className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(PLANS) as AcademyPlan[]).map((plan) => {
          const current = plan === data.plan;
          return (
            <div key={plan} className={cn("rounded-2xl bg-surface px-4 py-4 shadow-card", current && "ring-2 ring-primary")}>
              <p className="flex items-center justify-between text-[15px] font-bold text-text-primary">
                {PLANS[plan].label}
                {current ? <StatusBadge tone="info">지금</StatusBadge> : null}
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">
                월 {won(data.pricing.plans[plan].supply)}
                <span className="ml-1 text-xs font-normal text-text-tertiary">부가세 별도</span>
              </p>
              <ul className="mt-2 space-y-1">
                {(plan === "PLUS" ? [`${PLANS.BASIC.label}의 모든 기능`, ...PLANS.PLUS.includes] : PLANS.BASIC.includes).map((item) => (
                  <li key={item} className="flex items-start gap-1.5 text-sm text-text-secondary">
                    <Check size={15} className="mt-0.5 shrink-0 text-success" /> {item}
                  </li>
                ))}
              </ul>
              {!current ? (
                sent === plan ? (
                  <Notice tone="success" className="mt-3">
                    신청했어요. 운영팀이 확인하고 바꿔 드려요.
                  </Notice>
                ) : (
                  <Button variant="outline" className="mt-3 w-full" disabled={apply.isPending} onClick={() => apply.mutate(plan)}>
                    {PLANS[plan].label}로 바꾸기 신청
                  </Button>
                )
              ) : null}
            </div>
          );
        })}
      </div>
      {apply.error ? <Notice tone="danger" className="mt-2">{errorText(apply.error)}</Notice> : null}
    </Section>
  );
}
