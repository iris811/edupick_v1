import { DayOfWeek } from '@prisma/client';

const DAY_LABEL: Record<DayOfWeek, string> = { MON: '월', TUE: '화', WED: '수', THU: '목', FRI: '금', SAT: '토', SUN: '일' };
const DAY_ORDER: DayOfWeek[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

/**
 * 남은 자리 = 정원 − 재원생 − (수락했지만 아직 원생으로 등록 전) − (안내 중인 빈자리)
 * 안내 중인 자리는 다른 안내와 겹치지 않게 미리 잡아 둔다.
 */
export function openSeats(input: { capacity: number; activeCount: number; acceptedPending: number; offering: number }) {
  return Math.max(0, input.capacity - input.activeCount - input.acceptedPending - input.offering);
}

/** 시간표를 ‘화·목 14:00’처럼 한 줄로. 같은 시작 시간끼리 요일을 묶는다 */
export function scheduleLabel(schedules: Array<{ dayOfWeek: DayOfWeek; startTime: string }>) {
  if (schedules.length === 0) return '';
  const byTime = new Map<string, DayOfWeek[]>();
  for (const s of [...schedules].sort((a, b) => DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek))) {
    byTime.set(s.startTime, [...(byTime.get(s.startTime) ?? []), s.dayOfWeek]);
  }
  return [...byTime.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([time, days]) => `${days.map((day) => DAY_LABEL[day]).join('·')} ${time}`)
    .join(', ');
}

/** 반 이름과 시간을 합친 타임 이름(시간표가 반 이름에 이미 들어 있으면 반 이름만) */
export function slotLabel(className: string, schedules: Array<{ dayOfWeek: DayOfWeek; startTime: string }>) {
  const label = scheduleLabel(schedules);
  if (!label) return className;
  return className.includes(label) ? className : `${className}(${label})`;
}

/** 응답 마감 시각을 ‘오늘 오후 6시’, ‘내일 오전 10시’, ‘12월 3일 오후 2시’로 (한국 시간) */
export function deadlineLabel(expiresAt: Date, now = new Date()) {
  const kst = (d: Date) => new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const e = kst(expiresAt);
  const n = kst(now);
  const dayDiff = Math.round(
    (Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate()) - Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())) / 86_400_000,
  );
  const hour = e.getUTCHours();
  const minute = e.getUTCMinutes();
  const time = `${hour < 12 ? '오전' : '오후'} ${hour % 12 === 0 ? 12 : hour % 12}시${minute ? ` ${minute}분` : ''}`;
  const day = dayDiff === 0 ? '오늘' : dayDiff === 1 ? '내일' : `${e.getUTCMonth() + 1}월 ${e.getUTCDate()}일`;
  return `${day} ${time}`;
}
