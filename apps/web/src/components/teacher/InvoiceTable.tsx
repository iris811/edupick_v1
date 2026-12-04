"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, BellRing, CheckCheck, MoreHorizontal, Send } from "lucide-react";
import { type BadgeTone, StatusBadge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { Notice, type ToastMessage } from "@/components/ui/Feedback";
import { api } from "@/lib/api";
import { dueState, failedSend, statusMeta } from "@/components/teacher/InvoiceRow";
import { type Invoice, shortDate, won } from "@/lib/studio";
import { cn } from "@/lib/utils";

type SortKey = "name" | "amount" | "dueDate";
type Sort = { key: SortKey; dir: "asc" | "desc" };

/** 표에서 고른 청구서 중 각 동작을 할 수 있는 것 */
export function bulkTargets(invoices: Invoice[]) {
  return {
    // 입금 알림 + 학부모 알림 없이 직접 받은 돈(현금 등)
    paid: invoices.filter((invoice) => invoice.status === "REPORTED" || (invoice.status === "UNPAID" && !failedSend(invoice))),
    // 아직 안 보낸 것(보내지 못한 것은 실패 시트에서 번호를 확인한 뒤 다시 보낸다)
    send: invoices.filter((invoice) => dueState(invoice) === "UNSENT"),
    // 다시 안내는 납부일 지난 미납에만(한 명씩 할 때와 같게)
    remind: invoices.filter((invoice) => dueState(invoice) === "OVERDUE"),
  };
}

function statusBadge(invoice: Invoice): { label: string; tone: BadgeTone; icon?: boolean } {
  const state = dueState(invoice);
  if (state === "FAILED") return { label: "발송 실패", tone: "danger", icon: true };
  if (state === "BEFORE_DUE") return { label: "납부 전", tone: "info" };
  if (state === "UNSENT") return { label: "안 보냄", tone: "neutral" };
  return statusMeta[invoice.status];
}

function sortInvoices(invoices: Invoice[], sort: Sort) {
  const collator = new Intl.Collator("ko");
  return [...invoices].sort((a, b) => {
    let base = 0;
    if (sort.key === "amount") base = a.amount - b.amount;
    else if (sort.key === "dueDate") base = (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
    if (sort.key === "name" || base === 0) base = base || collator.compare(a.student.name, b.student.name);
    return sort.dir === "asc" ? base : -base;
  });
}

/**
 * PC 수납 표: 원생별 상태·금액·입금자명·안내 기록을 열로 보고, 여러 건을 골라
 * 입금 확인·납부 안내·다시 안내를 한꺼번에 한다. 줄을 누르면 ‘더보기’(금액 바꾸기·취소 등).
 * 휴대폰은 원래 카드 목록(InvoiceRow)을 쓴다.
 */
export function InvoiceTable({
  invoices,
  busy,
  onPrimary,
  onMore,
  onBulkPaid,
  onBulkSend,
}: {
  invoices: Invoice[];
  busy: boolean;
  onPrimary: (invoice: Invoice) => void;
  onMore: (invoice: Invoice) => void;
  onBulkPaid: (invoices: Invoice[]) => void;
  onBulkSend: (ids: string[], mode: "send" | "remind") => void;
}) {
  const [sort, setSort] = useState<Sort>({ key: "name", dir: "asc" });
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const rows = sortInvoices(invoices, sort);
  const picked = rows.filter((invoice) => selected.has(invoice.id));
  const allPicked = rows.length > 0 && picked.length === rows.length;
  const targets = bulkTargets(picked);
  const pickedTotal = picked.reduce((sum, invoice) => sum + invoice.amount, 0);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const after = (fn: () => void) => () => {
    fn();
    setSelected(new Set());
  };

  const header = (key: SortKey, label: string, align: "left" | "right" = "left") => {
    const active = sort.key === key;
    const Icon = active ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
    return (
      <th scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cn("px-3 py-2.5 font-medium", align === "right" && "text-right")}>
        <button
          type="button"
          onClick={() => setSort((prev) => ({ key, dir: prev.key === key && prev.dir === "asc" ? "desc" : "asc" }))}
          className={cn("inline-flex items-center gap-1 rounded-md hover:text-text-primary", active && "text-text-primary")}
        >
          {label}
          <Icon size={14} aria-hidden="true" className={active ? "" : "opacity-40"} />
        </button>
      </th>
    );
  };

  return (
    <div>
      {picked.length > 0 ? (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-2xl bg-primary-soft px-4 py-2.5 text-sm" role="region" aria-label="고른 청구 한꺼번에 처리">
          <span className="font-semibold text-primary">
            {picked.length}건 고름 <span className="font-normal tabular-nums">· {won(pickedTotal)}</span>
          </span>
          <span className="mx-1 h-5 w-px bg-primary/20" aria-hidden="true" />
          {targets.paid.length ? (
            <Button size="sm" disabled={busy} onClick={after(() => onBulkPaid(targets.paid))}>
              <CheckCheck size={16} /> 입금 확인 {targets.paid.length}건
            </Button>
          ) : null}
          {targets.send.length ? (
            <Button size="sm" variant="secondary" disabled={busy} onClick={after(() => onBulkSend(targets.send.map((invoice) => invoice.id), "send"))}>
              <Send size={16} /> 납부 안내 {targets.send.length}건
            </Button>
          ) : null}
          {targets.remind.length ? (
            <Button size="sm" variant="secondary" disabled={busy} onClick={after(() => onBulkSend(targets.remind.map((invoice) => invoice.id), "remind"))}>
              <BellRing size={16} /> 다시 안내 {targets.remind.length}건
            </Button>
          ) : null}
          {!targets.paid.length && !targets.send.length && !targets.remind.length ? (
            <span className="text-text-secondary">고른 청구에 한꺼번에 할 일이 없어요.</span>
          ) : null}
          <button type="button" className="ml-auto text-sm font-medium text-text-secondary hover:text-text-primary" onClick={() => setSelected(new Set())}>
            고르기 취소
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-2xl bg-surface shadow-card">
        <table className="w-full min-w-[56rem] table-fixed text-left text-sm">
          {/* 탭을 바꿔도 열 너비가 움직이지 않게. 고정 열 합이 본문 폭(최대 944px)보다 작아야 ‘안내’ 열이 남는 폭을 가진다 */}
          <colgroup>
            <col className="w-10" />
            <col className="w-[7.5rem]" />
            <col className="w-28" />
            <col className="w-[5.5rem]" />
            <col className="w-[9.5rem]" />
            <col className="w-28" />
            <col />
            <col className="w-[9.5rem]" />
          </colgroup>
          <thead className="border-b border-line text-text-secondary">
            <tr>
              <th scope="col" className="w-10 py-2.5 pl-4 pr-1">
                <input
                  type="checkbox"
                  aria-label="보이는 청구 모두 고르기"
                  className="h-4 w-4 accent-primary"
                  checked={allPicked}
                  ref={(element) => {
                    if (element) element.indeterminate = picked.length > 0 && !allPicked;
                  }}
                  onChange={() => setSelected(allPicked ? new Set() : new Set(rows.map((invoice) => invoice.id)))}
                />
              </th>
              {header("name", "원생")}
              {header("amount", "금액", "right")}
              {header("dueDate", "납부일")}
              <th scope="col" className="px-3 py-2.5 font-medium">
                상태
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                입금자명
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                안내
              </th>
              <th scope="col" className="px-3 py-2.5">
                <span className="sr-only">할 일</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((invoice) => {
              const checked = selected.has(invoice.id);
              const badge = statusBadge(invoice);
              const state = dueState(invoice);
              const failed = state === "FAILED";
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
                <tr key={invoice.id} className={cn("cursor-pointer hover:bg-surface-muted", checked && "bg-primary-soft/50")} onClick={() => onMore(invoice)}>
                  <td className="py-2.5 pl-4 pr-1" onClick={(event) => event.stopPropagation()}>
                    <input type="checkbox" aria-label={`${invoice.student.name} 고르기`} className="h-4 w-4 accent-primary" checked={checked} onChange={() => toggle(invoice.id)} />
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="block truncate font-semibold text-text-primary">{invoice.student.name}</span>
                    <span className="block text-xs text-text-tertiary">{invoice.student.class?.name ?? "반 없음"}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                    <span className="block font-semibold text-text-primary">{won(invoice.amount)}</span>
                    {invoice.adjustmentNote || invoice.discountAmount > 0 ? (
                      <span className="block max-w-[12rem] truncate text-xs text-text-tertiary" title={invoice.adjustmentNote ?? undefined}>
                        {invoice.adjustmentNote ?? `할인 ${won(invoice.discountAmount)}`}
                      </span>
                    ) : null}
                  </td>
                  <td className={cn("whitespace-nowrap px-3 py-2.5 tabular-nums", state === "OVERDUE" ? "font-medium text-danger" : "text-text-secondary")}>
                    {invoice.dueDate ? shortDate(invoice.dueDate) : "-"}
                    {state === "OVERDUE" ? <span className="ml-1 text-xs">지남</span> : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span className="flex items-center gap-1">
                      <StatusBadge tone={badge.tone}>
                        {badge.icon ? <AlertTriangle size={12} aria-hidden="true" /> : null}
                        {badge.label}
                      </StatusBadge>
                      {invoice.depositorMismatch ? <StatusBadge tone="warning">이름 다름</StatusBadge> : null}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-text-secondary">
                    {invoice.depositorName ? (
                      <>
                        <span className="block truncate text-text-primary" title={invoice.depositorName}>{invoice.depositorName}</span>
                        {invoice.reportedAt ? <span className="block text-xs text-text-tertiary">{shortDate(invoice.reportedAt)} 알림</span> : null}
                      </>
                    ) : invoice.status === "PAID" ? (
                      <span className="text-xs text-text-tertiary">{shortDate(invoice.paidAt)} 입금 확인</span>
                    ) : (
                      ""
                    )}
                  </td>
                  <td className={cn("max-w-[16rem] px-3 py-2.5 text-xs", failed ? "text-danger" : "text-text-tertiary")}>
                    {failed ? (
                      <span className="line-clamp-2">{invoice.lastSendError ?? "보내지 못했어요"}</span>
                    ) : (
                      <>
                        <span className="block">{invoice.sentAt ? `${shortDate(invoice.sentAt)} 안내` : "아직 안 보냄"}</span>
                        {invoice.remindCount > 0 ? (
                          <span className="block">
                            다시 안내 {invoice.remindCount}회{invoice.autoRemindCount > 0 ? `(자동 ${invoice.autoRemindCount})` : ""}
                          </span>
                        ) : null}
                      </>
                    )}
                  </td>
                  <td className="whitespace-nowrap py-2 pl-2 pr-3 text-right" onClick={(event) => event.stopPropagation()}>
                    <span className="inline-flex items-center gap-1">
                      {primary ? (
                        <Button size="sm" variant={primary.variant} disabled={busy} onClick={() => onPrimary(invoice)}>
                          {primary.label}
                        </Button>
                      ) : null}
                      <IconButton aria-label={`${invoice.student.name} 더보기`} onClick={() => onMore(invoice)}>
                        <MoreHorizontal size={20} />
                      </IconButton>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** 여러 건 입금 확인 전: 누구의 얼마인지, 한 번 더 볼 것(이름 다름·입금 알림 없음) */
export function BulkPaidList({ invoices }: { invoices: Invoice[] }) {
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


/**
 * 여러 건 입금 확인: 한 건씩과 같은 API를 5건씩 부르고, 끝나면 ‘되돌리기’(원래 상태로)가 달린 알림.
 * 월 수강료·추가 청구가 함께 쓴다.
 */
export function useBulkPaid({ onToast, onDone, onError }: { onToast: (toast: ToastMessage) => void; onDone: () => void; onError: (error: unknown) => void }) {
  return useMutation({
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
      onToast({
        tone: failedNames.length ? "warning" : "success",
        text:
          `${done.length}건 ${won(total)} 입금 확인 완료 · ‘완납’으로 옮겼어요. 학부모에게 메시지는 가지 않아요.` +
          (failedNames.length ? ` ${failedNames.join(", ")}은(는) 바꾸지 못했어요.` : ""),
        action: done.length
          ? {
              label: "되돌리기",
              onClick: () => {
                void Promise.allSettled(done.map((invoice) => api.patch(`/studio/invoices/${invoice.id}`, { status: invoice.status }))).then(() => {
                  onToast({ tone: "info", text: `${done.length}건을 원래 상태로 되돌렸어요.` });
                  onDone();
                });
              },
            }
          : undefined,
      });
      onDone();
    },
    onError,
  });
}
