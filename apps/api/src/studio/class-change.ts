import { ClassChangeType, DayOfWeek } from '@prisma/client';
import { classChangeMessage } from '../messaging/message-templates';

const DOW: DayOfWeek[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const DOW_LABEL = ['일', '월', '화', '수', '목', '금', '토'];

/** 'YYYY-MM-DD'(한국 날짜)의 요일 */
export function dayOfWeekOf(date: string): DayOfWeek {
  return DOW[new Date(`${date}T12:00:00+09:00`).getUTCDay()];
}

/** 받침이 있으면 true(한글이 아니면 false). ‘우천으로’/‘폭설로’ 같은 조사 고르기용 */
function hasBatchim(word: string) {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return false;
  return code % 28 !== 0;
}

/** ‘으로/로’: 받침이 없거나 ㄹ받침이면 ‘로’ */
export function withRo(word: string) {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  const rieul = code >= 0 && code <= 11171 && code % 28 === 8;
  return `${word.trim()}${hasBatchim(word) && !rieul ? '으로' : '로'}`;
}

/** '16:00' → '오후 4시', '09:30' → '오전 9시 30분' */
export function timeLabel(time: string) {
  const [h, m] = time.split(':').map(Number);
  return `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}시${m ? ` ${m}분` : ''}`;
}

/** '2026-12-02' → '12/2(수)' */
export function shortDateLabel(date: string) {
  const [, month, day] = date.split('-').map(Number);
  return `${month}/${day}(${DOW_LABEL[new Date(`${date}T12:00:00+09:00`).getUTCDay()]})`;
}

/** 오늘·내일이면 ‘오늘(12/2 화)’, 아니면 ‘12/2(화)’ */
export function dateLabel(date: string, today: string) {
  const [, month, day] = date.split('-').map(Number);
  const dow = DOW_LABEL[new Date(`${date}T12:00:00+09:00`).getUTCDay()];
  const tomorrow = new Date(new Date(`${today}T12:00:00+09:00`).getTime() + 86_400_000);
  const tomorrowStr = new Date(tomorrow.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  if (date === today) return `오늘(${month}/${day} ${dow})`;
  if (date === tomorrowStr) return `내일(${month}/${day} ${dow})`;
  return `${month}/${day}(${dow})`;
}

export interface ClassChangeInput {
  className: string;
  date: string;
  /** 그날 원래 시작 시간 */
  startTime: string | null;
  type: ClassChangeType;
  reason: string;
  venue?: string | null;
  newStartTime?: string | null;
  makeupNote?: string | null;
}

/** 학부모 공지 제목·내용. 제목은 40자 안 */
export function classChangeNotice(input: ClassChangeInput, today: string) {
  const when = `${dateLabel(input.date, today)}${input.startTime ? ` ${timeLabel(input.startTime)}` : ''}`;
  const reason = input.reason.trim();
  const shortDate = shortDateLabel(input.date);
  let tag: string;
  let body: string;
  if (input.type === ClassChangeType.CANCEL) {
    tag = '휴강';
    body = `${when} ${input.className} 수업은 ${withRo(reason)} 휴강해요.`;
    if (input.makeupNote?.trim()) body += ` ${input.makeupNote.trim()}`;
  } else if (input.type === ClassChangeType.VENUE) {
    tag = '장소 변경';
    body = `${when} ${input.className} 수업은 ${withRo(reason)} ${input.venue!.trim()}에서 해요. 시간은 같아요.`;
  } else {
    tag = '시간 변경';
    body = `${when} ${input.className} 수업 시간이 ${withRo(reason)} ${timeLabel(input.newStartTime!)}${input.startTime ? `(원래 ${timeLabel(input.startTime)})` : ''}로 바뀌었어요.`;
  }
  return { title: `[${tag}] ${shortDate} ${input.className}`.slice(0, 40), content: body };
}

/** 알림톡 ‘수업 변경 안내’ 템플릿에 넣을 값 */
export function classChangeParts(input: ClassChangeInput, today: string) {
  const changeText =
    input.type === ClassChangeType.CANCEL
      ? '휴강'
      : input.type === ClassChangeType.VENUE
        ? `장소 변경 → ${input.venue!.trim()}`
        : `시간 변경 → ${timeLabel(input.newStartTime!)}`;
  const guide =
    input.type === ClassChangeType.CANCEL
      ? input.makeupNote?.trim() || '보강은 학원에서 따로 안내드려요.'
      : input.type === ClassChangeType.VENUE
        ? '수업 시간은 같아요.'
        : '수업 장소는 같아요.';
  return {
    dateText: dateLabel(input.date, today),
    timeText: input.startTime ? timeLabel(input.startTime) : '',
    className: input.className,
    changeText,
    reason: input.reason.trim(),
    guide,
  };
}

/** 저장된 수업 변경으로 알림톡 메시지를 다시 만든다(실패 다시 보내기용) */
export function classChangeTemplate(
  academyName: string,
  change: {
    date: string;
    type: ClassChangeType;
    reason: string;
    venue: string | null;
    newStartTime: string | null;
    makeupNote: string | null;
    class: { name: string; schedules: Array<{ dayOfWeek: DayOfWeek; startTime: string }> };
  },
) {
  const startTime = change.class.schedules.find((s) => s.dayOfWeek === dayOfWeekOf(change.date))?.startTime ?? null;
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  return classChangeMessage({
    academyName,
    ...classChangeParts({ ...change, className: change.class.name, startTime }, today),
  });
}
