"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, MoreHorizontal } from "lucide-react";
import { type BadgeTone, StatusBadge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice, Sheet, type ToastMessage } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { type Invoice, type InvoiceStatus, type SendResult, shortDate, todayKst, won } from "@/lib/studio";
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

/** 한국 시간 'YYYY-MM-DD' */
const kstDate = (value: string) => new Date(new Date(value).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/**
 * 받을 돈의 상태. ‘미납’은 납부일이 지났을 때만 쓴다.
 * - UNSENT: 아직 안내를 안 보냄 · BEFORE_DUE: 안내를 보냈고 납부일 전(또는 당일) · OVERDUE: 납부일이 지남
 */
export type DueState = "FAILED" | "UNSENT" | "BEFORE_DUE" | "OVERDUE";
export function dueState(invoice: Invoice): DueState | null {
  if (invoice.status !== "UNPAID") return null;
  if (failedSend(invoice)) return "FAILED";
  if (!invoice.sentAt) return "UNSENT";
  if (invoice.dueDate && kstDate(invoice.dueDate) >= todayKst()) return "BEFORE_DUE";
  return "OVERDUE";
}
/** 다시 안내(납부일 지난 미납)를 보낼 수 있는지 */
export const overdue = (invoice: Invoice) => dueState(invoice) === "OVERDUE";

const nameList = (names: string[]) => (names.length > 3 ? `${names.slice(0, 3).join(", ")} 외 ${names.length - 3}명` : names.join(", "));

/**
 * 보내기·다시 안내 결과 알림. 누구에게 갔는지 이름으로 보여 줘서 ‘설마 모두에게 갔나?’ 하는 걱정이 없게 한다.
 * kind: 보낸 메시지 종류(제목·확인 버튼과 같은 말)
 */
export function sendToast(invoices: Invoice[], ids: string[], sent: SendResult, kind: "다시 안내" | "납부 안내" | "안내"): ToastMessage {
  const nameOf = (id: string) => invoices.find((invoice) => invoice.id === id)?.student.name ?? "원생";
  const failedIds = new Set(sent.failed.map((item) => item.invoiceId));
  const skippedIds = new Set(sent.skipped.map((item) => item.invoiceId));
  const sentNames = ids.filter((id) => !failedIds.has(id) && !skippedIds.has(id)).map(nameOf);
  const what = `${kind}를`;
  const parts: string[] = [];
  if (sent.sent > 0) {
    parts.push(
      sentNames.length === 1
        ? `${sentNames[0]} 학부모 한 명에게만 ${what} 보냈어요.`
        : `${sent.sent}명에게 ${what} 보냈어요: ${nameList(sentNames)}.`
    );
  }
  if (sent.failed.length) parts.push(`${nameList(sent.failed.map((item) => nameOf(item.invoiceId)))}에게는 보내지 못했어요(목록에 ‘발송 실패’로 표시).`);
  if (sent.skipped.length) parts.push(`보내지 않음: ${sent.skipped.map((item) => `${item.name}(${item.reason})`).join(", ")}.`);
  if (!parts.length) parts.push("보낸 메시지가 없어요.");
  return { tone: sent.failed.length ? "warning" : sent.sent ? "success" : "info", text: parts.join(" ") };
}

/** 청구서 상태·금액을 바꾼 뒤 알림. 학부모에게 메시지가 가지 않는다는 것도 함께 알린다 */
export function updateToast(invoice: Invoice, body: { status?: InvoiceStatus; amount?: number }): { text: string; undoStatus?: InvoiceStatus } {
  const who = invoice.student.name;
  if (body.amount !== undefined) return { text: `${who} 금액을 ${won(body.amount)}으로 바꿨어요. 학부모에게 새로 보내지는 않았어요.` };
  switch (body.status) {
    case "PAID":
      return {
        text: `${who} ${won(invoice.amount)} 입금 확인 완료 · ‘완납’으로 옮겼어요. 학부모에게 메시지는 가지 않아요.`,
        undoStatus: invoice.status,
      };
    case "UNPAID":
      return { text: `${who} 청구를 미납으로 되돌렸어요. 학부모에게 메시지는 가지 않아요.` };
    case "CANCELLED":
      return { text: `${who} 청구를 취소했어요. 학부모에게 메시지는 가지 않아요.`, undoStatus: invoice.status };
    case "REPORTED":
      return { text: `${who} 청구를 ‘입금 알림’으로 되돌렸어요.` };
    default:
      return { text: `${who} 청구를 바꿨어요.` };
  }
}

export function invoiceMeta(invoice: Invoice) {
  if (failedSend(invoice)) return invoice.lastSendError ?? "보내지 못했어요";
  if (invoice.status === "REPORTED") {
    return `입금자 ${invoice.depositorName ?? "-"} · ${shortDate(invoice.reportedAt)} 알림`;
  }
  if (invoice.status === "PAID") return `${shortDate(invoice.paidAt)} 입금 확인`;
  const state = dueState(invoice);
  const parts: string[] = [];
  if (invoice.dueDate) parts.push(state === "OVERDUE" ? `납부일 ${shortDate(invoice.dueDate)} 지남` : `납부일 ${shortDate(invoice.dueDate)}`);
  else parts.push(invoice.student.class?.name ?? "반 미지정");
  parts.push(invoice.sentAt ? `${shortDate(invoice.sentAt)} 안내` : "아직 안 보냄");
  if (invoice.remindCount > 0) {
    parts.push(
      invoice.autoRemindCount > 0 ? `다시 안내 ${invoice.remindCount}회(자동 ${invoice.autoRemindCount})` : `다시 안내 ${invoice.remindCount}회`
    );
  }
  return parts.join(" · ");
}

export function InvoiceRow({ invoice, busy, onPrimary, onMore }: { invoice: Invoice; busy: boolean; onPrimary: () => void; onMore: () => void }) {
  const state = dueState(invoice);
  const meta =
    state === "BEFORE_DUE"
      ? { label: "납부 전", tone: "info" as BadgeTone }
      : state === "UNSENT"
        ? { label: "안 보냄", tone: "neutral" as BadgeTone }
        : statusMeta[invoice.status];
  const failed = state === "FAILED";
  // 줄마다 다음 행동은 하나만. 납부일 전에는 할 일이 없다(다시 보내기는 ‘더보기’에)
  const primary = failed
    ? { label: "다시 보내기", variant: "danger" as const }
    : invoice.status === "REPORTED"
      ? { label: "입금 확인", variant: "primary" as const }
      : state === "UNSENT"
        ? { label: "보내기", variant: "secondary" as const }
        : state === "OVERDUE"
          ? { label: "다시 안내", variant: "secondary" as const }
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
  onResend,
}: {
  invoice: Invoice | null;
  busy: boolean;
  onClose: () => void;
  onUpdate: (status: InvoiceStatus) => void;
  onChangeAmount: (amount: number, note: string) => void;
  onCancel: () => void;
  /** 이미 보낸 안내를 한 번 더 보내기(확인 시트를 연다) */
  onResend?: () => void;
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
          {invoice.status === "UNPAID" && invoice.sentAt && onResend ? (
            <Button variant="outline" onClick={onResend}>
              {overdue(invoice) ? "입금 확인 부탁 다시 보내기" : "납부 안내 다시 보내기"}
            </Button>
          ) : null}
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
