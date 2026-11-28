import { BusDirection, BusEventType } from '@prisma/client';
import { busPushText, clockLabel, runsOn, stillOnBoard, withIga } from '../src/studio/bus';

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

  it('문구', () => {
    const base = { academyName: '해오름 FC', studentName: '김하린', vehicleName: '1호차', at };
    expect(busPushText({ ...base, direction: BusDirection.PICKUP, type: BusEventType.BOARD, stopName: '○○아파트' }).body).toBe('김하린 학생이 오후 2:32에 1호차에 탔어요.');
    expect(busPushText({ ...base, direction: BusDirection.PICKUP, type: BusEventType.ALIGHT, stopName: null }).body).toBe('김하린 학생이 오후 2:32에 학원에 도착해 내렸어요.');
    expect(busPushText({ ...base, direction: BusDirection.DROPOFF, type: BusEventType.ALIGHT, stopName: '○○아파트 정문' }).body).toBe('김하린 학생이 오후 2:32에 ○○아파트 정문에서 내렸어요.');
    expect(busPushText({ ...base, direction: BusDirection.DROPOFF, type: BusEventType.ARRIVING, stopName: '○○아파트 정문' }).body).toBe('1호차가 곧 ○○아파트 정문에 도착해요.');
    expect(busPushText({ ...base, direction: BusDirection.PICKUP, type: BusEventType.SKIP, stopName: '○○아파트' }).body).toBe('김하린 학생이 오늘 ○○아파트에서 1호차에 타지 않았어요.');
  });

  it('이/가', () => {
    expect(withIga('1호차')).toBe('1호차가');
    expect(withIga('노란 차량')).toBe('노란 차량이');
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
