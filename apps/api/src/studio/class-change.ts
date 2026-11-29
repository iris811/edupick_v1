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

/** 오늘·내일이면 ‘오늘(12/2, 화)’, 아니면 ‘12/2(화)’ */
export function dateLabel(date: string, today: string) {
  const [, month, day] = date.split('-').map(Number);
  const dow = DOW_LABEL[new Date(`${date}T12:00:00+09:00`).getUTCDay()];
  const tomorrow = new Date(new Date(`${today}T12:00:00+09:00`).getTime() + 86_400_000);
  const tomorrowStr = new Date(tomorrow.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  if (date === today) return `오늘(${month}/${day}, ${dow})`;
  if (date === tomorrowStr) return `내일(${month}/${day}, ${dow})`;
  return `${month}/${day}(${dow})`;
}

/**
 * 고를 수 있는 이유와, 안내문에 들어갈 말(‘…수업을 휴강하게 되었습니다’ 앞).
 * 학원이 수업을 바꾸는 흔한 이유부터(날씨는 실외 수업에서만 흔하므로 뒤로).
 */
export const CLASS_CHANGE_REASONS: Array<{ label: string; phrase: string }> = [
  { label: '강사 사정', phrase: '부득이한 강사 개인 사정으로 인해' },
  { label: '학원 사정', phrase: '부득이한 학원 사정으로 인해' },
  { label: '시설 점검', phrase: '시설 점검으로 인해' },
  { label: '학원 행사', phrase: '학원 행사로 인해' },
  { label: '공휴일·연휴', phrase: '공휴일을 맞아' },
  { label: '기상 악화', phrase: '기상 악화로 인해' },
];

/** 이유 → 안내문 앞말. 목록에 없으면(직접 입력) ‘부득이한 ○○로 인해’ */
export function reasonPhrase(reason: string) {
  const preset = CLASS_CHANGE_REASONS.find((item) => item.label === reason.trim());
  if (preset) return preset.phrase;
  const text = reason.trim();
  if (!text) return '부득이한 사정으로 인해';
  // 이미 ‘~로 인해’, ‘~을 위해’처럼 끝맺은 문장이면 그대로
  if (/(인해|위해|맞아|따라)$/.test(text)) return text;
  return `부득이한 ${withRo(text)} 인해`;
}

/** 보강 안내 기본 문구(휴강) */
export const MAKEUP_DEFAULT = '보강 일정은 확정되는 대로 따로 안내해 드리겠습니다.';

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

/** 학부모 공지 제목·내용(공지 목록에 남는 글). 제목은 40자 안. 알림톡 문구와 같은 말로 쓴다 */
export function classChangeNotice(input: ClassChangeInput, today: string) {
  const { code, values } = classChangeParts(input, today);
  const shortDate = shortDateLabel(input.date);
  const tag = code === 'CLASS_CANCEL' ? '휴강' : code === 'CLASS_VENUE' ? '장소 변경' : '시간 변경';
  let body: string;
  if (code === 'CLASS_CANCEL') {
    body = `${values.사유} ${values.일시} ${values.반이름} 수업을 휴강하게 되었습니다. ${values.보강안내}`;
  } else if (code === 'CLASS_VENUE') {
    body = `${values.사유} ${values.일시} ${values.반이름} 수업 장소가 ${withRo(values.장소)} 변경되었습니다. 수업 시간은 기존과 같습니다.`;
  } else {
    body = `${values.사유} ${values.날짜} ${values.반이름} 수업 시간이 변경되었습니다. 바뀐 시간은 ${values.변경시간}입니다(기존 ${values.기존시간}).`;
  }
  return { title: `[${tag}] ${shortDate} ${input.className}`.slice(0, 40), content: body };
}

/** 알림톡 템플릿(휴강·장소 변경·시간 변경)과 넣을 값 */
export function classChangeParts(input: ClassChangeInput, today: string): { code: 'CLASS_CANCEL' | 'CLASS_VENUE' | 'CLASS_TIME'; values: Record<string, string> } {
  const dateText = dateLabel(input.date, today);
  const when = `${dateText}${input.startTime ? ` ${timeLabel(input.startTime)}` : ''}`;
  const reason = reasonPhrase(input.reason);
  if (input.type === ClassChangeType.CANCEL) {
    return {
      code: 'CLASS_CANCEL',
      values: { 사유: reason, 일시: when, 반이름: input.className, 보강안내: input.makeupNote?.trim() || MAKEUP_DEFAULT },
    };
  }
  if (input.type === ClassChangeType.VENUE) {
    return { code: 'CLASS_VENUE', values: { 사유: reason, 일시: when, 반이름: input.className, 장소: input.venue!.trim() } };
  }
  return {
    code: 'CLASS_TIME',
    values: {
      사유: reason,
      날짜: dateText,
      반이름: input.className,
      변경시간: timeLabel(input.newStartTime!),
      기존시간: input.startTime ? timeLabel(input.startTime) : '시간표 기준',
    },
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

/** 웹 미리보기가 서버와 같은 이유 문구를 쓰도록 내려 준다 */
export function classChangeReasonOptions() {
  return { reasons: CLASS_CHANGE_REASONS, makeupDefault: MAKEUP_DEFAULT };
}
