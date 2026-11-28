import { addActiveHours, isQuietHour, nextActiveTime } from '../src/studio/seat-queue';

// 한국 시간으로 만들기
const kst = (s: string) => new Date(`${s}+09:00`);

describe('순번대로 안내 시간 규칙', () => {
  it('밤 10시 ~ 아침 8시는 조용한 시간', () => {
    expect(isQuietHour(kst('2026-12-01T21:59:00'))).toBe(false);
    expect(isQuietHour(kst('2026-12-01T22:00:00'))).toBe(true);
    expect(isQuietHour(kst('2026-12-02T07:59:00'))).toBe(true);
    expect(isQuietHour(kst('2026-12-02T08:00:00'))).toBe(false);
  });

  it('밤에는 다음 아침 8시로 미룬다', () => {
    expect(nextActiveTime(kst('2026-12-01T23:30:00'))).toEqual(kst('2026-12-02T08:00:00'));
    expect(nextActiveTime(kst('2026-12-02T03:00:00'))).toEqual(kst('2026-12-02T08:00:00'));
    expect(nextActiveTime(kst('2026-12-02T10:00:00'))).toEqual(kst('2026-12-02T10:00:00'));
  });

  it('응답 시간은 밤을 빼고 센다', () => {
    expect(addActiveHours(kst('2026-12-01T14:00:00'), 2)).toEqual(kst('2026-12-01T16:00:00'));
    expect(addActiveHours(kst('2026-12-01T21:00:00'), 2)).toEqual(kst('2026-12-02T09:00:00'));
    expect(addActiveHours(kst('2026-12-01T23:00:00'), 1)).toEqual(kst('2026-12-02T09:00:00'));
    expect(addActiveHours(kst('2026-12-01T20:00:00'), 24)).toEqual(kst('2026-12-03T16:00:00'));
  });
});
