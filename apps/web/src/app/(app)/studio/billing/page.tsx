"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Copy, Landmark, Send, BellRing, Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StudioPageShell } from "@/components/studio/StudioPageShell";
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

const statusLabel: Record<InvoiceStatus, string> = {
  UNPAID: "미납",
  REPORTED: "입금 확인 필요",
  PAID: "완납",
  CANCELLED: "취소",
};
const statusStyle: Record<InvoiceStatus, string> = {
  UNPAID: "bg-rose-50 text-rose-500",
  REPORTED: "bg-amber-50 text-accent",
  PAID: "bg-emerald-50 text-secondary",
  CANCELLED: "bg-slate-100 text-slate-500",
};

const inputClass =
  "w-full rounded-[14px] border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary";

function BankAccountForm({ academy, onDone }: { academy: StudioAcademy; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    bankName: academy.bankName ?? "",
    bankAccount: academy.bankAccount ?? "",
    bankHolder: academy.bankHolder ?? "",
  });
  const save = useMutation({
    mutationFn: () => api.patch(`/studio/academies/${academy.id}/bank-account`, form),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      void queryClient.invalidateQueries({ queryKey: ["studio-invoices", academy.id] });
      onDone();
    },
  });

  return (
    <Card className="mt-3 space-y-2.5 p-5">
      <div className="flex items-center gap-2">
        <Landmark size={16} className="text-primary" />
        <p className="text-sm font-semibold text-text-primary">수강료 입금 계좌</p>
      </div>
      <p className="text-xs text-text-secondary">학부모에게 보내는 결제 안내 페이지에 표시됩니다.</p>
      <input className={inputClass} placeholder="은행 (예: 국민은행)" value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} />
      <input className={inputClass} placeholder="계좌번호" inputMode="numeric" value={form.bankAccount} onChange={(e) => setForm({ ...form, bankAccount: e.target.value })} />
      <input className={inputClass} placeholder="예금주" value={form.bankHolder} onChange={(e) => setForm({ ...form, bankHolder: e.target.value })} />
      {save.error instanceof Error ? <p className="text-xs text-rose-500">{save.error.message}</p> : null}
      <Button className="w-full" disabled={!form.bankName || !form.bankAccount || !form.bankHolder || save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? "저장 중..." : "계좌 저장"}
      </Button>
    </Card>
  );
}

function InvoiceRow({
  invoice,
  busy,
  onUpdate,
  onRemind,
}: {
  invoice: Invoice;
  busy: boolean;
  onUpdate: (status: InvoiceStatus) => void;
  onRemind: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invoice.payUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("결제 안내 링크", invoice.payUrl);
    }
  };

  return (
    <Card padding="sm" className="px-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-sm font-semibold text-text-primary">{invoice.student.name}</p>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusStyle[invoice.status]}`}>
              {statusLabel[invoice.status]}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-text-secondary">
            {invoice.student.class?.name ?? "반 미지정"}
            {invoice.sentAt ? ` · 안내 ${shortDate(invoice.sentAt)}` : " · 미발송"}
            {invoice.remindCount > 0 ? ` · 독촉 ${invoice.remindCount}회` : ""}
          </p>
          {invoice.status === "REPORTED" ? (
            <p className="mt-1 text-[11px] font-medium text-accent">
              입금자 {invoice.depositorName} · {shortDate(invoice.reportedAt)} 입금 알림
            </p>
          ) : null}
          {invoice.status === "PAID" ? (
            <p className="mt-1 text-[11px] text-secondary">{shortDate(invoice.paidAt)} 입금 확인</p>
          ) : null}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-bold text-text-primary">{won(invoice.amount)}</p>
          <button onClick={copy} className="mt-1 inline-flex items-center gap-1 text-[11px] text-text-secondary">
            {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "복사됨" : "링크"}
          </button>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap justify-end gap-1.5">
        {invoice.status === "UNPAID" || invoice.status === "REPORTED" ? (
          <Button size="sm" variant="secondary" className="px-3 py-1.5 text-xs" disabled={busy} onClick={() => onUpdate("PAID")}>
            입금 확인
          </Button>
        ) : null}
        {invoice.status === "UNPAID" && invoice.sentAt ? (
          <Button size="sm" variant="outline" className="gap-1 px-3 py-1.5 text-xs" disabled={busy} onClick={onRemind}>
            <BellRing size={12} /> 독촉
          </Button>
        ) : null}
        {invoice.status === "PAID" || invoice.status === "REPORTED" || invoice.status === "CANCELLED" ? (
          <Button size="sm" variant="ghost" className="px-3 py-1.5 text-xs" disabled={busy} onClick={() => onUpdate("UNPAID")}>
            미납으로 되돌리기
          </Button>
        ) : null}
        {invoice.status === "UNPAID" ? (
          <Button
            size="sm"
            variant="ghost"
            className="px-3 py-1.5 text-xs text-slate-400"
            disabled={busy}
            onClick={() => window.confirm(`${invoice.student.name} 청구를 취소할까요?`) && onUpdate("CANCELLED")}
          >
            취소
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

function BillingBoard({ academy }: { academy: StudioAcademy }) {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(currentMonth());
  const [dueDate, setDueDate] = useState("");
  const [showBank, setShowBank] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const queryKey = ["studio-invoices", academy.id, month];

  const board = useQuery({
    queryKey,
    queryFn: () => api.get<InvoiceBoard>(`/studio/academies/${academy.id}/invoices`, { month }),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["studio-invoices", academy.id] });
  const onError = (error: unknown) =>
    setNotice({ tone: "error", text: error instanceof Error ? error.message : "요청에 실패했습니다." });

  const describeSend = (label: string, result: SendResult) => {
    const parts = [`${label} ${result.sent}건 발송`];
    if (result.failed.length) parts.push(`실패 ${result.failed.length}건`);
    if (result.skipped.length) parts.push(`제외 ${result.skipped.length}건`);
    return parts.join(" · ");
  };

  const generate = useMutation({
    mutationFn: (send: boolean) =>
      api.post<{ created: number; alreadyExists: number; skippedNoFee: string[]; send: SendResult | null }>(
        `/studio/academies/${academy.id}/invoices/generate`,
        { month, dueDate: dueDate || undefined, send },
      ),
    onSuccess: (data) => {
      const parts = [`청구서 ${data.created}건 생성`];
      if (data.send) parts.push(describeSend("안내", data.send));
      if (data.skippedNoFee.length) parts.push(`수강료 미설정으로 제외: ${data.skippedNoFee.join(", ")}`);
      setNotice({ tone: "ok", text: parts.join(" · ") });
      refresh();
    },
    onError,
  });

  const send = useMutation({
    mutationFn: ({ ids, mode }: { ids: string[]; mode: "send" | "remind" }) =>
      api.post<SendResult>(`/studio/invoices/${mode}`, { invoiceIds: ids }).then((result) => ({ result, mode })),
    onSuccess: ({ result, mode }) => {
      setNotice({ tone: result.failed.length ? "error" : "ok", text: describeSend(mode === "send" ? "청구 안내" : "독촉", result) });
      refresh();
    },
    onError,
  });

  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: InvoiceStatus }) => api.patch(`/studio/invoices/${id}`, { status }),
    onSuccess: refresh,
    onError,
  });

  const data = board.data;
  const invoices = data?.invoices ?? [];
  const unsent = invoices.filter((invoice) => invoice.status === "UNPAID" && !invoice.sentAt);
  const remindable = invoices.filter((invoice) => invoice.status === "UNPAID" && invoice.sentAt);
  const busy = generate.isPending || send.isPending || update.isPending;
  const hasBank = data?.academy.hasBankAccount ?? academy.hasBankAccount;

  return (
    <>
      <div className="mt-4 flex items-center justify-between">
        <button className="rounded-full bg-white/80 p-2" aria-label="이전 달" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft size={16} />
        </button>
        <p className="text-base font-bold text-text-primary">{monthLabel(month)}</p>
        <button className="rounded-full bg-white/80 p-2" aria-label="다음 달" onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight size={16} />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Card padding="sm" className="text-center">
          <p className="text-lg font-bold text-secondary">{data?.summary.paidCount ?? 0}<span className="text-xs text-text-secondary">/{data?.summary.count ?? 0}</span></p>
          <p className="text-[11px] text-text-secondary">완납</p>
        </Card>
        <Card padding="sm" className="text-center">
          <p className="text-lg font-bold text-accent">{data?.summary.reportedCount ?? 0}</p>
          <p className="text-[11px] text-text-secondary">입금 확인 필요</p>
        </Card>
        <Card padding="sm" className="text-center">
          <p className="text-sm font-bold leading-7 text-rose-500">{won(data?.summary.outstandingAmount ?? 0)}</p>
          <p className="text-[11px] text-text-secondary">미수금</p>
        </Card>
      </div>

      {!hasBank || showBank ? (
        <BankAccountForm academy={academy} onDone={() => setShowBank(false)} />
      ) : (
        <button className="mt-2 text-[11px] text-text-secondary underline" onClick={() => setShowBank(true)}>
          입금 계좌: {academy.bankName} {academy.bankAccount} ({academy.bankHolder}) · 변경
        </button>
      )}

      {notice ? (
        <p className={`mt-3 rounded-[18px] px-4 py-3 text-sm ${notice.tone === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-500"}`}>
          {notice.text}
        </p>
      ) : null}

      {data && data.notBilled.length > 0 ? (
        <Card className="mt-3 space-y-2.5 p-5">
          <p className="text-sm font-semibold text-text-primary">
            {monthLabel(month)} 청구가 없는 재원생 {data.notBilled.length}명
          </p>
          <p className="text-xs text-text-secondary">
            {data.notBilled.slice(0, 6).map((student) => student.name).join(", ")}
            {data.notBilled.length > 6 ? ` 외 ${data.notBilled.length - 6}명` : ""}
          </p>
          <label className="block text-xs text-text-secondary">
            납부기한 (선택)
            <input type="date" className={`${inputClass} mt-1`} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <Button className="flex-1 gap-1.5" disabled={busy || !hasBank} onClick={() => generate.mutate(true)}>
              <Send size={14} /> 청구서 만들고 바로 안내
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => generate.mutate(false)}>
              만들기만
            </Button>
          </div>
          {!hasBank ? <p className="text-[11px] text-accent">바로 안내하려면 입금 계좌를 먼저 등록해 주세요.</p> : null}
        </Card>
      ) : null}

      {unsent.length > 0 || remindable.length > 0 ? (
        <div className="mt-3 flex gap-2">
          {unsent.length > 0 ? (
            <Button size="sm" className="flex-1 gap-1.5" disabled={busy || !hasBank} onClick={() => send.mutate({ ids: unsent.map((i) => i.id), mode: "send" })}>
              <Send size={13} /> 미발송 {unsent.length}건 안내
            </Button>
          ) : null}
          {remindable.length > 0 ? (
            <Button size="sm" variant="outline" className="flex-1 gap-1.5" disabled={busy} onClick={() => send.mutate({ ids: remindable.map((i) => i.id), mode: "remind" })}>
              <BellRing size={13} /> 미납 {remindable.length}건 독촉
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 space-y-2">
        {board.isLoading ? <div className="soft-card h-24 animate-pulse rounded-[20px]" /> : null}
        {!board.isLoading && invoices.length === 0 && data?.notBilled.length === 0 ? (
          <Card className="py-10 text-center text-sm text-text-secondary">
            재원생이 없습니다. 원생 명단에서 원생을 먼저 등록해 주세요.
          </Card>
        ) : null}
        {invoices.map((invoice) => (
          <InvoiceRow
            key={invoice.id}
            invoice={invoice}
            busy={busy}
            onUpdate={(status) => update.mutate({ id: invoice.id, status })}
            onRemind={() => send.mutate({ ids: [invoice.id], mode: "remind" })}
          />
        ))}
      </div>
    </>
  );
}

export default function StudioBillingPage() {
  return (
    <StudioPageShell title="월 수납" description="청구서 발송, 입금 확인, 미납 독촉을 한 화면에서.">
      {(academy) => <BillingBoard key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}
