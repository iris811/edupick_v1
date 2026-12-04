"use client";

import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus, ReceiptText, RotateCw, Send } from "lucide-react";
import { failedSend, InvoiceActionsSheet, InvoiceRow, overdue, sendToast, toAmount, updateToast } from "@/components/teacher/InvoiceRow";
import { FailedSendSheet } from "@/components/teacher/FailedSendSheet";
import { BulkPaidList, InvoiceTable, useBulkPaid } from "@/components/teacher/InvoiceTable";
import { useIsDesktop } from "@/lib/use-media-query";
import { KakaoPreview } from "@/components/teacher/KakaoPreview";
import { invoicePreviewValues } from "@/lib/messaging";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmSheet, Notice, SegmentedTabs, Sheet, Toast, type ToastMessage } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { FilterChip } from "@/components/ui/FilterChip";
import { EmptyState, Section, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { type ChargeItem, type Invoice, type InvoiceStatus, type RosterStudent, type SendResult, shortDate, type StudioAcademy, won } from "@/lib/studio";
import { cn } from "@/lib/utils";

type Result = { tone: "success" | "warning" | "danger"; text: string } | null;
type Target = "CLASS" | "PICK" | "ALL";
const errorText = (error: unknown) => (error instanceof Error ? error.message : "요청에 실패했어요.");

const describeSend = (sent: SendResult | null, created: number) => {
  if (!sent) return `청구서 ${created}건을 만들었어요`;
  const parts = [`${sent.sent}명에게 안내를 보냈어요`];
  if (sent.failed.length) parts.push(`${sent.failed.length}건은 보내지 못했어요(‘발송 실패’로 표시)`);
  if (sent.skipped.length) parts.push(`제외 ${sent.skipped.length}건`);
  return parts.join(" · ");
};

/** 추가 청구 만들기: 항목·금액·기한 → 대상(반/원생/전체) → 원생별 금액 → 보내기 */
function CreateChargeSheet({ academy, open, onClose, onDone }: { academy: StudioAcademy; open: boolean; onClose: () => void; onDone: (r: Result) => void }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [target, setTarget] = useState<Target>("CLASS");
  const [classId, setClassId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);

  const roster = useQuery({
    queryKey: ["studio-roster", academy.id],
    queryFn: () => api.get<RosterStudent[]>(`/studio/academies/${academy.id}/students`),
    enabled: open,
  });
  const students = (roster.data ?? []).filter((student) => student.status !== "LEFT");
  const active = students.filter((student) => student.status === "ACTIVE");
  const classes = useMemo(() => {
    const map = new Map<string, string>();
    for (const student of active) if (student.class) map.set(student.class.id, student.class.name);
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [active]);
  const selectedClassId = classId ?? classes[0]?.id ?? null;
  const effectiveTarget: Target = target === "CLASS" && classes.length === 0 ? "ALL" : target;

  const targets =
    effectiveTarget === "PICK"
      ? students.filter((student) => picked.has(student.id))
      : effectiveTarget === "CLASS"
        ? active.filter((student) => student.classId === selectedClassId)
        : active;
  const base = toAmount(amount);
  const amountOf = (id: string) => (overrides[id] !== undefined ? toAmount(overrides[id]) : base);
  const total = targets.reduce((sum, student) => sum + amountOf(student.id), 0);
  const billed = targets.filter((student) => amountOf(student.id) > 0);

  const create = useMutation({
    mutationFn: (send: boolean) =>
      api.post<{ created: number; send: SendResult | null }>(`/studio/academies/${academy.id}/charges`, {
        title: title.trim(),
        amount: base,
        dueDate: dueDate || undefined,
        classId: effectiveTarget === "CLASS" ? selectedClassId : undefined,
        studentIds: effectiveTarget === "PICK" ? targets.map((student) => student.id) : undefined,
        overrides: targets
          .filter((student) => overrides[student.id] !== undefined && amountOf(student.id) !== base)
          .map((student) => ({ studentId: student.id, amount: amountOf(student.id) })),
        send,
      }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["studio-charges", academy.id] });
      void queryClient.invalidateQueries({ queryKey: ["studio-invoices", academy.id] });
      onDone({ tone: data.send?.failed.length ? "warning" : "success", text: `${title.trim()} · ${describeSend(data.send, data.created)}` });
    },
  });

  const ready = title.trim() && base > 0 && billed.length > 0;
  return (
    <Sheet open={open} onClose={onClose} title="추가 청구 만들기" description="대회비, 유니폼비, 심사비처럼 한 번만 받는 돈을 청구해요.">
      <div className="space-y-4">
        <Field label="항목 이름" hint="학부모가 받는 카카오톡과 결제 페이지에 이 이름이 보여요.">
          <Input value={title} maxLength={30} onChange={(e) => setTitle(e.target.value)} placeholder="예: 12월 대회 참가비" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="금액(원)">
            <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="30000" />
          </Field>
          <Field label="납부기한" optional>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </div>

        <Field label="누구에게">
          <SegmentedTabs<Target>
            ariaLabel="청구 대상"
            value={effectiveTarget}
            onChange={setTarget}
            items={[
              ...(classes.length ? [{ value: "CLASS" as const, label: "반" }] : []),
              { value: "PICK", label: "원생 고르기" },
              { value: "ALL", label: `재원생 전체` },
            ]}
          />
        </Field>
        {effectiveTarget === "CLASS" ? (
          <div className="-mx-1 flex flex-wrap gap-2 px-1">
            {classes.map((item) => (
              <FilterChip key={item.id} selected={selectedClassId === item.id} onClick={() => setClassId(item.id)}>
                {item.name}
              </FilterChip>
            ))}
          </div>
        ) : null}

        {roster.isLoading ? <Skeleton className="h-24" /> : null}
        {effectiveTarget === "PICK" ? (
          <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {students.map((student) => (
              <li key={student.id}>
                <label className="flex min-h-12 items-center gap-3 px-3">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-[var(--color-primary)]"
                    checked={picked.has(student.id)}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(student.id);
                      else next.delete(student.id);
                      setPicked(next);
                    }}
                  />
                  <span className="min-w-0 flex-1 truncate text-[15px] text-text-primary">{student.name}</span>
                  <span className="shrink-0 text-xs text-text-tertiary">
                    {student.class?.name ?? "반 없음"}
                    {student.status === "PAUSED" ? " · 휴원" : ""}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : null}

        {targets.length > 0 && base > 0 ? (
          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <p className="text-sm font-medium text-text-secondary">{billed.length}명</p>
              <p className="text-sm text-text-secondary">
                합계 <span className="text-base font-bold tabular-nums text-text-primary">{won(total)}</span>
              </p>
            </div>
            <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-xl border border-line">
              {targets.map((student) => {
                const changed = amountOf(student.id) !== base;
                return (
                  <li key={student.id} className="flex items-center gap-2 px-3 py-2">
                    <p className="min-w-0 flex-1 truncate text-[15px] text-text-primary">{student.name}</p>
                    {editingId === student.id ? (
                      <Input
                        autoFocus
                        aria-label={`${student.name} 금액`}
                        inputMode="numeric"
                        className="h-10 w-28 text-right"
                        value={overrides[student.id] ?? String(base)}
                        onChange={(e) => setOverrides({ ...overrides, [student.id]: e.target.value })}
                        onBlur={() => setEditingId(null)}
                        onKeyDown={(e) => e.key === "Enter" && setEditingId(null)}
                      />
                    ) : (
                      <button
                        type="button"
                        aria-label={`${student.name} 금액 바꾸기`}
                        onClick={() => setEditingId(student.id)}
                        className={cn(
                          "min-h-10 rounded-lg px-2 text-right text-[15px] font-semibold tabular-nums underline decoration-dotted underline-offset-4",
                          changed ? "text-primary" : "text-text-primary"
                        )}
                      >
                        {amountOf(student.id) > 0 ? won(amountOf(student.id)) : "청구 안 함"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="mt-1.5 text-xs text-text-tertiary">금액을 누르면 원생마다 바꿀 수 있어요(0원이면 빠져요).</p>
          </div>
        ) : null}

        {title.trim() && base > 0 && billed[0] ? (
          <KakaoPreview
            code="INVOICE"
            values={invoicePreviewValues({
              academyName: academy.name,
              studentName: billed[0].name,
              billingMonth: "",
              title: title.trim(),
              amount: amountOf(billed[0].id),
              dueDate: dueDate || null,
            })}
            caption={`예: ${billed[0].name} 학부모가 받을 카카오톡`}
          />
        ) : null}
        {create.error ? <Notice tone="danger">{errorText(create.error)}</Notice> : null}
        {!academy.hasBankAccount ? <Notice tone="warning">입금 계좌를 먼저 등록해 주세요(수강료 화면 위쪽).</Notice> : null}
        <Button size="lg" className="w-full" disabled={!ready || create.isPending || !academy.hasBankAccount} onClick={() => create.mutate(true)}>
          <Send size={18} /> {billed.length}명에게 보내기
        </Button>
        <Button variant="ghost" className="w-full" disabled={!ready || create.isPending} onClick={() => create.mutate(false)}>
          청구서만 만들고 나중에 보내기
        </Button>
      </div>
    </Sheet>
  );
}

/** 한 항목의 원생별 청구서 */
function ChargeDetail({ academy, charge, onBack }: { academy: StudioAcademy; charge: ChargeItem; onBack: () => void }) {
  const queryClient = useQueryClient();
  const [moreFor, setMoreFor] = useState<Invoice | null>(null);
  const [pending, setPending] = useState<
    | { kind: "remind" | "send"; ids: string[] }
    | { kind: "mismatch"; invoice: Invoice }
    | { kind: "cancelOne"; invoice: Invoice }
    | { kind: "cancelAll" }
    | { kind: "bulkPaid"; invoices: Invoice[] }
    | null
  >(null);
  const isDesktop = useIsDesktop();
  const [failedSheet, setFailedSheet] = useState<Invoice[] | null>(null);
  // 버튼을 누른 결과(누구에게 무엇을 했는지)를 화면 아래에 바로 알린다
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const detail = useQuery({
    queryKey: ["studio-charge", charge.id],
    queryFn: () => api.get<{ invoices: Invoice[] }>(`/studio/charges/${charge.id}`),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["studio-charge", charge.id] });
    void queryClient.invalidateQueries({ queryKey: ["studio-charges", academy.id] });
    void queryClient.invalidateQueries({ queryKey: ["studio-invoices", academy.id] });
  };
  const onError = (error: unknown) => setToast({ tone: "danger", text: errorText(error) });

  const send = useMutation({
    mutationFn: async (jobs: Array<{ ids: string[]; mode: "send" | "remind" }>) => {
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
  const cancelAll = useMutation({
    mutationFn: () => api.post<{ cancelled: number; kept: number }>(`/studio/charges/${charge.id}/cancel`, {}),
    onSuccess: (data) => {
      setPending(null);
      setToast({ tone: "success", text: `미납 ${data.cancelled}건을 취소했어요${data.kept ? ` · 입금 알림·완납 ${data.kept}건은 그대로예요` : ""}. 학부모에게 메시지는 가지 않아요.` });
      refresh();
    },
    onError,
  });

  const bulkPaid = useBulkPaid({
    onToast: setToast,
    onDone: () => {
      setPending(null);
      refresh();
    },
    onError,
  });

  const invoices = (detail.data?.invoices ?? []).filter((invoice) => invoice.status !== "CANCELLED");
  const unpaid = invoices.filter((invoice) => invoice.status === "UNPAID");
  const failed = unpaid.filter(failedSend);
  const unsent = unpaid.filter((invoice) => !invoice.sentAt && !invoice.lastSendFailedAt);
  // 다시 안내는 납부기한이 지난(기한이 없으면 보낸 뒤) 미납에만
  const remindable = unpaid.filter(overdue);
  const busy = send.isPending || update.isPending || cancelAll.isPending || bulkPaid.isPending;
  const jobsFor = (list: Invoice[]) => [
    { ids: list.filter((invoice) => !invoice.sentAt).map((invoice) => invoice.id), mode: "send" as const },
    { ids: list.filter((invoice) => invoice.sentAt).map((invoice) => invoice.id), mode: "remind" as const },
  ];

  let primary: { label: string; danger?: boolean; onClick: () => void } | null = null;
  if (failed.length) primary = { label: `보내지 못한 ${failed.length}건 확인하고 다시 보내기`, danger: true, onClick: () => setFailedSheet(failed) };
  else if (unsent.length) primary = { label: `안 보낸 ${unsent.length}건 보내기`, onClick: () => setPending({ kind: "send", ids: unsent.map((i) => i.id) }) };
  else if (remindable.length) primary = { label: `미납 ${remindable.length}명에게 다시 안내하기`, onClick: () => setPending({ kind: "remind", ids: remindable.map((i) => i.id) }) };

  const onPrimaryRow = (invoice: Invoice) => {
    if (failedSend(invoice)) return setFailedSheet([invoice]);
    if (invoice.status === "REPORTED") {
      if (invoice.depositorMismatch) return setPending({ kind: "mismatch", invoice });
      return update.mutate({ invoice, body: { status: "PAID" } });
    }
    // 한 명에게 보내기·다시 안내도 누가 받는지 확인한 뒤 보낸다
    setPending({ kind: invoice.sentAt ? "remind" : "send", ids: [invoice.id] });
  };
  const pendingSend = pending?.kind === "remind" || pending?.kind === "send" ? pending : null;
  const pendingNames = pendingSend ? invoices.filter((invoice) => pendingSend.ids.includes(invoice.id)).map((invoice) => invoice.student.name) : [];
  const what = pendingSend?.kind === "remind" ? "다시 안내를" : "납부 안내를";
  const confirmTitle = !pendingSend
    ? ""
    : pendingNames.length === 1
      ? `${pendingNames[0]} 학부모에게만 ${what} 보낼까요?`
      : `${pendingSend.kind === "remind" ? "미납 " : ""}${pendingSend.ids.length}명에게 ${what} 보낼까요?`;

  return (
    <>
      <button type="button" onClick={onBack} className="mt-4 flex min-h-11 items-center gap-1 text-sm font-medium text-text-secondary hover:text-text-primary">
        <ChevronLeft size={18} /> 추가 청구 목록
      </button>
      <Card className="mt-1">
        <p className="text-sm text-text-secondary">{charge.title}</p>
        <p className="mt-1 text-3xl font-bold tabular-nums text-text-primary">{won(charge.outstandingAmount)}</p>
        <p className="mt-2 text-sm text-text-secondary">
          아직 받을 돈 · {charge.count}명 중 <span className="font-semibold text-success">{charge.paidCount}명 완납</span>
          {charge.dueDate ? ` · ${shortDate(charge.dueDate)}까지` : ""}
        </p>
      </Card>
      {detail.isLoading ? <Skeleton className="mt-4 h-40" /> : null}
      {isDesktop ? (
        invoices.length > 0 ? (
          <div className="mt-4">
            <InvoiceTable
              invoices={invoices}
              busy={busy}
              onPrimary={onPrimaryRow}
              onMore={setMoreFor}
              onBulkPaid={(list) => setPending({ kind: "bulkPaid", invoices: list })}
              onBulkSend={(ids, mode) => setPending({ kind: mode, ids })}
            />
          </div>
        ) : null
      ) : (
        <ul className="mt-4 space-y-2">
          {invoices.map((invoice) => (
            <InvoiceRow key={invoice.id} invoice={invoice} busy={busy} onMore={() => setMoreFor(invoice)} onPrimary={() => onPrimaryRow(invoice)} />
          ))}
        </ul>
      )}
      {unpaid.length > 0 ? (
        <Button variant="ghost" className="mt-3 w-full text-danger" onClick={() => setPending({ kind: "cancelAll" })}>
          미납 {unpaid.length}건 청구 취소
        </Button>
      ) : null}

      {primary ? (
        <>
          <div className="h-24" aria-hidden="true" />
          <StickyActionBar>
            <Button size="lg" variant={primary.danger ? "danger" : "primary"} className="w-full" disabled={busy} onClick={primary.onClick}>
              {primary.danger ? <RotateCw size={18} /> : <Send size={18} />}
              {primary.label}
            </Button>
          </StickyActionBar>
        </>
      ) : null}

      <ConfirmSheet
        open={pendingSend !== null}
        title={confirmTitle}
        description={
          pendingSend
            ? `받는 원생: ${pendingNames.join(", ")}${pendingSend.kind === "remind" ? " · 입금 알림을 보낸 학부모에게는 가지 않아요." : ""}`
            : undefined
        }
        confirmLabel={`${pendingSend?.kind === "remind" ? "다시 안내" : "납부 안내"} ${pendingSend?.ids.length ?? 0}건 보내기`}
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={() => pendingSend && send.mutate([{ ids: pendingSend.ids, mode: pendingSend.kind }])}
      />
      <FailedSendSheet
        key={failedSheet ? failedSheet.map((invoice) => invoice.id).join() : "none"}
        academyName={academy.name}
        invoices={failedSheet ? invoices.filter((invoice) => failedSheet.some((item) => item.id === invoice.id)) : []}
        open={failedSheet !== null}
        busy={busy}
        onClose={() => setFailedSheet(null)}
        onRetry={(list) => send.mutate(jobsFor(list))}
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
        open={pending?.kind === "mismatch"}
        title="입금자명이 이름과 달라요"
        description={
          pending?.kind === "mismatch"
            ? `학부모가 알린 입금자명은 ${pending.invoice.depositorName}이에요. 통장에서 이 이름으로 ${won(pending.invoice.amount)}이 들어왔는지 확인했나요?`
            : undefined
        }
        confirmLabel="확인했어요, 입금 확인"
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={() => pending?.kind === "mismatch" && update.mutate({ invoice: pending.invoice, body: { status: "PAID" } })}
      />
      <ConfirmSheet
        open={pending?.kind === "cancelOne" || pending?.kind === "cancelAll"}
        tone="danger"
        title={pending?.kind === "cancelOne" ? `${pending.invoice.student.name} 청구를 취소할까요?` : `${charge.title} 미납 ${unpaid.length}건을 취소할까요?`}
        description="학부모의 결제 안내 링크도 더 이상 열리지 않아요. 입금 알림·완납은 그대로예요."
        confirmLabel="청구 취소"
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={() => {
          if (pending?.kind === "cancelOne") update.mutate({ invoice: pending.invoice, body: { status: "CANCELLED" } });
          else cancelAll.mutate();
        }}
      />
      <InvoiceActionsSheet
        invoice={moreFor}
        busy={busy}
        onClose={() => setMoreFor(null)}
        onUpdate={(status) => moreFor && update.mutate({ invoice: moreFor, body: { status } })}
        onChangeAmount={(amount, note) => moreFor && update.mutate({ invoice: moreFor, body: { amount, note: note || undefined } })}
        onCancel={() => {
          if (moreFor) setPending({ kind: "cancelOne", invoice: moreFor });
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

/** PC 추가 청구 목록: 항목별 인원·완납·남은 돈·할 일을 열로 */
function ChargesTable({ list, onOpen }: { list: ChargeItem[]; onOpen: (id: string) => void }) {
  return (
    <div className="overflow-x-auto rounded-2xl bg-surface shadow-card">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-text-secondary">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-medium">항목</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">1인 금액</th>
            <th scope="col" className="px-3 py-2.5 font-medium">청구일</th>
            <th scope="col" className="px-3 py-2.5 font-medium">기한</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">완납</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">받은 돈</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">남은 돈</th>
            <th scope="col" className="px-3 py-2.5 font-medium">확인할 것</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {list.map((item) => (
            <tr key={item.id} className="cursor-pointer hover:bg-surface-muted" onClick={() => onOpen(item.id)}>
              <td className="px-4 py-3">
                <button
                  type="button"
                  className={cn("font-semibold hover:underline", item.cancelled ? "text-text-tertiary line-through" : "text-text-primary")}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpen(item.id);
                  }}
                >
                  {item.title}
                </button>
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{won(item.amount)}</td>
              <td className="whitespace-nowrap px-3 py-3 tabular-nums text-text-secondary">{shortDate(item.createdAt)}</td>
              <td className="whitespace-nowrap px-3 py-3 tabular-nums text-text-secondary">{item.dueDate ? shortDate(item.dueDate) : "-"}</td>
              <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                {item.cancelled ? <span className="text-text-tertiary">취소됨</span> : `${item.paidCount} / ${item.count}명`}
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-success">{won(item.paidAmount)}</td>
              <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums">{item.cancelled ? "-" : won(item.outstandingAmount)}</td>
              <td className="px-3 py-3">
                <span className="flex flex-wrap gap-1">
                  {item.failedCount > 0 ? <StatusBadge tone="danger">발송 실패 {item.failedCount}</StatusBadge> : null}
                  {item.reportedCount > 0 ? <StatusBadge tone="warning">입금 알림 {item.reportedCount}</StatusBadge> : null}
                  {!item.cancelled && item.unpaidCount > 0 ? <StatusBadge tone="neutral">미납 {item.unpaidCount}</StatusBadge> : null}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ExtraChargesBoard({ academy }: { academy: StudioAcademy }) {
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [result, setResult] = useState<Result>(null);
  const charges = useQuery({
    queryKey: ["studio-charges", academy.id],
    queryFn: () => api.get<ChargeItem[]>(`/studio/academies/${academy.id}/charges`),
  });
  const list = charges.data ?? [];
  const current = list.find((item) => item.id === selected);
  const isDesktop = useIsDesktop();

  if (current) return <ChargeDetail academy={academy} charge={current} onBack={() => setSelected(null)} />;

  return (
    <>
      {result ? (
        <Notice tone={result.tone} className="mt-4" onClose={() => setResult(null)}>
          {result.text}
        </Notice>
      ) : null}
      {charges.isLoading ? <Skeleton className="mt-4 h-40" /> : null}
      {charges.error ? <Notice tone="danger" className="mt-4">{errorText(charges.error)}</Notice> : null}
      {!charges.isLoading && list.length === 0 ? (
        <EmptyState
          className="mt-5"
          icon={<ReceiptText size={22} />}
          title="추가 청구가 없어요"
          description="대회비, 유니폼비, 심사비처럼 한 번만 받는 돈을 반이나 원생을 골라 청구할 수 있어요. 입금 확인과 미납 다시 안내는 수강료와 같아요."
          action={<Button onClick={() => setCreating(true)}>추가 청구 만들기</Button>}
        />
      ) : null}
      {list.length > 0 ? (
        <Section title="추가 청구">
          {isDesktop ? (
            <ChargesTable list={list} onOpen={setSelected} />
          ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
            {list.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => setSelected(item.id)} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-muted">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className={cn("truncate text-[15px] font-semibold", item.cancelled ? "text-text-tertiary line-through" : "text-text-primary")}>{item.title}</span>
                      {item.failedCount > 0 ? <StatusBadge tone="danger">발송 실패 {item.failedCount}</StatusBadge> : null}
                      {item.reportedCount > 0 ? <StatusBadge tone="warning">입금 알림 {item.reportedCount}</StatusBadge> : null}
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-text-secondary">
                      {item.cancelled
                        ? "취소됨"
                        : `${item.count}명 중 ${item.paidCount}명 완납 · 남은 돈 ${won(item.outstandingAmount)}`}
                    </span>
                    <span className="mt-0.5 block text-xs text-text-tertiary">
                      {shortDate(item.createdAt)} 청구{item.dueDate ? ` · ${shortDate(item.dueDate)}까지` : ""}
                    </span>
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
                </button>
              </li>
            ))}
          </ul>
          )}
        </Section>
      ) : null}

      {list.length > 0 ? (
        <>
          <div className="h-24" aria-hidden="true" />
          <StickyActionBar>
            <Button size="lg" className="w-full" onClick={() => setCreating(true)}>
              <Plus size={18} /> 추가 청구 만들기
            </Button>
          </StickyActionBar>
        </>
      ) : null}

      <CreateChargeSheet
        key={String(creating)}
        academy={academy}
        open={creating}
        onClose={() => setCreating(false)}
        onDone={(r) => {
          setCreating(false);
          setResult(r);
        }}
      />
    </>
  );
}
