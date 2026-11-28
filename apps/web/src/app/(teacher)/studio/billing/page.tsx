"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Check, ChevronLeft, ChevronRight, Copy, Landmark, MoreHorizontal, ReceiptText, Send, Timer } from "lucide-react";
import { AutoRemindSheet, describeAutoRemind } from "@/components/teacher/AutoRemindSheet";
import { BankAccountSheet } from "@/components/teacher/BankAccountSheet";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { type BadgeTone, StatusBadge } from "@/components/ui/Badge";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmSheet, Notice, SegmentedTabs, Sheet } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { EmptyState, Section, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import {
  currentMonth,
  type Invoice,
  type InvoiceBoard,
  type InvoiceStatus,
  monthLabel,
  type SendResult,
  shiftMonth,
  shortDate,
  type StudioAcademy,
  won,
} from "@/lib/studio";

const statusMeta: Record<InvoiceStatus, { label: string; tone: BadgeTone }> = {
  UNPAID: { label: "미납", tone: "danger" },
  REPORTED: { label: "입금 알림", tone: "warning" },
  PAID: { label: "완납", tone: "success" },
  CANCELLED: { label: "취소", tone: "neutral" },
};

type Tab = "REPORTED" | "UNPAID" | "PAID" | "ALL";
type Pending =
  | { kind: "send"; ids: string[] }
  | { kind: "remind"; ids: string[] }
  | { kind: "cancel"; invoice: Invoice }
  | null;

function invoiceMeta(invoice: Invoice) {
  if (invoice.status === "REPORTED") {
    return `입금자 ${invoice.depositorName ?? "-"} · ${shortDate(invoice.reportedAt)} 알림`;
  }
  if (invoice.status === "PAID") return `${shortDate(invoice.paidAt)} 입금 확인`;
  const parts = [invoice.student.class?.name ?? "반 미지정"];
  parts.push(invoice.sentAt ? `${shortDate(invoice.sentAt)} 안내` : "아직 안 보냄");
  if (invoice.remindCount > 0) parts.push(invoice.autoRemindCount > 0 ? `독촉 ${invoice.remindCount}회(자동 ${invoice.autoRemindCount})` : `독촉 ${invoice.remindCount}회`);
  return parts.join(" · ");
}

function InvoiceRow({
  invoice,
  busy,
  onPrimary,
  onMore,
}: {
  invoice: Invoice;
  busy: boolean;
  onPrimary: () => void;
  onMore: () => void;
}) {
  const meta = statusMeta[invoice.status];
  // 줄마다 다음 행동은 하나만: 입금 알림 → 입금 확인, 미납 → 독촉(안 보냈으면 보내기)
  const primary =
    invoice.status === "REPORTED"
      ? { label: "입금 확인", variant: "primary" as const }
      : invoice.status === "UNPAID"
        ? { label: invoice.sentAt ? "독촉" : "보내기", variant: "secondary" as const }
        : null;

  return (
    <li className="rounded-2xl bg-surface py-3 pl-4 pr-2 shadow-card">
      <div className="flex items-center gap-2 pr-2">
        <p className="min-w-0 truncate text-[15px] font-semibold text-text-primary">{invoice.student.name}</p>
        <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
        <p className="ml-auto shrink-0 text-[15px] font-semibold tabular-nums text-text-primary">{won(invoice.amount)}</p>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-sm text-text-tertiary">{invoiceMeta(invoice)}</p>
        {primary ? (
          <Button size="sm" variant={primary.variant} disabled={busy} onClick={onPrimary}>
            {primary.label}
          </Button>
        ) : null}
        <IconButton aria-label={`${invoice.student.name} 더보기`} onClick={onMore}>
          <MoreHorizontal size={20} />
        </IconButton>
      </div>
    </li>
  );
}

function InvoiceActionsSheet({
  invoice,
  onClose,
  onUpdate,
  onCancel,
}: {
  invoice: Invoice | null;
  onClose: () => void;
  onUpdate: (status: InvoiceStatus) => void;
  onCancel: () => void;
}) {
  const [copied, setCopied] = useState(false);
  if (!invoice) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invoice.payUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // 복사가 막힌 브라우저: 아래 입력칸에서 직접 복사
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${invoice.student.name} · ${won(invoice.amount)}`}
      description={invoiceMeta(invoice)}
    >
      <div className="space-y-4">
        <Field label="결제 안내 링크" hint="문자 대신 카카오톡 등으로 직접 보낼 때 쓰세요.">
          <div className="flex gap-2">
            <Input readOnly value={invoice.payUrl} onFocus={(e) => e.currentTarget.select()} className="text-sm" />
            <Button variant="outline" onClick={copy} aria-label="링크 복사">
              {copied ? <Check size={16} /> : <Copy size={16} />}
            </Button>
          </div>
        </Field>
        <div className="grid gap-2">
          {invoice.status === "UNPAID" ? (
            <Button variant="outline" onClick={() => onUpdate("PAID")}>
              현금 등으로 받았어요 (완납 처리)
            </Button>
          ) : null}
          {invoice.status === "PAID" || invoice.status === "REPORTED" || invoice.status === "CANCELLED" ? (
            <Button variant="outline" onClick={() => onUpdate("UNPAID")}>
              미납으로 되돌리기
            </Button>
          ) : null}
          {invoice.status === "UNPAID" ? (
            <Button variant="ghost" className="text-danger" onClick={onCancel}>
              이 청구 취소하기
            </Button>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}

function BillingBoard({ academy }: { academy: StudioAcademy }) {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(currentMonth());
  const [tab, setTab] = useState<Tab | null>(null);
  // 납부기한 기본값은 매달 10일. 자동 독촉은 기한이 있는 청구서에만 간다
  const [dueDate, setDueDate] = useState(`${currentMonth()}-10`);
  const [bankOpen, setBankOpen] = useState(false);
  const [autoOpen, setAutoOpen] = useState(false);
  const [billOpen, setBillOpen] = useState(false);
  const [moreFor, setMoreFor] = useState<Invoice | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [result, setResult] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const queryKey = ["studio-invoices", academy.id, month];

  const board = useQuery({
    queryKey,
    queryFn: () => api.get<InvoiceBoard>(`/studio/academies/${academy.id}/invoices`, { month }),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["studio-invoices", academy.id] });
  const onError = (error: unknown) =>
    setResult({ tone: "danger", text: error instanceof Error ? error.message : "요청에 실패했어요." });

  const describeSend = (label: string, sent: SendResult) => {
    const parts = [`${sent.sent}명에게 ${label} 보냈어요`];
    if (sent.failed.length) parts.push(`실패 ${sent.failed.length}건`);
    if (sent.skipped.length) parts.push(`제외 ${sent.skipped.length}건`);
    return parts.join(" · ");
  };

  const generate = useMutation({
    mutationFn: (send: boolean) =>
      api.post<{ created: number; alreadyExists: number; skippedNoFee: string[]; send: SendResult | null }>(
        `/studio/academies/${academy.id}/invoices/generate`,
        { month, dueDate: dueDate || undefined, send }
      ),
    onSuccess: (data) => {
      const parts = data.send ? [describeSend("청구 안내를", data.send)] : [`청구서 ${data.created}건을 만들었어요`];
      if (data.skippedNoFee.length) parts.push(`수강료가 없어 빠짐: ${data.skippedNoFee.join(", ")}`);
      setResult({ tone: data.send?.failed.length ? "danger" : "success", text: parts.join(" · ") });
      setBillOpen(false);
      setTab("UNPAID");
      refresh();
    },
    onError,
  });

  const send = useMutation({
    mutationFn: ({ ids, mode }: { ids: string[]; mode: "send" | "remind" }) =>
      api.post<SendResult>(`/studio/invoices/${mode}`, { invoiceIds: ids }).then((sent) => ({ sent, mode })),
    onSuccess: ({ sent, mode }) => {
      setResult({ tone: sent.failed.length ? "danger" : "success", text: describeSend(mode === "send" ? "청구 안내를" : "독촉을", sent) });
      setPending(null);
      refresh();
    },
    onError,
  });

  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: InvoiceStatus }) => api.patch(`/studio/invoices/${id}`, { status }),
    onSuccess: () => {
      setMoreFor(null);
      setPending(null);
      refresh();
    },
    onError,
  });

  const data = board.data;
  const invoices = data?.invoices ?? [];
  const summary = data?.summary;
  const hasBank = data?.academy.hasBankAccount ?? academy.hasBankAccount;
  const busy = generate.isPending || send.isPending || update.isPending;

  const reported = invoices.filter((invoice) => invoice.status === "REPORTED");
  const unpaid = invoices.filter((invoice) => invoice.status === "UNPAID");
  const paid = invoices.filter((invoice) => invoice.status === "PAID");
  const unsent = unpaid.filter((invoice) => !invoice.sentAt);
  const remindable = unpaid.filter((invoice) => invoice.sentAt);
  const notBilled = data?.notBilled ?? [];
  // 수강료가 없는 원생은 청구서가 만들어지지 않으므로 ‘보내기’ 대상에서 뺀다
  const billable = notBilled.filter((student) => student.fee != null);

  const activeTab: Tab = tab ?? (reported.length > 0 ? "REPORTED" : unpaid.length > 0 ? "UNPAID" : "ALL");
  const visible =
    activeTab === "ALL" ? invoices : invoices.filter((invoice) => invoice.status === activeTab);
  const paidRatio = summary && summary.totalAmount > 0 ? summary.paidAmount / summary.totalAmount : 0;

  // 화면의 할 일 하나
  let primaryAction: { label: string; onClick: () => void } | null = null;
  if (!hasBank) primaryAction = { label: "입금 계좌 먼저 등록하기", onClick: () => setBankOpen(true) };
  else if (billable.length > 0) primaryAction = { label: `${monthLabel(month)} 청구서 보내기 (${billable.length}명)`, onClick: () => setBillOpen(true) };
  else if (unsent.length > 0) primaryAction = { label: `안 보낸 청구 ${unsent.length}건 보내기`, onClick: () => setPending({ kind: "send", ids: unsent.map((i) => i.id) }) };
  else if (remindable.length > 0) primaryAction = { label: `미납 ${remindable.length}명에게 독촉 보내기`, onClick: () => setPending({ kind: "remind", ids: remindable.map((i) => i.id) }) };

  return (
    <>
      <div className="mt-4 flex items-center justify-between">
        <IconButton aria-label="이전 달" onClick={() => { const next = shiftMonth(month, -1); setMonth(next); setDueDate(`${next}-10`); setTab(null); setResult(null); }}>
          <ChevronLeft size={20} />
        </IconButton>
        <p className="text-base font-bold text-text-primary">{monthLabel(month)}</p>
        <IconButton aria-label="다음 달" onClick={() => { const next = shiftMonth(month, 1); setMonth(next); setDueDate(`${next}-10`); setTab(null); setResult(null); }}>
          <ChevronRight size={20} />
        </IconButton>
      </div>

      {board.isLoading ? (
        <Skeleton className="mt-2 h-36" />
      ) : (
        <Card className="mt-2">
          <p className="text-sm text-text-secondary">아직 받을 돈</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-text-primary">{won(summary?.outstandingAmount ?? 0)}</p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-background" aria-hidden="true">
            <div className="h-full rounded-full bg-success" style={{ width: `${Math.round(paidRatio * 100)}%` }} />
          </div>
          <p className="mt-2 text-sm text-text-secondary">
            {summary?.count ?? 0}건 중 <span className="font-semibold text-success">{summary?.paidCount ?? 0}건 완납</span>
            {summary && summary.paidAmount > 0 ? ` · 받은 돈 ${won(summary.paidAmount)}` : ""}
          </p>
        </Card>
      )}

      {!hasBank ? (
        <Notice tone="warning" className="mt-3">
          청구 안내를 보내려면 입금 계좌가 필요해요. 학부모 결제 안내 페이지에 이 계좌가 보여요.
        </Notice>
      ) : (
        <button
          type="button"
          onClick={() => setBankOpen(true)}
          className="mt-3 flex min-h-12 w-full items-center gap-2 rounded-xl px-1 text-left text-sm text-text-secondary hover:text-text-primary"
        >
          <Landmark size={16} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">
            입금 계좌 {academy.bankName} {academy.bankAccount} ({academy.bankHolder})
          </span>
          <span className="shrink-0 font-medium text-primary">변경</span>
        </button>
      )}
      <button
        type="button"
        onClick={() => setAutoOpen(true)}
        className="flex min-h-12 w-full items-center gap-2 rounded-xl px-1 text-left text-sm text-text-secondary hover:text-text-primary"
      >
        <Timer size={16} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          자동 독촉{" "}
          <span className={academy.autoRemindEnabled ? "font-medium text-success" : ""}>{describeAutoRemind(academy)}</span>
        </span>
        <span className="shrink-0 font-medium text-primary">{academy.autoRemindEnabled ? "변경" : "켜기"}</span>
      </button>

      {result ? (
        <Notice tone={result.tone} className="mt-3" onClose={() => setResult(null)}>
          {result.text}
        </Notice>
      ) : null}

      {notBilled.length > 0 && hasBank ? (
        <Section title={`아직 청구하지 않은 원생 ${notBilled.length}명`}>
          <Card padding="sm">
            <p className="text-sm leading-6 text-text-secondary">
              {notBilled.slice(0, 8).map((student) => student.name).join(", ")}
              {notBilled.length > 8 ? ` 외 ${notBilled.length - 8}명` : ""}
            </p>
            {notBilled.some((student) => student.fee == null) ? (
              <p className="mt-2 text-xs text-warning">수강료가 없는 원생은 빠져요. 원생 화면에서 수강료를 넣어 주세요.</p>
            ) : null}
          </Card>
        </Section>
      ) : null}

      {invoices.length > 0 ? (
        <Section>
          <SegmentedTabs<Tab>
            ariaLabel="청구 상태"
            value={activeTab}
            onChange={setTab}
            items={[
              { value: "REPORTED", label: "입금 알림", count: reported.length },
              { value: "UNPAID", label: "미납", count: unpaid.length },
              { value: "PAID", label: "완납", count: paid.length },
              { value: "ALL", label: "전체", count: invoices.length },
            ]}
          />
          {activeTab === "REPORTED" && reported.length > 0 ? (
            <p className="mt-3 px-1 text-sm text-text-secondary">통장에 들어온 것을 확인하고 ‘입금 확인’을 눌러 주세요.</p>
          ) : null}
          <ul className="mt-3 space-y-2">
            {visible.map((invoice) => (
              <InvoiceRow
                key={invoice.id}
                invoice={invoice}
                busy={busy}
                onMore={() => setMoreFor(invoice)}
                onPrimary={() =>
                  invoice.status === "REPORTED"
                    ? update.mutate({ id: invoice.id, status: "PAID" })
                    : send.mutate({ ids: [invoice.id], mode: invoice.sentAt ? "remind" : "send" })
                }
              />
            ))}
          </ul>
          {visible.length === 0 ? (
            <p className="py-8 text-center text-sm text-text-tertiary">
              {activeTab === "REPORTED" ? "새 입금 알림이 없어요." : activeTab === "UNPAID" ? "미납이 없어요." : "해당하는 청구가 없어요."}
            </p>
          ) : null}
        </Section>
      ) : !board.isLoading && notBilled.length === 0 ? (
        <EmptyState
          className="mt-6"
          icon={<ReceiptText size={22} />}
          title="청구할 원생이 없어요"
          description="원생을 먼저 등록하면 이달 청구서를 한 번에 보낼 수 있어요."
          action={<ButtonLink href="/studio/roster">원생 등록하기</ButtonLink>}
        />
      ) : null}

      {summary && summary.count > 0 && summary.paidCount === summary.count && notBilled.length === 0 ? (
        <Notice tone="success" className="mt-4">
          {monthLabel(month)} 수강료를 모두 받았어요.
        </Notice>
      ) : null}

      {primaryAction ? (
        <>
          <div className="h-24" aria-hidden="true" />
          <StickyActionBar>
            <Button size="lg" className="w-full" disabled={busy} onClick={primaryAction.onClick}>
              {!hasBank ? <Landmark size={18} /> : remindable.length > 0 && billable.length === 0 && unsent.length === 0 ? <BellRing size={18} /> : <Send size={18} />}
              {primaryAction.label}
            </Button>
          </StickyActionBar>
        </>
      ) : null}

      <BankAccountSheet key={`${academy.id}-${bankOpen}`} academy={academy} open={bankOpen} onClose={() => setBankOpen(false)} />
      <AutoRemindSheet key={`auto-${academy.id}-${autoOpen}`} academy={academy} open={autoOpen} onClose={() => setAutoOpen(false)} />

      <Sheet
        open={billOpen}
        onClose={() => setBillOpen(false)}
        title={`${monthLabel(month)} 청구서 보내기`}
        description={`재원생 ${billable.length}명의 학부모에게 수강료 안내를 보내요. 학부모는 문자 링크에서 계좌를 확인하고 ‘입금했어요’를 누를 수 있어요.`}
      >
        <div className="space-y-4">
          <Field label="납부기한" optional hint="안내 문자에 함께 적혀요. 자동 독촉은 납부기한이 있는 청구서에만 가요.">
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
          <Button size="lg" className="w-full" disabled={busy} onClick={() => generate.mutate(true)}>
            <Send size={18} /> {billable.length}명에게 보내기
          </Button>
          <Button variant="ghost" className="w-full" disabled={busy} onClick={() => generate.mutate(false)}>
            청구서만 만들고 나중에 보내기
          </Button>
        </div>
      </Sheet>

      <ConfirmSheet
        open={pending?.kind === "send" || pending?.kind === "remind"}
        title={
          pending?.kind === "remind"
            ? `미납 ${pending.ids.length}명에게 독촉을 보낼까요?`
            : `${pending && pending.kind === "send" ? pending.ids.length : 0}명에게 청구 안내를 보낼까요?`
        }
        description={pending?.kind === "remind" ? "입금 알림을 보낸 학부모에게는 가지 않아요." : undefined}
        confirmLabel="보내기"
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={() => {
          if (pending?.kind === "send" || pending?.kind === "remind") send.mutate({ ids: pending.ids, mode: pending.kind });
        }}
      />
      <ConfirmSheet
        open={pending?.kind === "cancel"}
        tone="danger"
        title={`${pending?.kind === "cancel" ? pending.invoice.student.name : ""} 청구를 취소할까요?`}
        description="학부모의 결제 안내 링크도 더 이상 열리지 않아요. 나중에 미납으로 되돌릴 수 있어요."
        confirmLabel="청구 취소"
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={() => pending?.kind === "cancel" && update.mutate({ id: pending.invoice.id, status: "CANCELLED" })}
      />

      <InvoiceActionsSheet
        invoice={moreFor}
        onClose={() => setMoreFor(null)}
        onUpdate={(status) => moreFor && update.mutate({ id: moreFor.id, status })}
        onCancel={() => {
          if (moreFor) setPending({ kind: "cancel", invoice: moreFor });
          setMoreFor(null);
        }}
      />
    </>
  );
}

export default function StudioBillingPage() {
  return (
    <StudioPageShell title="수납" description="청구서를 보내고, 입금을 확인하고, 미납은 독촉해요.">
      {(academy) => <BillingBoard key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}
