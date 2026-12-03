"use client";

import { InvoicesExcelButton } from "@/components/teacher/ExcelExport";
import { InvoiceTable } from "@/components/teacher/InvoiceTable";
import { useIsDesktop } from "@/lib/use-media-query";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellRing,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Landmark,
  Percent,
  ReceiptText,
  RotateCw,
  Send,
  Timer,
} from "lucide-react";
import { dueState, failedSend, InvoiceActionsSheet, InvoiceRow, overdue, sendToast, toAmount, updateToast } from "@/components/teacher/InvoiceRow";
import { describeAutoInvoice, PayDaySheet } from "@/components/teacher/PayDaySheet";
import { ExtraChargesBoard } from "@/components/teacher/ExtraCharges";
import { FailedSendSheet } from "@/components/teacher/FailedSendSheet";
import { KakaoPreview } from "@/components/teacher/KakaoPreview";
import { invoicePreviewValues } from "@/lib/messaging";
import { AutoRemindSheet, describeAutoRemind } from "@/components/teacher/AutoRemindSheet";
import { BankAccountSheet } from "@/components/teacher/BankAccountSheet";
import { SiblingDiscountSheet } from "@/components/teacher/SiblingDiscountSheet";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmSheet, Notice, SegmentedTabs, Sheet, Toast, type ToastMessage } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Field";
import { EmptyState, Section, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import {
  currentMonth,
  describePayDay,
  describeSiblingDiscount,
  type Invoice,
  type InvoiceBoard,
  type InvoiceStatus,
  type InvoicePreview,
  monthLabel,
  type SendResult,
  shiftMonth,
  type StudioAcademy,
  won,
} from "@/lib/studio";
import { cn } from "@/lib/utils";

/** 미납: 납부일이 지났거나 아직 못 보낸 것(할 일) · 납부 전: 안내를 보냈고 납부일을 기다리는 것 */
type Tab = "REPORTED" | "DUE" | "WAITING" | "PAID";
type SendJob = { ids: string[]; mode: "send" | "remind" };
type Pending =
  | { kind: "send"; ids: string[] }
  | { kind: "remind"; ids: string[] }
  | { kind: "cancel"; invoice: Invoice }
  | { kind: "confirmMismatch"; invoice: Invoice }
  | { kind: "bulkPaid"; invoices: Invoice[] }
  | null;

/** 청구서 보내기 시트: 원생별 금액 미리보기(일할 계산·형제 할인 반영) + 이번 달만 금액 바꾸기 */
function BillSheet({
  academy,
  month,
  open,
  busy,
  onClose,
  onGenerate,
}: {
  academy: StudioAcademy;
  month: string;
  open: boolean;
  busy: boolean;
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
      title={`${monthLabel(month)} 납부 안내 보내기`}
      description="금액을 확인하고 보내세요. 학부모는 카카오톡으로 받은 안내에서 계좌를 확인하고 ‘입금했어요’를 누를 수 있어요."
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
                    <p className="mt-0.5 text-xs text-text-tertiary">
                      납부일 {shortDay(draft.dueDate)}
                      {notes.length ? ` · ${notes.join(" · ")} (정가 ${won(draft.baseAmount)})` : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
            <p className="mt-1.5 text-xs text-text-tertiary">금액을 누르면 이번 달만 바꿀 수 있어요.</p>
          </div>
        ) : null}
        {preview.data && (preview.data.skippedNoFee.length > 0 || preview.data.notStarted.length > 0) ? (
          <Notice tone="warning">
            {preview.data.skippedNoFee.length ? `수강료가 없어 이번에 빠져요: ${preview.data.skippedNoFee.join(", ")}. ` : ""}
            {preview.data.notStarted.length ? `다음 달부터 수업이라 이번 달에는 청구하지 않아요: ${preview.data.notStarted.join(", ")}` : ""}
          </Notice>
        ) : null}
        <p className="text-sm leading-6 text-text-secondary">
          납부일은 <b className="text-text-primary">{describePayDay(academy)}</b> 기준이에요. 바꾸려면 수납 화면의 ‘납부일’에서 바꿔 주세요.
        </p>
        {drafts[0] ? (
          <KakaoPreview
            code="INVOICE"
            values={invoicePreviewValues({
              academyName: academy.name,
              studentName: drafts[0].name,
              billingMonth: month,
              amount: amountOf(drafts[0].studentId, drafts[0].amount),
              dueDate: drafts[0].dueDate,
            })}
            caption={`예: ${drafts[0].name} 학부모가 받을 카카오톡`}
          />
        ) : null}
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

/** 보내기 전 확인: 받는 원생 이름과, 그중 한 명이 받을 알림톡 */
function ConfirmList({ academyName, invoices, reminder }: { academyName: string; invoices: Invoice[]; reminder: boolean }) {
  const first = invoices[0];
  return (
    <span className="block space-y-3">
      <span className="block">
        받는 원생: {invoices.slice(0, 10).map((invoice) => invoice.student.name).join(", ")}
        {invoices.length > 10 ? ` 외 ${invoices.length - 10}명` : ""}
        {reminder ? " · ‘입금했어요’를 누른 학부모에게는 가지 않아요." : ""}
      </span>
      {first ? (
        <KakaoPreview
          code={reminder ? "REMINDER" : "INVOICE"}
          values={invoicePreviewValues({
            academyName,
            studentName: first.student.name,
            billingMonth: first.billingMonth,
            title: first.title,
            amount: first.amount,
            dueDate: first.dueDate,
          })}
          caption={`예: ${first.student.name} 학부모가 받을 메시지`}
        />
      ) : null}
    </span>
  );
}

/** 여러 건 입금 확인 전: 누구의 얼마인지, 한 번 더 볼 것(이름 다름·입금 알림 없음) */
function BulkPaidList({ invoices }: { invoices: Invoice[] }) {
  const mismatch = invoices.filter((invoice) => invoice.depositorMismatch);
  const noReport = invoices.filter((invoice) => invoice.status === "UNPAID");
  return (
    <div className="space-y-3">
      <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-xl bg-surface-muted px-3 text-sm">
        {invoices.map((invoice) => (
          <li key={invoice.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 truncate text-text-primary">
              {invoice.student.name}
              {invoice.depositorName ? <span className="text-text-tertiary"> · 입금자 {invoice.depositorName}</span> : null}
            </span>
            <span className="shrink-0 tabular-nums text-text-primary">{won(invoice.amount)}</span>
          </li>
        ))}
      </ul>
      {mismatch.length ? (
        <Notice tone="warning">
          <b>입금자명이 이름과 달라요</b> · {mismatch.map((invoice) => `${invoice.student.name}(${invoice.depositorName})`).join(", ")}. 통장에서 이 이름으로 들어왔는지 확인해 주세요.
        </Notice>
      ) : null}
      {noReport.length ? (
        <Notice tone="info">
          <b>학부모 입금 알림이 없는 {noReport.length}건</b> · {noReport.map((invoice) => invoice.student.name).join(", ")}. 현금 등으로 직접 받았을 때만 확인해 주세요.
        </Notice>
      ) : null}
      <p className="text-sm text-text-secondary">학부모에게 메시지는 가지 않아요. 확인한 뒤에도 되돌릴 수 있어요.</p>
    </div>
  );
}

const shortDay = (value: string) => {
  // 'YYYY-MM-DD'(납부일)은 그대로, 시각이 있으면 한국 시간으로
  const kst = value.length === 10 ? new Date(`${value}T00:00:00Z`) : new Date(new Date(value).getTime() + 9 * 3600_000);
  return `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
};

/**
 * 이번 달 청구서가 없는 원생을 할 일에 따라 나눠 보여 준다.
 * - 지금 보낼 원생: 이번 달 납부 안내를 보내기(청구서 보내기 시트)
 * - 다음 달부터 수업: 이번 달은 청구하지 않음(할 일 없음, 다음 달 청구서에 자동 포함)
 * - 수강료 없음: 원생 화면에서 수강료를 넣어야 청구할 수 있음
 */
function NotBilledSection({
  month,
  billable,
  later,
  noFee,
  busy,
  onBill,
}: {
  month: string;
  billable: InvoiceBoard["notBilled"];
  later: InvoiceBoard["notBilled"];
  noFee: InvoiceBoard["notBilled"];
  busy: boolean;
  onBill: () => void;
}) {
  const nextMonth = shiftMonth(month, 1);
  return (
    <Section title="이번 달 청구서가 없는 원생">
      <div className="space-y-2">
        {billable.length > 0 ? (
          <Card padding="sm" className="border border-primary/30">
            <p className="text-[15px] font-semibold text-text-primary">
              {monthLabel(month)} 납부 안내를 아직 안 보낸 원생 {billable.length}명
            </p>
            <ul className="mt-1.5 space-y-0.5 text-sm text-text-secondary">
              {billable.slice(0, 6).map((student) => (
                <li key={student.id}>
                  {student.name} · 월 {won(student.fee)} · 납부일 {shortDay(student.dueDate)}
                  {student.startDate && shortDay(student.startDate) === shortDay(student.dueDate) && student.dueDate.slice(0, 7) === month ? " (수업 시작일)" : ""}
                </li>
              ))}
              {billable.length > 6 ? <li>외 {billable.length - 6}명</li> : null}
            </ul>
            <p className="mt-2 text-xs leading-5 text-text-tertiary">새로 등록했거나 이번 달 청구서를 만들 때 빠진 원생이에요. 보내기 전에 금액을 확인하고 바꿀 수 있어요.</p>
            <Button variant="secondary" className="mt-3 w-full" disabled={busy} onClick={onBill}>
              금액 확인하고 보내기
            </Button>
          </Card>
        ) : null}
        {noFee.length > 0 ? (
          <Card padding="sm">
            <p className="text-[15px] font-semibold text-text-primary">수강료가 없어 청구할 수 없는 원생 {noFee.length}명</p>
            <p className="mt-1 text-sm text-text-secondary">{noFee.map((student) => student.name).join(", ")}</p>
            <ButtonLink href="/studio/roster" variant="secondary" size="sm" className="mt-3 w-full">
              원생 화면에서 수강료 넣기
            </ButtonLink>
          </Card>
        ) : null}
        {later.length > 0 ? (
          <Card padding="sm" className="bg-surface-muted shadow-none">
            <p className="text-[15px] font-semibold text-text-secondary">{monthLabel(nextMonth)}부터 수업 시작 {later.length}명 · 할 일 없음</p>
            <ul className="mt-1 space-y-0.5 text-sm text-text-secondary">
              {later.map((student) => (
                <li key={student.id}>
                  {student.name}
                  {student.startDate ? ` · ${shortDay(student.startDate)} 시작` : ""}
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-xs leading-5 text-text-tertiary">
              {monthLabel(month)}에는 청구하지 않아요. {monthLabel(nextMonth)} 청구서를 보낼 때 자동으로 함께 들어가요.
            </p>
          </Card>
        ) : null}
      </div>
    </Section>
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
  const [sheet, setSheet] = useState<"bank" | "auto" | "sibling" | "bill" | "payday" | null>(null);
  const [autoOpened, setAutoOpened] = useState(false);
  const [moreFor, setMoreFor] = useState<Invoice | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  // 보내지 못한 건 확인·번호 고치기·다시 보내기 시트
  const [failedSheet, setFailedSheet] = useState<Invoice[] | null>(null);
  // 버튼을 누른 결과(누구에게 무엇을 했는지)를 화면 아래에 바로 알린다
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const queryKey = ["studio-invoices", academy.id, month];

  const board = useQuery({
    queryKey,
    queryFn: () => api.get<InvoiceBoard>(`/studio/academies/${academy.id}/invoices`, { month }),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["studio-invoices", academy.id] });
    void queryClient.invalidateQueries({ queryKey: ["studio-invoice-preview", academy.id] });
  };
  const onError = (error: unknown) => setToast({ tone: "danger", text: error instanceof Error ? error.message : "요청에 실패했어요." });

  const generate = useMutation({
    mutationFn: ({ send, overrides }: { send: boolean; overrides: Array<{ studentId: string; amount: number }> }) =>
      api.post<{ created: number; alreadyExists: number; skippedNoFee: string[]; notStarted: string[]; send: SendResult | null }>(
        `/studio/academies/${academy.id}/invoices/generate`,
        { month, send, overrides }
      ),
    onSuccess: (data) => {
      const parts = data.send
        ? [`${data.send.sent}명에게 납부 안내를 보냈어요.`]
        : [`청구서 ${data.created}건을 만들었어요. 학부모에게는 아직 보내지 않았어요.`];
      if (data.send?.failed.length) parts.push(`${data.send.failed.length}건은 보내지 못했어요(목록에 ‘발송 실패’로 표시).`);
      if (data.skippedNoFee.length) parts.push(`수강료가 없어 빠짐: ${data.skippedNoFee.join(", ")}.`);
      setToast({ tone: data.send?.failed.length ? "warning" : "success", text: parts.join(" ") });
      setSheet(null);
      setTab(null);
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
      const onlySend = jobs.every((job) => job.mode === "send" || job.ids.length === 0);
      const kind = onlyRemind ? ("다시 안내" as const) : onlySend ? ("납부 안내" as const) : ("안내" as const);
      return { sent: merged, kind, ids: jobs.flatMap((job) => job.ids) };
    },
    onSuccess: ({ sent, kind, ids }) => {
      setToast(sendToast(invoices, ids, sent, kind));
      setPending(null);
      setFailedSheet(null);
      refresh();
    },
    onError,
  });

  const update = useMutation({
    mutationFn: ({ invoice, body }: { invoice: Invoice; body: { status?: InvoiceStatus; amount?: number; note?: string } }) =>
      api.patch(`/studio/invoices/${invoice.id}`, body),
    onSuccess: (_data, { invoice, body }) => {
      const done = updateToast(invoice, body);
      const undoStatus = done.undoStatus;
      setToast({
        tone: "success",
        text: done.text,
        action: undoStatus
          ? { label: "되돌리기", onClick: () => update.mutate({ invoice: { ...invoice, status: body.status ?? invoice.status }, body: { status: undoStatus } }) }
          : undefined,
      });
      setMoreFor(null);
      setPending(null);
      refresh();
    },
    onError,
  });

  /** PC 표에서 여러 건 입금 확인. 한 건씩과 같은 API를 5건씩 부르고, 되돌리기는 원래 상태로 */
  const bulkPaid = useMutation({
    mutationFn: async (targets: Invoice[]) => {
      const failedNames: string[] = [];
      const done: Invoice[] = [];
      for (let i = 0; i < targets.length; i += 5) {
        const chunk = targets.slice(i, i + 5);
        const results = await Promise.allSettled(chunk.map((invoice) => api.patch(`/studio/invoices/${invoice.id}`, { status: "PAID" })));
        results.forEach((item, index) => (item.status === "fulfilled" ? done.push(chunk[index]) : failedNames.push(chunk[index].student.name)));
      }
      return { done, failedNames };
    },
    onSuccess: ({ done, failedNames }) => {
      const total = done.reduce((sum, invoice) => sum + invoice.amount, 0);
      setToast({
        tone: failedNames.length ? "warning" : "success",
        text:
          `${done.length}건 ${won(total)} 입금 확인 완료 · ‘완납’으로 옮겼어요. 학부모에게 메시지는 가지 않아요.` +
          (failedNames.length ? ` ${failedNames.join(", ")}은(는) 바꾸지 못했어요.` : ""),
        action: done.length
          ? {
              label: "되돌리기",
              onClick: () => {
                void Promise.allSettled(done.map((invoice) => api.patch(`/studio/invoices/${invoice.id}`, { status: invoice.status }))).then(() => {
                  setToast({ tone: "info", text: `${done.length}건을 원래 상태로 되돌렸어요.` });
                  refresh();
                });
              },
            }
          : undefined,
      });
      setPending(null);
      refresh();
    },
    onError,
  });
  const isDesktop = useIsDesktop();

  const data = board.data;
  const invoices = data?.invoices ?? [];
  const summary = data?.summary;
  const hasBank = data?.academy.hasBankAccount ?? academy.hasBankAccount;
  const busy = generate.isPending || send.isPending || update.isPending || bulkPaid.isPending;

  const reported = invoices.filter((invoice) => invoice.status === "REPORTED");
  const unpaid = invoices.filter((invoice) => invoice.status === "UNPAID");
  const paid = invoices.filter((invoice) => invoice.status === "PAID");
  const failed = unpaid.filter(failedSend);
  const unsent = unpaid.filter((invoice) => !invoice.sentAt && !invoice.lastSendFailedAt);
  // 다시 안내는 납부일이 지난 미납에만
  const remindable = unpaid.filter(overdue);
  const due = unpaid.filter((invoice) => dueState(invoice) !== "BEFORE_DUE");
  const waiting = unpaid.filter((invoice) => dueState(invoice) === "BEFORE_DUE");
  const notBilled = data?.notBilled ?? [];
  // 수강료가 있고 이번 달 안에 수업을 시작한 원생만 청구한다
  const billable = notBilled.filter((student) => student.fee != null && !student.startsLater);
  const startsLater = notBilled.filter((student) => student.startsLater);
  const noFee = notBilled.filter((student) => student.fee == null && !student.startsLater);

  // 홈 ‘납부 안내 안 보낸 원생’에서 들어오면(?bill=1) 바로 청구서 보내기 시트를 연다
  useEffect(() => {
    if (autoOpened || !board.data) return;
    setAutoOpened(true);
    if (new URLSearchParams(window.location.search).get("bill") === "1" && billable.length > 0 && hasBank) setSheet("bill");
  }, [autoOpened, board.data, billable.length, hasBank]);

  const activeTab: Tab = tab ?? (reported.length > 0 ? "REPORTED" : due.length > 0 ? "DUE" : waiting.length > 0 ? "WAITING" : "PAID");
  const visible = activeTab === "REPORTED" ? reported : activeTab === "DUE" ? due : activeTab === "WAITING" ? waiting : paid;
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
      onClick: () => setFailedSheet(failed),
    };
  } else if (billable.length > 0) {
    primaryAction = { label: `${monthLabel(month)} 납부 안내 보내기 (${billable.length}명)`, icon: <Send size={18} />, onClick: () => setSheet("bill") };
  } else if (unsent.length > 0) {
    primaryAction = { label: `안 보낸 청구 ${unsent.length}건 보내기`, icon: <Send size={18} />, onClick: () => setPending({ kind: "send", ids: unsent.map((i) => i.id) }) };
  } else if (remindable.length > 0) {
    primaryAction = {
      label: `미납 ${remindable.length}명에게 다시 안내하기`,
      icon: <BellRing size={18} />,
      onClick: () => setPending({ kind: "remind", ids: remindable.map((i) => i.id) }),
    };
  }

  const changeMonth = (diff: number) => {
    const next = shiftMonth(month, diff);
    setMonth(next);
    setTab(null);
    setToast(null);
  };

  const pendingSend = pending?.kind === "send" || pending?.kind === "remind" ? pending : null;
  const singleName = pendingSend?.ids.length === 1 ? invoices.find((invoice) => invoice.id === pendingSend.ids[0])?.student.name : undefined;
  const confirmTitle = !pendingSend
    ? ""
    : pendingSend.kind === "remind"
      ? singleName
        ? `${singleName} 학부모에게만 다시 안내할까요?`
        : `미납 ${pendingSend.ids.length}명에게 다시 안내할까요?`
      : singleName
        ? `${singleName} 학부모에게만 납부 안내를 보낼까요?`
        : `${pendingSend.ids.length}명에게 납부 안내를 보낼까요?`;

  const onPrimaryRow = (invoice: Invoice) => {
    if (failedSend(invoice)) return setFailedSheet([invoice]);
    if (invoice.status === "REPORTED") {
      // 입금자명이 원생·학부모 이름과 다르면 한 번 더 확인
      if (invoice.depositorMismatch) return setPending({ kind: "confirmMismatch", invoice });
      return update.mutate({ invoice, body: { status: "PAID" } });
    }
    // 한 명에게 보내기·다시 안내도 누가 받는지 확인한 뒤 보낸다
    setPending({ kind: invoice.sentAt ? "remind" : "send", ids: [invoice.id] });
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
        icon={<CalendarDays size={16} />}
        label="납부일"
        value={`${describePayDay(academy)} · 자동 안내 ${describeAutoInvoice(academy)}`}
        active={academy.autoInvoiceEnabled}
        action="변경"
        onClick={() => setSheet("payday")}
      />
      <SettingRow
        icon={<Timer size={16} />}
        label="미납 자동 안내"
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

      {failed.length > 0 ? (
        <Notice tone="danger" className="mt-3">
          <b>보내지 못한 {failed.length}건</b> ·{" "}
          {failed
            .slice(0, 4)
            .map((invoice) => `${invoice.student.name}(${invoice.lastSendError?.split(".")[0] ?? "실패"})`)
            .join(", ")}
          {failed.length > 4 ? ` 외 ${failed.length - 4}건` : ""}
          <Button size="sm" variant="danger" className="mt-2 w-full" onClick={() => setFailedSheet(failed)}>
            누구에게 실패했는지 보고 다시 보내기
          </Button>
        </Notice>
      ) : null}

      {notBilled.length > 0 && hasBank ? (
        <NotBilledSection month={month} billable={billable} later={startsLater} noFee={noFee} busy={busy} onBill={() => setSheet("bill")} />
      ) : null}

      {invoices.length > 0 ? (
        <Section>
          <SegmentedTabs<Tab>
            ariaLabel="청구 상태"
            value={activeTab}
            onChange={setTab}
            items={[
              { value: "REPORTED", label: "입금 알림", count: reported.length },
              { value: "DUE", label: "미납", count: due.length },
              { value: "WAITING", label: "납부 전", count: waiting.length },
              { value: "PAID", label: "완납", count: paid.length },
            ]}
          />
          {activeTab === "REPORTED" && reported.length > 0 ? (
            <p className="mt-3 px-1 text-sm text-text-secondary">
              통장에 들어온 것을 확인하고 ‘입금 확인’을 눌러 주세요.
              {reported.some((invoice) => invoice.depositorMismatch) ? " ‘이름 다름’은 입금자명이 원생·학부모 이름과 달라요." : ""}
            </p>
          ) : null}
          {activeTab === "WAITING" && waiting.length > 0 ? (
            <p className="mt-3 px-1 text-sm text-text-secondary">납부 안내를 보냈고 납부일을 기다리는 원생이에요. 납부일이 지나도 입금이 없으면 ‘미납’으로 옮겨져요.</p>
          ) : null}
          {isDesktop ? (
            visible.length > 0 ? (
              <div className="mt-3">
                <InvoiceTable
                  key={`${month}-${activeTab}`}
                  invoices={visible}
                  busy={busy}
                  onPrimary={onPrimaryRow}
                  onMore={setMoreFor}
                  onBulkPaid={(list) => setPending({ kind: "bulkPaid", invoices: list })}
                  onBulkSend={(ids, mode) => setPending({ kind: mode, ids })}
                />
              </div>
            ) : null
          ) : (
            <ul className="mt-3 space-y-2">
              {visible.map((invoice) => (
                <InvoiceRow key={invoice.id} invoice={invoice} busy={busy} onMore={() => setMoreFor(invoice)} onPrimary={() => onPrimaryRow(invoice)} />
              ))}
            </ul>
          )}
          {visible.length === 0 ? (
            <p className="py-8 text-center text-sm text-text-tertiary">
              {activeTab === "REPORTED" ? "새 입금 알림이 없어요." : activeTab === "DUE" ? "미납이 없어요." : activeTab === "WAITING" ? "납부일을 기다리는 원생이 없어요." : "아직 완납이 없어요."}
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
      <PayDaySheet key={`payday-${academy.id}-${sheet === "payday"}`} academy={academy} open={sheet === "payday"} onClose={() => setSheet(null)} />
      <SiblingDiscountSheet key={`sib-${academy.id}-${sheet === "sibling"}`} academy={academy} open={sheet === "sibling"} onClose={() => setSheet(null)} />
      <BillSheet
        academy={academy}
        month={month}
        open={sheet === "bill"}
        busy={busy}
        onClose={() => setSheet(null)}
        onGenerate={(sendNow, overrides) => generate.mutate({ send: sendNow, overrides })}
      />

      <ConfirmSheet
        open={pending?.kind === "send" || pending?.kind === "remind"}
        title={confirmTitle}
        description={
          pending?.kind === "send" || pending?.kind === "remind" ? (
            <ConfirmList academyName={academy.name} invoices={invoices.filter((invoice) => pending.ids.includes(invoice.id))} reminder={pending.kind === "remind"} />
          ) : undefined
        }
        confirmLabel={pendingSend?.kind === "remind" ? `다시 안내 ${pendingSend.ids.length}건 보내기` : `납부 안내 ${pendingSend?.ids.length ?? 0}건 보내기`}
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={() => {
          if (pending?.kind === "send") send.mutate([{ ids: pending.ids, mode: "send" }]);
          else if (pending?.kind === "remind") send.mutate([{ ids: pending.ids, mode: "remind" }]);
        }}
      />
      <FailedSendSheet
        key={failedSheet ? failedSheet.map((invoice) => invoice.id).join() : "none"}
        academyName={academy.name}
        invoices={failedSheet ? invoices.filter((invoice) => failedSheet.some((item) => item.id === invoice.id)) : []}
        open={failedSheet !== null}
        busy={busy}
        onClose={() => setFailedSheet(null)}
        onRetry={(list) => send.mutate(retryJobs(list))}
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
        onConfirm={() => pending?.kind === "confirmMismatch" && update.mutate({ invoice: pending.invoice, body: { status: "PAID" } })}
      />
      <ConfirmSheet
        open={pending?.kind === "bulkPaid"}
        title={pending?.kind === "bulkPaid" ? `${pending.invoices.length}건 ${won(pending.invoices.reduce((sum, invoice) => sum + invoice.amount, 0))}을 입금 확인할까요?` : ""}
        description={pending?.kind === "bulkPaid" ? <BulkPaidList invoices={pending.invoices} /> : undefined}
        confirmLabel={pending?.kind === "bulkPaid" ? `입금 확인 ${pending.invoices.length}건` : "입금 확인"}
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={() => pending?.kind === "bulkPaid" && bulkPaid.mutate(pending.invoices)}
      />
      <ConfirmSheet
        open={pending?.kind === "cancel"}
        tone="danger"
        title={`${pending?.kind === "cancel" ? pending.invoice.student.name : ""} 청구를 취소할까요?`}
        description="학부모의 결제 안내 링크도 더 이상 열리지 않아요. 나중에 미납으로 되돌릴 수 있어요."
        confirmLabel="청구 취소"
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={() => pending?.kind === "cancel" && update.mutate({ invoice: pending.invoice, body: { status: "CANCELLED" } })}
      />

      <InvoiceActionsSheet
        invoice={moreFor}
        busy={busy}
        onClose={() => setMoreFor(null)}
        onUpdate={(status) => moreFor && update.mutate({ invoice: moreFor, body: { status } })}
        onChangeAmount={(amount, note) => moreFor && update.mutate({ invoice: moreFor, body: { amount, note: note || undefined } })}
        onCancel={() => {
          if (moreFor) setPending({ kind: "cancel", invoice: moreFor });
          setMoreFor(null);
        }}
        onResend={() => {
          if (moreFor) setPending({ kind: overdue(moreFor) ? "remind" : "send", ids: [moreFor.id] });
          setMoreFor(null);
        }}
      />
      <Toast toast={toast} onClose={closeToast} />
    </>
  );
}

type View = "TUITION" | "EXTRA";

/** 수납: 월 수강료와 추가 청구(대회비·유니폼비 등)를 탭으로 나눈다. ?view=extra로 바로 열 수 있다 */
function BillingView({ academy }: { academy: StudioAcademy }) {
  const [view, setView] = useState<View>("TUITION");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") === "extra") setView("EXTRA");
  }, []);
  const board = useQuery({
    queryKey: ["studio-invoices", academy.id, currentMonth()],
    queryFn: () => api.get<InvoiceBoard>(`/studio/academies/${academy.id}/invoices`, { month: currentMonth() }),
  });
  const extras = board.data?.extras;
  const extraAttention = extras ? extras.reportedCount + extras.failedCount : 0;
  return (
    <>
      <div className="mt-4 flex justify-end">
        <InvoicesExcelButton academyId={academy.id} />
      </div>
      <div className="mt-2">
        <SegmentedTabs<View>
          ariaLabel="청구 종류"
          value={view}
          onChange={setView}
          items={[
            { value: "TUITION", label: "월 수강료" },
            { value: "EXTRA", label: "추가 청구", count: extraAttention || undefined },
          ]}
        />
      </div>
      {view === "TUITION" ? <BillingBoard academy={academy} /> : <ExtraChargesBoard academy={academy} />}
    </>
  );
}

export default function StudioBillingPage() {
  return (
    <StudioPageShell title="수납" managerOnly description="납부 안내를 보내고, 입금을 확인하고, 미납은 다시 안내해요.">
      {(academy) => <BillingView key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}
