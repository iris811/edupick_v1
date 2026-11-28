import { deadlineLabel, openSeats, scheduleLabel, slotLabel } from '../src/studio/seats';

describe('openSeats', () => {
  it('정원에서 재원생·수락 대기·안내 중 자리를 뺀다', () => {
    expect(openSeats({ capacity: 6, activeCount: 5, acceptedPending: 0, offering: 0 })).toBe(1);
    expect(openSeats({ capacity: 6, activeCount: 4, acceptedPending: 1, offering: 1 })).toBe(0);
  });
  it('정원을 넘게 등록돼 있어도 음수가 되지 않는다', () => {
    expect(openSeats({ capacity: 6, activeCount: 8, acceptedPending: 0, offering: 0 })).toBe(0);
  });
});

describe('scheduleLabel / slotLabel', () => {
  it('같은 시간의 요일을 묶는다', () => {
    expect(
      scheduleLabel([
        { dayOfWeek: 'THU', startTime: '14:00' },
        { dayOfWeek: 'TUE', startTime: '14:00' },
        { dayOfWeek: 'SAT', startTime: '10:00' },
      ]),
    ).toBe('토 10:00, 화·목 14:00');
  });
  it('반 이름에 시간이 없으면 붙이고, 시간표가 없으면 이름만', () => {
    expect(slotLabel('수영 초급', [{ dayOfWeek: 'TUE', startTime: '14:00' }])).toBe('수영 초급(화 14:00)');
    expect(slotLabel('수영 초급', [])).toBe('수영 초급');
  });
});

describe('deadlineLabel', () => {
  // 2026-11-28 10:00 KST
  const now = new Date('2026-11-28T01:00:00Z');
  it('오늘·내일·날짜를 한국 시간으로', () => {
    expect(deadlineLabel(new Date('2026-11-28T09:00:00Z'), now)).toBe('오늘 오후 6시');
    expect(deadlineLabel(new Date('2026-11-29T01:30:00Z'), now)).toBe('내일 오전 10시 30분');
    expect(deadlineLabel(new Date('2026-12-03T03:00:00Z'), now)).toBe('12월 3일 오후 12시');
  });
});
