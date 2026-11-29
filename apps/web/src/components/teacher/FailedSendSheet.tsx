"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, RotateCw } from "lucide-react";
import { FixPhoneField } from "@/components/teacher/FixPhoneField";
import { KakaoPreview } from "@/components/teacher/KakaoPreview";
import { Button } from "@/components/ui/Button";
import { Notice, Sheet } from "@/components/ui/Feedback";
import { api } from "@/lib/api";
import { invoicePreviewValues } from "@/lib/messaging";
import { type Invoice, won } from "@/lib/studio";
import { cn } from "@/lib/utils";

const itemLabel = (invoice: Invoice) => {
  if (invoice.title) return invoice.title;
  const [year, month] = invoice.billingMonth.split("-");
  return `${year}년 ${Number(month)}월 수강료`;
};

/**
 * 보내지 못한 납부 안내·다시 안내를 한 사람씩 보여 주고, 그 자리에서 번호를 고쳐 다시 보낸다.
 * - 누가(원생·학부모·번호) 무엇을(항목·금액, 처음 안내인지 다시 안내인지) 받는지, 왜 실패했는지를 줄마다 보여 준다.
 * - ‘메시지 보기’로 학부모가 받을 알림톡을 그대로 볼 수 있다.
 * - 체크한 사람에게만 다시 보낸다.
 */
export function FailedSendSheet({
  academyName,
  invoices,
  open,
  busy,
  onClose,
  onRetry,
}: {
  academyName: string;
  invoices: Invoice[];
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onRetry: (invoices: Invoice[]) => void;
}) {
  const queryClient = useQueryClient();
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<string | null>(null);
  const [fixed, setFixed] = useState<string | null>(null);
  const chosen = invoices.filter((invoice) => !unchecked.has(invoice.id));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`보내지 못한 ${invoices.length}건`}
      description="받는 사람과 보낼 메시지를 확인하고, 번호가 틀렸다면 여기서 고친 뒤 다시 보내세요."
    >
      <div className="space-y-3">
        {fixed ? (
          <Notice tone="success" onClose={() => setFixed(null)}>
            {fixed}
          </Notice>
        ) : null}
        <ul className="divide-y divide-line rounded-xl border border-line">
          {invoices.map((invoice) => {
            const reminder = Boolean(invoice.sentAt);
            const values = invoicePreviewValues({
              academyName,
              studentName: invoice.student.name,
              billingMonth: invoice.billingMonth,
              title: invoice.title,
              amount: invoice.amount,
              dueDate: invoice.dueDate,
            });
            return (
              <li key={invoice.id} className="px-3 py-3">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    aria-label={`${invoice.student.name} 다시 보내기 선택`}
                    className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-primary)]"
                    checked={!unchecked.has(invoice.id)}
                    onChange={(e) => {
                      const next = new Set(unchecked);
                      if (e.target.checked) next.delete(invoice.id);
                      else next.add(invoice.id);
                      setUnchecked(next);
                    }}
                  />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="text-[15px] font-semibold text-text-primary">
                      {invoice.student.name}
                      <span className="ml-1.5 text-sm font-normal text-text-secondary">
                        {itemLabel(invoice)} {won(invoice.amount)} · {reminder ? "다시 안내(입금 확인 부탁)" : "납부 안내"}
                      </span>
                    </p>
                    <div className="mt-1 text-text-secondary">
                      받는 사람 {invoice.student.parentName ?? "학부모"}{" "}
                      <FixPhoneField
                        name={`${invoice.student.name} 학부모`}
                        phone={invoice.student.parentPhone}
                        save={(phone) => api.post(`/studio/students/${invoice.student.id}/parent-phone`, { parentPhone: phone })}
                        onSaved={(message) => {
                          setFixed(`${message}. 다시 보내면 새 번호로 가요.`);
                          void queryClient.invalidateQueries({ queryKey: ["studio-invoices"] });
                          void queryClient.invalidateQueries({ queryKey: ["studio-charge"] });
                          void queryClient.invalidateQueries({ queryKey: ["studio-roster"] });
                        }}
                      />
                    </div>
                    <p className="mt-1 text-danger">실패 이유: {invoice.lastSendError ?? "알 수 없어요"}</p>
                    <button
                      type="button"
                      onClick={() => setExpanded(expanded === invoice.id ? null : invoice.id)}
                      aria-expanded={expanded === invoice.id}
                      className="mt-1 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-text-secondary hover:text-text-primary"
                    >
                      보낼 메시지 보기 <ChevronDown size={14} className={cn("transition-transform", expanded === invoice.id && "rotate-180")} />
                    </button>
                    {expanded === invoice.id ? (
                      <KakaoPreview
                        className="mt-2"
                        code={reminder ? "REMINDER" : "INVOICE"}
                        values={values}
                        caption={`${invoice.student.name} 학부모가 받을 메시지`}
                      />
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <Button size="lg" variant="danger" className="w-full" disabled={busy || chosen.length === 0} onClick={() => onRetry(chosen)}>
          <RotateCw size={18} /> {chosen.length === invoices.length ? `${chosen.length}건 다시 보내기` : `선택한 ${chosen.length}건만 다시 보내기`}
        </Button>
        <p className="text-center text-xs text-text-tertiary">
          {chosen.map((invoice) => invoice.student.name).join(", ")}
          {chosen.length ? " 학부모에게 다시 보내요." : "다시 보낼 사람을 골라 주세요."}
        </p>
      </div>
    </Sheet>
  );
}
