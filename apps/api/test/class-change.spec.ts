import { classChangeNotice, dateLabel, dayOfWeekOf, timeLabel, withRo } from '../src/studio/class-change';

describe('수업 변경 공지 문구', () => {
  const today = '2026-12-01'; // 화요일

  it('조사 ‘으로/로’', () => {
    expect(withRo('우천')).toBe('우천으로');
    expect(withRo('폭설')).toBe('폭설로');
    expect(withRo('미세먼지')).toBe('미세먼지로');
    expect(withRo('시설 점검')).toBe('시설 점검으로');
  });

  it('날짜·시간 표시', () => {
    expect(dateLabel('2026-12-01', today)).toBe('오늘(12/1 화)');
    expect(dateLabel('2026-12-02', today)).toBe('내일(12/2 수)');
    expect(dateLabel('2026-12-05', today)).toBe('12/5(토)');
    expect(dayOfWeekOf('2026-12-05')).toBe('SAT');
    expect(timeLabel('16:00')).toBe('오후 4시');
    expect(timeLabel('09:30')).toBe('오전 9시 30분');
    expect(timeLabel('12:00')).toBe('오후 12시');
  });

  it('휴강', () => {
    const notice = classChangeNotice(
      { className: 'U9 저학년 A', date: today, startTime: '16:00', type: 'CANCEL', reason: '우천', makeupNote: '보강 일정은 따로 알려 드릴게요.' },
      today,
    );
    expect(notice.title).toBe('[휴강] 12/1(화) U9 저학년 A');
    expect(notice.content).toBe('오늘(12/1 화) 오후 4시 U9 저학년 A 수업은 우천으로 휴강해요. 보강 일정은 따로 알려 드릴게요.');
  });

  it('장소 변경', () => {
    const notice = classChangeNotice(
      { className: 'U11 고학년', date: '2026-12-02', startTime: '17:30', type: 'VENUE', reason: '우천', venue: '○○초 체육관' },
      today,
    );
    expect(notice.title).toBe('[장소 변경] 12/2(수) U11 고학년');
    expect(notice.content).toBe('내일(12/2 수) 오후 5시 30분 U11 고학년 수업은 우천으로 ○○초 체육관에서 해요. 시간은 같아요.');
  });

  it('시간 변경', () => {
    const notice = classChangeNotice(
      { className: '초급 A', date: today, startTime: '14:00', type: 'TIME', reason: '시설 점검', newStartTime: '15:00' },
      today,
    );
    expect(notice.content).toBe('오늘(12/1 화) 오후 2시 초급 A 수업 시간이 시설 점검으로 오후 3시(원래 오후 2시)로 바뀌었어요.');
  });
});
