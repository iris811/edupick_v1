import { classChangeMessage } from '../src/messaging/message-templates';
import { classChangeNotice, classChangeParts, dateLabel, dayOfWeekOf, reasonPhrase, timeLabel, withRo } from '../src/studio/class-change';

describe('수업 변경 공지 문구', () => {
  const today = '2026-12-01'; // 화요일

  it('조사 ‘으로/로’', () => {
    expect(withRo('우천')).toBe('우천으로');
    expect(withRo('폭설')).toBe('폭설로');
    expect(withRo('미세먼지')).toBe('미세먼지로');
    expect(withRo('시설 점검')).toBe('시설 점검으로');
  });

  it('날짜·시간 표시', () => {
    expect(dateLabel('2026-12-01', today)).toBe('오늘(12/1, 화)');
    expect(dateLabel('2026-12-02', today)).toBe('내일(12/2, 수)');
    expect(dateLabel('2026-12-05', today)).toBe('12/5(토)');
    expect(dayOfWeekOf('2026-12-05')).toBe('SAT');
    expect(timeLabel('16:00')).toBe('오후 4시');
    expect(timeLabel('09:30')).toBe('오전 9시 30분');
    expect(timeLabel('12:00')).toBe('오후 12시');
  });

  it('이유 → 안내문 앞말(목록·직접 입력)', () => {
    expect(reasonPhrase('강사 사정')).toBe('부득이한 강사 개인 사정으로 인해');
    expect(reasonPhrase('공휴일·연휴')).toBe('공휴일을 맞아');
    expect(reasonPhrase('운동장 공사')).toBe('부득이한 운동장 공사로 인해');
    expect(reasonPhrase('정기 발표회 준비로 인해')).toBe('정기 발표회 준비로 인해');
    expect(reasonPhrase('')).toBe('부득이한 사정으로 인해');
  });

  it('휴강: 학부모님께 정중하게(알림톡 템플릿 문장)', () => {
    const input = { className: '유치부', date: '2026-12-02', startTime: '14:00', type: 'CANCEL' as const, reason: '강사 사정' };
    const msg = classChangeMessage({ academyName: '한빛 태권도장', ...classChangeParts(input, today) });
    expect(msg.code).toBe('CLASS_CANCEL');
    expect(msg.text).toBe(
      [
        '[한빛 태권도장] 휴강 안내',
        '',
        '안녕하세요, 학부모님.',
        '부득이한 강사 개인 사정으로 인해 내일(12/2, 수) 오후 2시 유치부 수업을 휴강하게 되었습니다.',
        '',
        '보강 일정은 확정되는 대로 따로 안내해 드리겠습니다.',
        '너른 양해 부탁드립니다. 감사합니다.',
      ].join('\n'),
    );
    const notice = classChangeNotice(input, today);
    expect(notice.title).toBe('[휴강] 12/2(수) 유치부');
    expect(notice.content).toBe('부득이한 강사 개인 사정으로 인해 내일(12/2, 수) 오후 2시 유치부 수업을 휴강하게 되었습니다. 보강 일정은 확정되는 대로 따로 안내해 드리겠습니다.');
  });

  it('장소 변경', () => {
    const input = { className: 'U11 고학년', date: '2026-12-02', startTime: '17:30', type: 'VENUE' as const, reason: '시설 점검', venue: '○○초 체육관' };
    const msg = classChangeMessage({ academyName: '해오름 FC', ...classChangeParts(input, today) });
    expect(msg.code).toBe('CLASS_VENUE');
    expect(msg.text).toContain('시설 점검으로 인해 내일(12/2, 수) 오후 5시 30분 U11 고학년 수업 장소가 변경되었습니다.');
    expect(msg.text).toContain('- 변경 장소: ○○초 체육관');
    expect(classChangeNotice(input, today).content).toBe(
      '시설 점검으로 인해 내일(12/2, 수) 오후 5시 30분 U11 고학년 수업 장소가 ○○초 체육관으로 변경되었습니다. 수업 시간은 기존과 같습니다.',
    );
  });

  it('시간 변경', () => {
    const input = { className: '초급 A', date: today, startTime: '14:00', type: 'TIME' as const, reason: '학원 행사', newStartTime: '15:00' };
    const msg = classChangeMessage({ academyName: '스완 발레', ...classChangeParts(input, today) });
    expect(msg.code).toBe('CLASS_TIME');
    expect(msg.text).toContain('학원 행사로 인해 오늘(12/1, 화) 초급 A 수업 시간이 변경되었습니다.');
    expect(msg.text).toContain('- 변경 시간: 오후 3시');
    expect(msg.text).toContain('- 기존 시간: 오후 2시');
  });
});
