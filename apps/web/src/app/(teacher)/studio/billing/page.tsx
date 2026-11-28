"use client";

import { type ReactNode, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BellRing,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Landmark,
  MoreHorizontal,
  Percent,
  ReceiptText,
  RotateCw,
  Send,
  Timer,
} from "lucide-react";
import { AutoRemindSheet, describeAutoRemind } from "@/components/teacher/AutoRemindSheet";
import { BankAccountSheet } from "@/components/teacher/BankAccountSheet";
import { SiblingDiscountSheet } from "@/components/teacher/SiblingDiscountSheet";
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
  describeSiblingDiscount,
  type Invoice,
  type InvoiceBoard,
  type InvoicePreview,
  type InvoiceStatus,
  monthLabel,
  type SendResult,
  shiftMonth,
  shortDate,
  type StudioAcademy,
  won,
} from "@/lib/studio";
import { cn } from "@/lib/utils";

const statusMeta: Record<InvoiceStatus, { label: string; tone: BadgeTone }> = {
  UNPAID: { label: "미납", tone: "danger" },
  REPORTED: { label: "입금 알림", tone: "warning" },
  PAID: { label: "완납", tone: "success" },
  CANCELLED: { label: "취소", tone: "neutral" },
};

type Tab = "REPORTED" | "UNPAID" | "PAID" | "ALL";
type SendJob = { ids: string[]; mode: "send" | "remind" };
type Pending =
  | { kind: "send"; ids: string[] }
  | { kind: "remind"; ids: string[] }
  | { kind: "retry"; sendIds: string[]; remindIds: string[] }
  | { kind: "cancel"; invoice: Invoice }
  | { kind: "confirmMismatch"; invoice: Invoice }
  | null;

const toAmount = (value: string) => Number(value.replace(/[^\d]/g, ""));
const failedSend = (invoice: Invoice) => invoice.status === "UNPAID" && Boolean(invoice.lastSendFailedAt);

function invoiceMeta(invoice: Invoice) {
  if (failedSend(invoice)) return invoice.lastSendError ?? "보내지 못했어요";
  if (invoice.status === "REPORTED") {
    return `입금자 ${invoice.depositorName ?? "-"} · ${shortDate(invoice.reportedAt)} 알림`;
  }
  if (invoice.status === "PAID") return `${shortDate(invoice.paidAt)} 입금 확인`;
  const parts = [invoice.student.class?.name ?? "반 미지정"];
  parts.push(invoice.sentAt ? `${shortDate(invoice.sentAt)} 안내` : "아직 안 보냄");
  if (invoice.remindCount > 0) {
    parts.push(
      invoice.autoRemindCount > 0 ? `독촉 ${invoice.remindCount}회(자동 ${invoice.autoRemindCount})` : `독촉 ${invoice.remindCount}회`
    );
  }
  return parts.join(" · ");
}

function InvoiceRow({ invoice, busy, onPrimary, onMore }: { invoice: Invoice; busy: boolean; onPrimary: () => void; onMore: () => void }) {
  const meta = statusMeta[invoice.status];
  const failed = failedSend(invoice);
  // 줄마다 다음 행동은 하나만
  const primary = failed
    ? { label: "다시 보내기", variant: "danger" as const }
    : invoice.status === "REPORTED"
      ? { label: "입금 확인", variant: "primary" as const }
      : invoice.status === "UNPAID"
        ? { label: invoice.sentAt ? "독촉" : "보내기", variant: "secondary" as const }
        : null;

  return (
    <li className="rounded-2xl bg-surface py-3 pl-4 pr-2 shadow-card">
      <div className="flex items-center gap-2 pr-2">
        <p className="min-w-0 truncate text-[15px] font-semibold text-text-primary">{invoice.student.name}</p>
        {failed ? (
          <StatusBadge tone="danger">
            <AlertTriangle size={12} aria-hidden="true" /> 발송 실패
          </StatusBadge>
        ) : (
          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
        )}
        {invoice.depositorMismatch ? <StatusBadge tone="warning">이름 다름</StatusBadge> : null}
        <p className="ml-auto shrink-0 text-[15px] font-semibold tabular-nums text-text-primary">{won(invoice.amount)}</p>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <p className={cn("min-w-0 flex-1 truncate text-sm", failed ? "text-danger" : "text-text-tertiary")}>{invoiceMeta(invoice)}</p>
        {primary ? (
          <Button size="sm" variant={primary.variant} disabled={busy} onClick={onPrimary}>
            {primary.label}
          </Button>
        ) : null}
        <IconButton aria-label={`${invoice.student.name} 더보기`} onClick={onMore}>
          <MoreHorizontal size={20} />
        </IconButton>
      </div>
      {invoice.adjustmentNote ? <p className="mt-1 truncate pr-2 text-xs text-text-tertiary">{invoice.adjustmentNote}</p> : null}
    </li>
  );
}

function InvoiceActionsSheet({
  invoice,
  busy,
  onClose,
  onUpdate,
  onChangeAmount,
  onCancel,
}: {
  invoice: Invoice | null;
  busy: boolean;
  onClose: () => void;
  onUpdate: (status: InvoiceStatus) => void;
  onChangeAmount: (amount: number, note: string) => void;
  onCancel: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    setEditing(false);
    setAmount(invoice ? String(invoice.amount) : "");
    setNote("");
  }, [invoice]);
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
    <Sheet open onClose={onClose} title={`${invoice.student.name} · ${won(invoice.amount)}`} description={invoiceMeta(invoice)}>
      <div className="space-y-4">
        {invoice.adjustmentNote ? <Notice tone="info">{invoice.adjustmentNote}</Notice> : null}
        {invoice.status === "UNPAID" ? (
          editing ? (
            <Card padding="sm" className="space-y-3 bg-surface-muted shadow-none">
              <Field label="이번 달 금액(원)">
                <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
              <Field label="바꾼 이유" optional hint="학부모 결제 안내 페이지에 함께 보여요.">
                <Input value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} placeholder="예: 12월 보강 1회 차감" />
              </Field>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setEditing(false)}>
                  닫기
                </Button>
                <Button
                  className="flex-[1.4]"
                  disabled={busy || !toAmount(amount) || toAmount(amount) === invoice.amount}
                  onClick={() => onChangeAmount(toAmount(amount), note)}
                >
                  금액 저장
                </Button>
              </div>
              {invoice.sentAt ? <p className="text-xs text-text-tertiary">이미 보낸 안내의 링크를 열면 바뀐 금액이 보여요.</p> : null}
            </Card>
          ) : (
            <Button variant="outline" className="w-full" onClick={() => setEditing(true)}>
              이번 달 금액 바꾸기
            </Button>
          )
        ) : null}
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

/** 청구서 보내기 시트: 원생별 금액 미리보기(일할 계산·형제 할인 반영) + 이번 달만 금액 바꾸기 */
function BillSheet({
  academy,
  month,
  open,
  busy,
  dueDate,
  setDueDate,
  onClose,
  onGenerate,
}: {
  academy: StudioAcademy;
  month: string;
  open: boolean;
  busy: boolean;
  dueDate: string;
  setDueDate: (value: string) => void;
  onClose: () => void;
  onGenerate: (send: boolean, overrides: Array<{ studentId: string; amount: number }>) => void;
}) {
  const preview = useQuery({
    queryKey: ["studio-invoice-preview", academy.id, month],
    queryFn: () => api.get<InvoicePreview>(`/studio/academies/${academy.id}/invoices/preview`, { month }),
    enabled: open,
  });
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  useEffect(() => {
    if (!open) {
      setOverrides({});
      setEditingId(null);
    }
  }, [open]);

  const drafts = preview.data?.drafts ?? [];
  const overrideOf = (studentId: string) => {
    const raw = overrides[studentId];
    return raw !== undefined && toAmount(raw) > 0 ? toAmount(raw) : null;
  };
  const amountOf = (studentId: string, fallback: number) => overrideOf(studentId) ?? fallback;
  const total = drafts.reduce((sum, draft) => sum + amountOf(draft.studentId, draft.amount), 0);
  const overrideList = drafts
    .filter((draft) => overrideOf(draft.studentId) != null && overrideOf(draft.studentId) !== draft.amount)
    .map((draft) => ({ studentId: draft.studentId, amount: overrideOf(draft.studentId)! }));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`${monthLabel(month)} 청구서 보내기`}
      description="금액을 확인하고 보내세요. 학부모는 문자 링크에서 계좌를 확인하고 ‘입금했어요’를 누를 수 있어요."
    >
      <div className="space-y-4">
        {preview.isLoading ? <Skeleton className="h-32" /> : null}
        {drafts.length > 0 ? (
          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <p className="text-sm font-medium text-text-secondary">{drafts.length}명</p>
              <p className="text-sm text-text-secondary">
                합계 <span className="text-base font-bold tabular-nums text-text-primary">{won(total)}</span>
              </p>
            </div>
            <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-xl border border-line">
              {drafts.map((draft) => {
                const changed = overrideOf(draft.studentId) != null && overrideOf(draft.studentId) !== draft.amount;
                const notes = [...draft.notes, ...(changed ? ["이번 달 금액 조정"] : [])];
                return (
                  <li key={draft.studentId} className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <p className="min-w-0 flex-1 truncate text-[15px] font-medium text-text-primary">{draft.name}</p>
                      {editingId === draft.studentId ? (
                        <Input
                          autoFocus
                          aria-label={`${draft.name} 이번 달 금액`}
                          inputMode="numeric"
                          className="h-10 w-32 text-right"
                          value={overrides[draft.studentId] ?? String(draft.amount)}
                          onChange={(e) => setOverrides({ ...overrides, [draft.studentId]: e.target.value })}
                          onBlur={() => setEditingId(null)}
                          onKeyDown={(e) => e.key === "Enter" && setEditingId(null)}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingId(draft.studentId)}
                          aria-label={`${draft.name} 금액 바꾸기`}
                          className={cn(
                            "min-h-10 rounded-lg px-2 text-right text-[15px] font-semibold tabular-nums underline decoration-dotted underline-offset-4",
                            changed ? "text-primary" : "text-text-primary"
                          )}
                        >
                          {won(amountOf(draft.studentId, draft.amount))}
                        </button>
                      )}
                    </div>
                    {notes.length ? (
                      <p className="mt-0.5 text-xs text-text-tertiary">
                        {notes.join(" · ")} (정가 {won(draft.baseAmount)})
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <p className="mt-1.5 text-xs text-text-tertiary">금액을 누르면 이번 달만 바꿀 수 있어요.</p>
          </div>
        ) : null}
        {preview.data && (preview.data.skippedNoFee.length > 0 || preview.data.notStarted.length > 0) ? (
          <Notice tone="warning">
            {preview.data.skippedNoFee.length ? `수강료가 없어 빠져요: ${preview.data.skippedNoFee.join(", ")}. ` : ""}
            {preview.data.notStarted.length ? `수업 시작 전이라 빠져요: ${preview.data.notStarted.join(", ")}` : ""}
          </Notice>
        ) : null}
        <Field label="납부기한" optional hint="안내 문자에 함께 적혀요. 자동 독촉은 납부기한이 있는 청구서에만 가요.">
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
        <Button size="lg" className="w-full" disabled={busy || drafts.length === 0} onClick={() => onGenerate(true, overrideList)}>
          <Send size={18} /> {drafts.length}명에게 보내기
        </Button>
        <Button variant="ghost" className="w-full" disabled={busy || drafts.length === 0} onClick={() => onGenerate(false, overrideList)}>
          청구서만 만들고 나중에 보내기
        </Button>
      </div>
    </Sheet>
  );
}

function SettingRow({
  icon,
  label,
  value,
  active,
  action,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  active?: boolean;
  action: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-2 rounded-xl px-1 text-left text-sm text-text-secondary hover:text-text-primary"
    >
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0 flex-1 truncate">
        {label} <span className={active ? "font-medium text-success" : ""}>{value}</span>
      </span>
      <span className="shrink-0 font-medium text-primary">{action}</span>
    </button>
  );
}

function BillingBoard({ academy }: { academy: StudioAcademy }) {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(currentMonth());
  const [tab, setTab] = useState<Tab | null>(null);
  // 납부기한 기본값은 매달 10일. 자동 독촉은 기한이 있는 청구서에만 간다
  const [dueDate, setDueDate] = useState(`${currentMonth()}-10`);
  const [sheet, setSheet] = useState<"bank" | "auto" | "sibling" | "bill" | null>(null);
  const [moreFor, setMoreFor] = useState<Invoice | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [result, setResult] = useState<{ tone: "success" | "danger" | "warning"; text: string } | null>(null);
  const queryKey = ["studio-invoices", academy.id, month];

  const board = useQuery({
    queryKey,
    queryFn: () => api.get<InvoiceBoard>(`/studio/academies/${academy.id}/invoices`, { month }),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["studio-invoices", academy.id] });
    void queryClient.invalidateQueries({ queryKey: ["studio-invoice-preview", academy.id] });
  };
  const onError = (error: unknown) => setResult({ tone: "danger", text: error instanceof Error ? error.message : "요청에 실패했어요." });

  const describeSend = (label: string, sent: SendResult) => {
    const parts = [`${sent.sent}명에게 ${label} 보냈어요`];
    if (sent.failed.length) parts.push(`${sent.failed.length}건은 보내지 못했어요(목록에 ‘발송 실패’로 표시)`);
    if (sent.skipped.length) parts.push(`제외 ${sent.skipped.length}건`);
    return parts.join(" · ");
  };
  const toneOf = (sent: SendResult): "success" | "warning" => (sent.failed.length ? "warning" : "success");

  const generate = useMutation({
    mutationFn: ({ send, overrides }: { send: boolean; overrides: Array<{ studentId: string; amount: number }> }) =>
      api.post<{ created: number; alreadyExists: number; skippedNoFee: string[]; notStarted: string[]; send: SendResult | null }>(
        `/studio/academies/${academy.id}/invoices/generate`,
        { month, dueDate: dueDate || undefined, send, overrides }
      ),
    onSuccess: (data) => {
      const parts = data.send ? [describeSend("청구 안내를", data.send)] : [`청구서 ${data.created}건을 만들었어요`];
      if (data.skippedNoFee.length) parts.push(`수강료가 없어 빠짐: ${data.skippedNoFee.join(", ")}`);
      setResult({ tone: data.send ? toneOf(data.send) : "success", text: parts.join(" · ") });
      setSheet(null);
      setTab("UNPAID");
      refresh();
    },
    onError,
  });

  const send = useMutation({
    mutationFn: async (jobs: SendJob[]) => {
      const merged: SendResult = { sent: 0, failed: [], skipped: [] };
      for (const job of jobs.filter((item) => item.ids.length)) {
        const res = await api.post<SendResult>(`/studio/invoices/${job.mode}`, { invoiceIds: job.ids });
        merged.sent += res.sent;
        merged.failed.push(...res.failed);
        merged.skipped.push(...res.skipped);
      }
      const onlyRemind = jobs.every((job) => job.mode === "remind" || job.ids.length === 0);
      return { sent: merged, label: onlyRemind ? "독촉을" : "청구 안내를" };
    },
    onSuccess: ({ sent, label }) => {
      setResult({ tone: toneOf(sent), text: describeSend(label, sent) });
      setPending(null);
      refresh();
    },
    onError,
  });

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api.patch(`/studio/invoices/${id}`, body),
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
  const failed = unpaid.filter(failedSend);
  const unsent = unpaid.filter((invoice) => !invoice.sentAt && !invoice.lastSendFailedAt);
  const remindable = unpaid.filter((invoice) => invoice.sentAt && !invoice.lastSendFailedAt);
  const notBilled = data?.notBilled ?? [];
  // 수강료가 있고 이번 달 안에 수업을 시작한 원생만 청구한다
  const billable = notBilled.filter((student) => student.fee != null && !student.startsLater);

  const activeTab: Tab = tab ?? (reported.length > 0 ? "REPORTED" : unpaid.length > 0 ? "UNPAID" : "ALL");
  const visible = activeTab === "ALL" ? invoices : invoices.filter((invoice) => invoice.status === activeTab);
  const paidRatio = summary && summary.totalAmount > 0 ? summary.paidAmount / summary.totalAmount : 0;

  const retryJobs = (list: Invoice[]): SendJob[] => [
    { ids: list.filter((invoice) => !invoice.sentAt).map((invoice) => invoice.id), mode: "send" },
    { ids: list.filter((invoice) => invoice.sentAt).map((invoice) => invoice.id), mode: "remind" },
  ];

  // 화면의 할 일 하나
  let primaryAction: { label: string; icon: ReactNode; danger?: boolean; onClick: () => void } | null = null;
  if (!hasBank) {
    primaryAction = { label: "입금 계좌 먼저 등록하기", icon: <Landmark size={18} />, onClick: () => setSheet("bank") };
  } else if (failed.length > 0) {
    primaryAction = {
      label: `보내지 못한 ${failed.length}건 다시 보내기`,
      icon: <RotateCw size={18} />,
      danger: true,
      onClick: () =>
        setPending({
          kind: "retry",
          sendIds: failed.filter((invoice) => !invoice.sentAt).map((invoice) => invoice.id),
          remindIds: failed.filter((invoice) => invoice.sentAt).map((invoice) => invoice.id),
        }),
    };
  } else if (billable.length > 0) {
    primaryAction = { label: `${monthLabel(month)} 청구서 보내기 (${billable.length}명)`, icon: <Send size={18} />, onClick: () => setSheet("bill") };
  } else if (unsent.length > 0) {
    primaryAction = { label: `안 보낸 청구 ${unsent.length}건 보내기`, icon: <Send size={18} />, onClick: () => setPending({ kind: "send", ids: unsent.map((i) => i.id) }) };
  } else if (remindable.length > 0) {
    primaryAction = {
      label: `미납 ${remindable.length}명에게 독촉 보내기`,
      icon: <BellRing size={18} />,
      onClick: () => setPending({ kind: "remind", ids: remindable.map((i) => i.id) }),
    };
  }

  const changeMonth = (diff: number) => {
    const next = shiftMonth(month, diff);
    setMonth(next);
    setDueDate(`${next}-10`);
    setTab(null);
    setResult(null);
  };

  const onPrimaryRow = (invoice: Invoice) => {
    if (failedSend(invoice)) return send.mutate(retryJobs([invoice]));
    if (invoice.status === "REPORTED") {
      // 입금자명이 원생·학부모 이름과 다르면 한 번 더 확인
      if (invoice.depositorMismatch) return setPending({ kind: "confirmMismatch", invoice });
      return update.mutate({ id: invoice.id, body: { status: "PAID" } });
    }
    send.mutate([{ ids: [invoice.id], mode: invoice.sentAt ? "remind" : "send" }]);
  };

  return (
    <>
      <div className="mt-4 flex items-center justify-between">
        <IconButton aria-label="이전 달" onClick={() => changeMonth(-1)}>
          <ChevronLeft size={20} />
        </IconButton>
        <p className="text-base font-bold text-text-primary">{monthLabel(month)}</p>
        <IconButton aria-label="다음 달" onClick={() => changeMonth(1)}>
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
        <SettingRow
          icon={<Landmark size={16} />}
          label="입금 계좌"
          value={`${academy.bankName} ${academy.bankAccount} (${academy.bankHolder})`}
          action="변경"
          onClick={() => setSheet("bank")}
        />
      )}
      <SettingRow
        icon={<Timer size={16} />}
        label="자동 독촉"
        value={describeAutoRemind(academy)}
        active={academy.autoRemindEnabled}
        action={academy.autoRemindEnabled ? "변경" : "켜기"}
        onClick={() => setSheet("auto")}
      />
      <SettingRow
        icon={<Percent size={16} />}
        label="형제 할인"
        value={describeSiblingDiscount(academy)}
        active={Boolean(academy.siblingDiscountType)}
        action={academy.siblingDiscountType ? "변경" : "설정"}
        onClick={() => setSheet("sibling")}
      />

      {result ? (
        <Notice tone={result.tone} className="mt-3" onClose={() => setResult(null)}>
          {result.text}
        </Notice>
      ) : null}

      {failed.length > 0 ? (
        <Notice tone="danger" className="mt-3">
          {failed.length}건을 보내지 못했어요. 번호가 틀렸다면 원생 화면에서 고친 뒤 다시 보내 주세요.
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
            {notBilled.some((student) => student.startsLater) ? (
              <p className="mt-1 text-xs text-text-tertiary">수업 시작일이 다음 달 이후인 원생은 이번 달에 청구하지 않아요.</p>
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
            <p className="mt-3 px-1 text-sm text-text-secondary">
              통장에 들어온 것을 확인하고 ‘입금 확인’을 눌러 주세요.
              {reported.some((invoice) => invoice.depositorMismatch) ? " ‘이름 다름’은 입금자명이 원생·학부모 이름과 달라요." : ""}
            </p>
          ) : null}
          <ul className="mt-3 space-y-2">
            {visible.map((invoice) => (
              <InvoiceRow key={invoice.id} invoice={invoice} busy={busy} onMore={() => setMoreFor(invoice)} onPrimary={() => onPrimaryRow(invoice)} />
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

      {summary && summary.count > 0 && summary.paidCount === summary.count && billable.length === 0 ? (
        <Notice tone="success" className="mt-4">
          {monthLabel(month)} 수강료를 모두 받았어요.
        </Notice>
      ) : null}

      {primaryAction ? (
        <>
          <div className="h-24" aria-hidden="true" />
          <StickyActionBar>
            <Button size="lg" variant={primaryAction.danger ? "danger" : "primary"} className="w-full" disabled={busy} onClick={primaryAction.onClick}>
              {primaryAction.icon}
              {primaryAction.label}
            </Button>
          </StickyActionBar>
        </>
      ) : null}

      <BankAccountSheet key={`bank-${academy.id}-${sheet === "bank"}`} academy={academy} open={sheet === "bank"} onClose={() => setSheet(null)} />
      <AutoRemindSheet key={`auto-${academy.id}-${sheet === "auto"}`} academy={academy} open={sheet === "auto"} onClose={() => setSheet(null)} />
      <SiblingDiscountSheet key={`sib-${academy.id}-${sheet === "sibling"}`} academy={academy} open={sheet === "sibling"} onClose={() => setSheet(null)} />
      <BillSheet
        academy={academy}
        month={month}
        open={sheet === "bill"}
        busy={busy}
        dueDate={dueDate}
        setDueDate={setDueDate}
        onClose={() => setSheet(null)}
        onGenerate={(sendNow, overrides) => generate.mutate({ send: sendNow, overrides })}
      />

      <ConfirmSheet
        open={pending?.kind === "send" || pending?.kind === "remind" || pending?.kind === "retry"}
        title={
          pending?.kind === "remind"
            ? `미납 ${pending.ids.length}명에게 독촉을 보낼까요?`
            : pending?.kind === "retry"
              ? `보내지 못한 ${pending.sendIds.length + pending.remindIds.length}건을 다시 보낼까요?`
              : `${pending?.kind === "send" ? pending.ids.length : 0}명에게 청구 안내를 보낼까요?`
        }
        description={
          pending?.kind === "remind"
            ? "입금 알림을 보낸 학부모에게는 가지 않아요."
            : pending?.kind === "retry"
              ? "번호를 고쳤다면 고친 번호로 보내요."
              : undefined
        }
        confirmLabel="보내기"
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={() => {
          if (pending?.kind === "send") send.mutate([{ ids: pending.ids, mode: "send" }]);
          else if (pending?.kind === "remind") send.mutate([{ ids: pending.ids, mode: "remind" }]);
          else if (pending?.kind === "retry") send.mutate([{ ids: pending.sendIds, mode: "send" }, { ids: pending.remindIds, mode: "remind" }]);
        }}
      />
      <ConfirmSheet
        open={pending?.kind === "confirmMismatch"}
        title="입금자명이 이름과 달라요"
        description={
          pending?.kind === "confirmMismatch" ? (
            <>
              학부모가 알린 입금자명은 <b className="text-text-primary">{pending.invoice.depositorName}</b>이에요. 원생({pending.invoice.student.name})
              {pending.invoice.student.parentName ? `·학부모(${pending.invoice.student.parentName})` : ""} 이름과 달라요. 통장에서 이 이름으로{" "}
              {won(pending.invoice.amount)}이 들어왔는지 확인했나요?
            </>
          ) : undefined
        }
        confirmLabel="확인했어요, 입금 확인"
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={() => pending?.kind === "confirmMismatch" && update.mutate({ id: pending.invoice.id, body: { status: "PAID" } })}
      />
      <ConfirmSheet
        open={pending?.kind === "cancel"}
        tone="danger"
        title={`${pending?.kind === "cancel" ? pending.invoice.student.name : ""} 청구를 취소할까요?`}
        description="학부모의 결제 안내 링크도 더 이상 열리지 않아요. 나중에 미납으로 되돌릴 수 있어요."
        confirmLabel="청구 취소"
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={() => pending?.kind === "cancel" && update.mutate({ id: pending.invoice.id, body: { status: "CANCELLED" } })}
      />

      <InvoiceActionsSheet
        invoice={moreFor}
        busy={busy}
        onClose={() => setMoreFor(null)}
        onUpdate={(status) => moreFor && update.mutate({ id: moreFor.id, body: { status } })}
        onChangeAmount={(amount, note) => moreFor && update.mutate({ id: moreFor.id, body: { amount, note: note || undefined } })}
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
