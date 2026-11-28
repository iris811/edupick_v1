import { InvoiceStatus } from '@prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 청구서 하나에 자동 독촉을 보낼 수 있는 최대 횟수 */
export const AUTO_REMIND_MAX = 3;
/** 반복 독촉 간격 */
export const AUTO_REMIND_REPEAT_DAYS = 7;
/** 강사가 직접 독촉한 지 이 기간 안이면 첫 자동 독촉을 미룬다 */
export const MANUAL_REMIND_GRACE_DAYS = 3;
/** 선택할 수 있는 ‘납부기한 며칠 뒤’ 값 */
export const AUTO_REMIND_DAY_OPTIONS = [1, 3, 7] as const;

export interface AutoRemindSettings {
  autoRemindEnabled: boolean;
  autoRemindDaysAfterDue: number;
  autoRemindRepeat: boolean;
}

export interface AutoRemindInvoice {
  status: InvoiceStatus;
  sentAt: Date | null;
  dueDate: Date | null;
  lastRemindedAt: Date | null;
  autoRemindCount: number;
}

/**
 * 지금(now) 이 청구서에 자동 독촉을 보내야 하는지.
 * - 안내를 보낸 미납 청구서이고 납부기한이 있어야 한다(기한이 없으면 보내지 않는다)
 * - 첫 독촉: 납부기한 + N일이 지났고, 강사가 최근 3일 안에 직접 독촉하지 않았을 때
 * - 반복(설정 시): 마지막 독촉 7일 뒤, 청구서당 최대 3번
 */
export function isDueForAutoReminder(invoice: AutoRemindInvoice, settings: AutoRemindSettings, now: Date): boolean {
  if (!settings.autoRemindEnabled) return false;
  if (invoice.status !== InvoiceStatus.UNPAID || !invoice.sentAt || !invoice.dueDate) return false;

  const maxCount = settings.autoRemindRepeat ? AUTO_REMIND_MAX : 1;
  if (invoice.autoRemindCount >= maxCount) return false;

  const firstAt = invoice.dueDate.getTime() + settings.autoRemindDaysAfterDue * DAY_MS;
  if (now.getTime() < firstAt) return false;

  if (invoice.lastRemindedAt) {
    const gapDays = invoice.autoRemindCount === 0 ? MANUAL_REMIND_GRACE_DAYS : AUTO_REMIND_REPEAT_DAYS;
    // 매일 같은 시각(10시)에 돌기 때문에 몇 분 차이로 하루가 밀리지 않도록 1시간 여유를 둔다
    if (now.getTime() - invoice.lastRemindedAt.getTime() < gapDays * DAY_MS - 60 * 60 * 1000) return false;
  }
  return true;
}
