import { InvoiceStatus } from '@prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface MetricInvoice {
  status: InvoiceStatus;
  sentAt: Date | null;
  reportedAt: Date | null;
  paidAt: Date | null;
  remindCount: number;
  autoRemindCount: number;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * 청구서 묶음의 파일럿 지표 (진행 보고서 8.1)
 * - linkRate: 학부모가 결제를 끝낸 건(완납 + 입금 알림) 중 링크에서 ‘입금했어요’를 누른 비율
 * - paidRate: 안내를 보낸 건 중 완납 비율
 * - daysToPaid: 안내부터 완납 확인까지 걸린 날 수(중앙값을 쓴다)
 * - 독촉: 강사가 직접 보낸 것과 자동으로 나간 것을 나눠 센다
 */
export function summarizeInvoices(invoices: MetricInvoice[]) {
  const sent = invoices.filter((invoice) => invoice.sentAt);
  const paid = invoices.filter((invoice) => invoice.status === InvoiceStatus.PAID);
  const settled = invoices.filter(
    (invoice) => invoice.status === InvoiceStatus.PAID || invoice.status === InvoiceStatus.REPORTED,
  );
  const viaLink = settled.filter((invoice) => invoice.reportedAt);
  const daysToPaid = paid
    .filter((invoice) => invoice.sentAt && invoice.paidAt)
    .map((invoice) => Math.max(0, (invoice.paidAt!.getTime() - invoice.sentAt!.getTime()) / DAY_MS));
  const autoReminders = invoices.reduce((sum, invoice) => sum + invoice.autoRemindCount, 0);
  const allReminders = invoices.reduce((sum, invoice) => sum + invoice.remindCount, 0);

  return {
    invoiceCount: invoices.length,
    sentCount: sent.length,
    paidCount: paid.length,
    settledCount: settled.length,
    viaLinkCount: viaLink.length,
    linkRate: settled.length ? viaLink.length / settled.length : null,
    paidRate: sent.length ? paid.length / sent.length : null,
    medianDaysToPaid: median(daysToPaid),
    daysToPaid,
    manualReminders: allReminders - autoReminders,
    autoReminders,
  };
}
