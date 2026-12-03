import { BusEventType } from '@prisma/client';
import { dayOfWeekOf } from './class-change';

/** 한국 시간 오늘 'YYYY-MM-DD' */
export const kstToday = (now = new Date()) => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/** '오후 2:32'처럼(한국 시간) */
export function clockLabel(date: Date) {
  const kst = new Date(date.getTime() + 9 * 3600_000);
  const h = kst.getUTCHours();
  const m = String(kst.getUTCMinutes()).padStart(2, '0');
  return `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}:${m}`;
}

/** 그 날짜에 운행하는 노선인지(요일) */
export function runsOn(days: string[], date: string) {
  return days.includes(dayOfWeekOf(date));
}

/**
 * 같은 운행에서 같은 알림을 두 번 보내지 않기 위한 열쇠.
 * 탔어요·내렸어요·안 탔어요는 (종류, 원생), 곧 도착은 (정류장, 원생)마다 한 번.
 * 잘못 눌러 되돌린 뒤 다시 눌러도 카톡은 다시 가지 않는다(이미 간 카톡은 되돌릴 수 없으므로).
 */
export function notifyKey(type: BusEventType, studentId: string, stopId?: string | null) {
  return type === BusEventType.ARRIVING ? `ARRIVING:${stopId}:${studentId}` : `${type}:${studentId}`;
}

/**
 * 한 번 운행에 원생 한 명의 학부모에게 카톡이 최대 몇 건 가는지(켜 둔 알림 종류 기준). 비용 안내용.
 * 등원: 곧 도착 → 탔어요 → 학원 도착(내렸어요), 하원: 탔어요 → 곧 도착 → 내렸어요
 */
export function messagesPerRider(notify: { board: boolean; alight: boolean; arriving: boolean }) {
  return Number(notify.board) + Number(notify.alight) + Number(notify.arriving);
}

/**
 * 운행 끝 확인: 탔는데 내린 기록이 없는 원생(차량 안 아이 방치 사고 예방 보조).
 * 등원은 ‘학원 도착’으로 한꺼번에 내릴 수 있다.
 */
export function stillOnBoard(events: Array<{ type: BusEventType; studentId: string | null; at: Date }>) {
  const state = new Map<string, BusEventType>();
  for (const event of [...events].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    if (!event.studentId) continue;
    if (event.type === BusEventType.BOARD || event.type === BusEventType.ALIGHT) state.set(event.studentId, event.type);
  }
  return [...state.entries()].filter(([, type]) => type === BusEventType.BOARD).map(([studentId]) => studentId);
}
