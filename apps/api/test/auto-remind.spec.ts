import { InvoiceStatus } from '@prisma/client';
import { AutoRemindInvoice, AutoRemindSettings, isDueForAutoReminder } from '../src/studio/auto-remind';

const kst = (iso: string) => new Date(`${iso}+09:00`);
const on: AutoRemindSettings = { autoRemindEnabled: true, autoRemindDaysAfterDue: 3, autoRemindRepeat: true };
const base: AutoRemindInvoice = {
  status: InvoiceStatus.UNPAID,
  sentAt: kst('2026-12-01T09:00:00'),
  dueDate: kst('2026-12-10T00:00:00'),
  lastRemindedAt: null,
  autoRemindCount: 0,
};

describe('isDueForAutoReminder', () => {
  it('꺼져 있으면 보내지 않는다', () => {
    expect(isDueForAutoReminder(base, { ...on, autoRemindEnabled: false }, kst('2026-12-20T10:00:00'))).toBe(false);
  });

  it('납부기한 + 3일 오전 10시에 처음 보낸다', () => {
    expect(isDueForAutoReminder(base, on, kst('2026-12-12T10:00:00'))).toBe(false);
    expect(isDueForAutoReminder(base, on, kst('2026-12-13T10:00:00'))).toBe(true);
  });

  it('미납이 아니거나, 안내를 안 보냈거나, 기한이 없으면 보내지 않는다', () => {
    const now = kst('2026-12-20T10:00:00');
    expect(isDueForAutoReminder({ ...base, status: InvoiceStatus.REPORTED }, on, now)).toBe(false);
    expect(isDueForAutoReminder({ ...base, status: InvoiceStatus.PAID }, on, now)).toBe(false);
    expect(isDueForAutoReminder({ ...base, sentAt: null }, on, now)).toBe(false);
    expect(isDueForAutoReminder({ ...base, dueDate: null }, on, now)).toBe(false);
  });

  it('강사가 최근 3일 안에 직접 독촉했으면 첫 자동 독촉을 미룬다', () => {
    const manual = { ...base, lastRemindedAt: kst('2026-12-12T15:00:00') };
    expect(isDueForAutoReminder(manual, on, kst('2026-12-13T10:00:00'))).toBe(false);
    expect(isDueForAutoReminder(manual, on, kst('2026-12-15T10:00:00'))).toBe(false);
    expect(isDueForAutoReminder(manual, on, kst('2026-12-16T10:00:00'))).toBe(true);
  });

  it('반복 설정이면 7일마다, 최대 3번', () => {
    const first = { ...base, autoRemindCount: 1, lastRemindedAt: kst('2026-12-13T10:00:03') };
    expect(isDueForAutoReminder(first, on, kst('2026-12-19T10:00:00'))).toBe(false);
    // 하루 같은 시각 실행에서 몇 초 늦게 보낸 기록이 있어도 7일 뒤 10시에는 보낸다
    expect(isDueForAutoReminder(first, on, kst('2026-12-20T10:00:00'))).toBe(true);
    const third = { ...base, autoRemindCount: 3, lastRemindedAt: kst('2026-12-27T10:00:00') };
    expect(isDueForAutoReminder(third, on, kst('2027-01-10T10:00:00'))).toBe(false);
  });

  it('반복을 끄면 한 번만 보낸다', () => {
    const once = { ...base, autoRemindCount: 1, lastRemindedAt: kst('2026-12-13T10:00:00') };
    expect(isDueForAutoReminder(once, { ...on, autoRemindRepeat: false }, kst('2026-12-30T10:00:00'))).toBe(false);
  });
});
