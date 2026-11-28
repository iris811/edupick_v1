"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, MoreHorizontal } from "lucide-react";
import { type BadgeTone, StatusBadge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice, Sheet } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { type Invoice, type InvoiceStatus, shortDate, won } from "@/lib/studio";
import { cn } from "@/lib/utils";

/** 수납 화면(월 수강료·추가 청구)이 함께 쓰는 청구서 줄과 ‘더보기’ 시트 */

export const statusMeta: Record<InvoiceStatus, { label: string; tone: BadgeTone }> = {
  UNPAID: { label: "미납", tone: "danger" },
  REPORTED: { label: "입금 알림", tone: "warning" },
  PAID: { label: "완납", tone: "success" },
  CANCELLED: { label: "취소", tone: "neutral" },
};

export const toAmount = (value: string) => Number(value.replace(/[^\d]/g, ""));
export const failedSend = (invoice: Invoice) => invoice.status === "UNPAID" && Boolean(invoice.lastSendFailedAt);

export function invoiceMeta(invoice: Invoice) {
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

export function InvoiceRow({ invoice, busy, onPrimary, onMore }: { invoice: Invoice; busy: boolean; onPrimary: () => void; onMore: () => void }) {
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

export function InvoiceActionsSheet({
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
              <Field label={invoice.title ? "금액(원)" : "이번 달 금액(원)"}>
                <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
              <Field label="바꾼 이유" optional hint="학부모 결제 안내 페이지에 함께 보여요.">
                <Input value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} placeholder={invoice.title ? "예: 유니폼 2벌" : "예: 12월 보강 1회 차감"} />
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
              {invoice.title ? "금액 바꾸기" : "이번 달 금액 바꾸기"}
            </Button>
          )
        ) : null}
        <Field label="결제 안내 링크" hint="학부모와의 카카오톡 대화방 등에 직접 붙여 넣을 때 쓰세요.">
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
