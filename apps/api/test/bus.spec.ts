import { AcademyPlan, BusEventType } from '@prisma/client';
import { ALIMTALK_TEMPLATES, shuttleMessage } from '../src/messaging/message-templates';
import { clockLabel, messagesPerRider, notifyKey, runsOn, stillOnBoard } from '../src/studio/bus';
import { assertPlan, planAllows } from '../src/studio/plan';

describe('차량 알림', () => {
  const at = new Date('2026-12-01T05:32:00Z'); // 한국 14:32

  it('시각 표시', () => {
    expect(clockLabel(at)).toBe('오후 2:32');
    expect(clockLabel(new Date('2026-12-01T00:05:00Z'))).toBe('오전 9:05');
  });

  it('요일로 운행 여부', () => {
    expect(runsOn(['TUE', 'THU'], '2026-12-01')).toBe(true); // 화
    expect(runsOn(['MON'], '2026-12-01')).toBe(false);
  });

  it('알림톡 문구', () => {
    const base = { academyName: '해오름 FC', studentName: '김하린', vehicleName: '1호차', time: clockLabel(at), url: 'https://edupick.test/r/abc' };
    const board = shuttleMessage({ ...base, type: 'BOARD', direction: 'PICKUP', stopName: '○○아파트' });
    expect(board.code).toBe('SHUTTLE_BOARD');
    expect(board.text).toContain('김하린 학생이 오후 2:32에 등원 차량에 탔습니다.');
    expect(board.text).toContain('- 정류장: ○○아파트');
    expect(shuttleMessage({ ...base, type: 'ALIGHT', direction: 'PICKUP', stopName: '○○아파트' }).text).toContain('김하린 학생이 오후 2:32에 학원에 도착해 차량에서 내렸습니다.');
    expect(shuttleMessage({ ...base, type: 'ALIGHT', direction: 'DROPOFF', stopName: '○○아파트 정문' }).text).toContain('○○아파트 정문에 도착해 차량에서 내렸습니다.');
    expect(shuttleMessage({ ...base, type: 'SKIP', direction: 'PICKUP', stopName: '○○아파트' }).text).toContain('김하린 학생이 오늘 ○○아파트에서 등원 차량에 타지 않았습니다.');
    expect(shuttleMessage({ ...base, type: 'ARRIVING', direction: 'DROPOFF', stopName: '○○아파트 정문' }).text).toContain('하원 차량이 곧 ○○아파트 정문에 도착합니다.');
  });

  it('알림톡에는 템플릿에 있는 변수만 보낸다(채우지 못한 변수 없음)', () => {
    for (const type of ['BOARD', 'ALIGHT', 'SKIP', 'ARRIVING'] as const) {
      const message = shuttleMessage({ type, academyName: 'A', studentName: 'B', vehicleName: 'C', direction: 'DROPOFF', stopName: 'D', time: 'E', url: 'https://x/r/tok' });
      const template = ALIMTALK_TEMPLATES[message.code];
      const used = new Set([...`${template.body}${template.button?.urlPath ?? ''}`.matchAll(/#\{[^}]+\}/g)].map((m) => m[0]));
      expect(new Set(Object.keys(message.variables))).toEqual(used);
      expect(message.text).not.toMatch(/#\{/);
      expect(message.variables['#{토큰}']).toBe('tok');
    }
  });

  it('같은 운행에서 같은 알림은 한 번(되돌렸다 다시 눌러도)', () => {
    expect(notifyKey(BusEventType.BOARD, 's1')).toBe('BOARD:s1');
    expect(notifyKey(BusEventType.ARRIVING, 's1', 'stop1')).toBe('ARRIVING:stop1:s1');
    expect(notifyKey(BusEventType.BOARD, 's1')).not.toBe(notifyKey(BusEventType.ALIGHT, 's1'));
  });

  it('원생 한 명이 한 번 운행할 때 카톡 수', () => {
    expect(messagesPerRider({ board: true, alight: true, arriving: true })).toBe(3);
    expect(messagesPerRider({ board: true, alight: false, arriving: false })).toBe(1);
  });

  it('요금제: 차량은 PLUS부터', () => {
    expect(planAllows(AcademyPlan.BASIC, 'SHUTTLE')).toBe(false);
    expect(planAllows(AcademyPlan.PLUS, 'SHUTTLE')).toBe(true);
    expect(() => assertPlan(AcademyPlan.BASIC, 'SHUTTLE')).toThrow();
    expect(() => assertPlan(AcademyPlan.PLUS, 'SHUTTLE')).not.toThrow();
  });

  it('탔는데 안 내린 원생', () => {
    const t = (m: number) => new Date(at.getTime() + m * 60_000);
    expect(
      stillOnBoard([
        { type: BusEventType.BOARD, studentId: 'a', at: t(0) },
        { type: BusEventType.BOARD, studentId: 'b', at: t(1) },
        { type: BusEventType.ALIGHT, studentId: 'a', at: t(10) },
        { type: BusEventType.SKIP, studentId: 'c', at: t(2) },
      ]),
    ).toEqual(['b']);
  });
});
