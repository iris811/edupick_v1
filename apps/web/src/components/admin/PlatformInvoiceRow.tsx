"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Notice, Sheet } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { api } from "@/lib/api";
import { dateOnly, dateTime, errorText, won } from "@/lib/admin";
import { type AcademyPlan, planLabel } from "@/lib/plans";
import { PLATFORM_INVOICE_STATUS_LABEL, PLATFORM_INVOICE_STATUS_TONE, type PlatformInvoiceStatus, periodText } from "@/lib/subscription";

export interface AdminPlatformInvoice {
  id: string;
  academyId: string | null;
  academyName: string;
  bizNo: string | null;
  plan: AcademyPlan;
  periodStart: string;
  periodEnd: string;
  supplyAmount: number;
  vatAmount: number;
  amount: number;
  status: PlatformInvoiceStatus;
  dueDate: string;
  reportedAt: string | null;
  depositorName: string | null;
  paidAt: string | null;
  confirmedBy: string | null;
  taxInvoiceAt: string | null;
  overdueNotifiedAt: string | null;
  downgradedAt: string | null;
  memo: string | null;
  stage: "NONE" | "OVERDUE" | "DOWNGRADE";
}

type Action = "CONFIRM" | "UNCONFIRM" | "VOID" | "TAX_INVOICE";

const ACTION_LABEL: Record<Action, string> = {
  CONFIRM: "입금 확인",
  UNCONFIRM: "확인 되돌리기",
  VOID: "면제·취소",
  TAX_INVOICE: "세금계산서 발행 표시",
};

/** 이용료 청구서 한 줄 + 처리(이유 필수, 작업 기록) */
export function PlatformInvoiceRow({ invoice, showAcademy = true, onChanged }: { invoice: AdminPlatformInvoice; showAcademy?: boolean; onChanged: (text: string) => void }) {
  const [action, setAction] = useState<Action | null>(null);
  const overdue = invoice.stage !== "NONE";
  const actions: Action[] =
    invoice.status === "PAID"
      ? ["TAX_INVOICE", "UNCONFIRM"]
      : invoice.status === "VOID"
        ? ["UNCONFIRM"]
        : ["CONFIRM", "VOID"];
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-text-primary">
            {showAcademy ? (
              invoice.academyId ? (
                <Link href={`/admin/academies/${invoice.academyId}`} className="hover:underline">
                  {invoice.academyName}
                </Link>
              ) : (
                `${invoice.academyName}(탈퇴)`
              )
            ) : null}
            <span className={showAcademy ? "ml-2 tabular-nums" : "tabular-nums"}>{won(invoice.amount)}</span>
            <span className="ml-1 text-sm font-normal text-text-tertiary">
              ({planLabel(invoice.plan)} · 공급가 {won(invoice.supplyAmount)})
            </span>
          </p>
          <p className="mt-0.5 text-sm text-text-secondary">
            {periodText(invoice.periodStart, invoice.periodEnd)} · 납부일 {dateOnly(invoice.dueDate)}
            {invoice.bizNo ? ` · 사업자 ${invoice.bizNo}` : ""}
          </p>
          {invoice.reportedAt ? (
            <p className="mt-0.5 text-sm text-text-secondary">
              입금 알림 {dateTime(invoice.reportedAt)} · 입금자명 <b className="text-text-primary">{invoice.depositorName}</b>
            </p>
          ) : null}
          {invoice.paidAt ? <p className="mt-0.5 text-sm text-text-secondary">입금 확인 {dateTime(invoice.paidAt)} ({invoice.confirmedBy})</p> : null}
          {invoice.downgradedAt ? <p className="mt-0.5 text-sm font-semibold text-danger">미납으로 요금제 내림 {dateTime(invoice.downgradedAt)} · 입금 확인하면 되돌려요</p> : null}
          {invoice.memo ? <p className="mt-0.5 text-sm text-text-tertiary">메모: {invoice.memo}</p> : null}
        </div>
        <span className="flex flex-wrap gap-1">
          <StatusBadge tone={overdue ? "danger" : PLATFORM_INVOICE_STATUS_TONE[invoice.status]}>
            {invoice.stage === "DOWNGRADE" ? "미납·유예 끝" : overdue ? "미납" : PLATFORM_INVOICE_STATUS_LABEL[invoice.status]}
          </StatusBadge>
          {invoice.status === "PAID" ? <StatusBadge tone={invoice.taxInvoiceAt ? "success" : "warning"}>{invoice.taxInvoiceAt ? "계산서 발행" : "계산서 전"}</StatusBadge> : null}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {actions.map((item) => (
          <Button key={item} size="sm" variant={item === "CONFIRM" ? "primary" : "outline"} onClick={() => setAction(item)}>
            {item === "TAX_INVOICE" && invoice.taxInvoiceAt ? "계산서 표시 지우기" : ACTION_LABEL[item]}
          </Button>
        ))}
      </div>
      {action ? <ActionSheet invoice={invoice} action={action} onClose={() => setAction(null)} onDone={(text) => { setAction(null); onChanged(text); }} /> : null}
    </li>
  );
}

function ActionSheet({ invoice, action, onClose, onDone }: { invoice: AdminPlatformInvoice; action: Action; onClose: () => void; onDone: (text: string) => void }) {
  const [reason, setReason] = useState(action === "CONFIRM" ? `통장 입금 확인(${invoice.depositorName ?? invoice.academyName})` : "");
  const [memo, setMemo] = useState(invoice.memo ?? "");
  const save = useMutation({
    mutationFn: () => api.patch<{ restored: boolean }>(`/admin/platform-invoices/${invoice.id}`, { action, reason, memo }),
    onSuccess: (result) => onDone(`${invoice.academyName}: ${ACTION_LABEL[action]}${result.restored ? " · 요금제를 에듀픽 셔틀로 되돌렸어요" : ""}`),
  });
  return (
    <Sheet open onClose={onClose} title={ACTION_LABEL[action]} description={`${invoice.academyName} · ${won(invoice.amount)} · ${periodText(invoice.periodStart, invoice.periodEnd)}`}>
      <div className="space-y-3">
        {action === "CONFIRM" ? <Notice tone="info">통장에 {won(invoice.amount)}이 들어왔는지 보고 눌러 주세요. 미납으로 내린 요금제가 있으면 되돌려요.</Notice> : null}
        {action === "VOID" ? <Notice tone="warning">이 기간 이용료를 받지 않아요(파일럿·장애 보상 등). 미납으로 내린 요금제가 있으면 되돌려요.</Notice> : null}
        <Field label="이유(작업 기록에 남음)">
          <Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Field label="메모" optional>
          <Input value={memo} maxLength={500} onChange={(e) => setMemo(e.target.value)} placeholder="예: 세금계산서 승인번호" />
        </Field>
        {save.error ? <Notice tone="danger">{errorText(save.error)}</Notice> : null}
        <Button size="lg" className="w-full" disabled={reason.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "저장 중…" : ACTION_LABEL[action]}
        </Button>
      </div>
    </Sheet>
  );
}
