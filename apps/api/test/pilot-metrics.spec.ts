import { InvoiceStatus } from '@prisma/client';
import { median, MetricInvoice, summarizeInvoices } from '../src/admin/pilot-metrics';

const d = (iso: string) => new Date(`${iso}+09:00`);
const inv = (patch: Partial<MetricInvoice>): MetricInvoice => ({
  status: InvoiceStatus.UNPAID,
  sentAt: d('2026-12-01T09:00:00'),
  reportedAt: null,
  paidAt: null,
  remindCount: 0,
  autoRemindCount: 0,
  ...patch,
});

describe('pilot metrics', () => {
  it('median', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 10])).toBe(2.5);
  });

  it('링크 입금 알림 비율, 완납률, 완납까지 걸린 날, 독촉 구분', () => {
    const result = summarizeInvoices([
      // 링크로 알리고 학원이 확인(완납)
      inv({ status: InvoiceStatus.PAID, reportedAt: d('2026-12-02T09:00:00'), paidAt: d('2026-12-03T09:00:00') }),
      // 링크 없이 학원이 바로 완납 처리
      inv({ status: InvoiceStatus.PAID, paidAt: d('2026-12-06T09:00:00') }),
      // 링크로 알렸고 아직 확인 전
      inv({ status: InvoiceStatus.REPORTED, reportedAt: d('2026-12-04T09:00:00') }),
      // 미납, 직접 1번 + 자동 2번 독촉
      inv({ remindCount: 3, autoRemindCount: 2 }),
      // 아직 안 보낸 청구
      inv({ sentAt: null }),
    ]);

    expect(result.invoiceCount).toBe(5);
    expect(result.sentCount).toBe(4);
    expect(result.paidCount).toBe(2);
    expect(result.settledCount).toBe(3);
    expect(result.linkRate).toBeCloseTo(2 / 3);
    expect(result.paidRate).toBe(0.5);
    expect(result.medianDaysToPaid).toBe(3.5); // 2일, 5일
    expect(result.manualReminders).toBe(1);
    expect(result.autoReminders).toBe(2);
  });

  it('청구가 없으면 비율은 null', () => {
    const result = summarizeInvoices([]);
    expect(result.linkRate).toBeNull();
    expect(result.paidRate).toBeNull();
    expect(result.medianDaysToPaid).toBeNull();
  });
});
