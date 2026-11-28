/**
 * 순번대로 빈자리 안내의 시간 규칙(한국 시간).
 * - 밤 10시 ~ 아침 8시에는 다음 사람에게 보내지 않는다.
 * - 한 사람의 응답 시간은 이 밤 시간을 빼고 센다(밤 9시에 2시간이면 다음 날 아침 9시까지).
 */
const HOUR = 3_600_000;
const KST = 9 * HOUR;
export const QUIET_START = 22;
export const QUIET_END = 8;

const kstHour = (date: Date) => new Date(date.getTime() + KST).getUTCHours() + new Date(date.getTime() + KST).getUTCMinutes() / 60;

/** 테스트·화면 검증용: WAITLIST_QUIET_HOURS=off면 밤 시간 규칙을 끈다(운영에서는 쓰지 않는다) */
const quietDisabled = () => process.env.WAITLIST_QUIET_HOURS === 'off';

/** 밤 10시 ~ 아침 8시인지 */
export function isQuietHour(date: Date) {
  if (quietDisabled()) return false;
  const hour = kstHour(date);
  return hour >= QUIET_START || hour < QUIET_END;
}

/** 지금이 밤 시간이면 다음 아침 8시, 아니면 그대로 */
export function nextActiveTime(date: Date) {
  if (!isQuietHour(date)) return date;
  const kst = new Date(date.getTime() + KST);
  const morning = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), QUIET_END) - KST;
  return new Date(kst.getUTCHours() >= QUIET_START ? morning + 24 * HOUR : morning);
}

/** start부터 밤 시간을 빼고 hours시간 뒤 */
export function addActiveHours(start: Date, hours: number) {
  if (quietDisabled()) return new Date(start.getTime() + hours * HOUR);
  let cursor = nextActiveTime(start);
  let left = hours * HOUR;
  while (left > 0) {
    const kst = new Date(cursor.getTime() + KST);
    const quietAt = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), QUIET_START) - KST;
    const room = quietAt - cursor.getTime();
    if (left <= room) return new Date(cursor.getTime() + left);
    left -= room;
    cursor = nextActiveTime(new Date(quietAt));
  }
  return cursor;
}
