import { BusDirection, BusEventType } from '@prisma/client';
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

/** 받침에 따라 ‘이/가’ */
export function withIga(word: string) {
  const code = word.trim().slice(-1).charCodeAt(0) - 0xac00;
  const batchim = code >= 0 && code <= 11171 && code % 28 !== 0;
  return `${word.trim()}${batchim ? '이' : '가'}`;
}

/** 학부모 웹 푸시 문구 */
export function busPushText(input: {
  academyName: string;
  studentName: string;
  vehicleName: string;
  direction: BusDirection;
  type: BusEventType;
  stopName: string | null;
  at: Date;
}) {
  const time = clockLabel(input.at);
  const title = `[${input.academyName}] ${input.vehicleName}`;
  switch (input.type) {
    case BusEventType.BOARD:
      return { title, body: `${input.studentName} 학생이 ${time}에 ${input.vehicleName}에 탔어요.` };
    case BusEventType.ALIGHT:
      return {
        title,
        body:
          input.direction === BusDirection.PICKUP
            ? `${input.studentName} 학생이 ${time}에 학원에 도착해 내렸어요.`
            : `${input.studentName} 학생이 ${time}에 ${input.stopName ?? '정류장'}에서 내렸어요.`,
      };
    case BusEventType.SKIP:
      return { title, body: `${input.studentName} 학생이 오늘 ${input.stopName ?? '정류장'}에서 ${input.vehicleName}에 타지 않았어요.` };
    case BusEventType.ARRIVING:
      return { title, body: `${withIga(input.vehicleName)} 곧 ${input.stopName ?? '정류장'}에 도착해요.` };
    default:
      return { title, body: `${input.vehicleName} 운행이 끝났어요.` };
  }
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
