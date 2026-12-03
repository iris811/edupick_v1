import { certificateRows, certificateYears, familyOf, guessInstitutionKind, kstDate, phoneKey, safeFileName } from '../src/studio/family-rules';

describe('학부모 페이지·납입증명서 규칙', () => {
  it('같은 학원에서 학부모 번호가 같으면 형제(하이픈 무시)', () => {
    const students = [
      { id: 'a', parentPhone: '010-1234-5678' },
      { id: 'b', parentPhone: '01012345678' },
      { id: 'c', parentPhone: '010-9999-0000' },
    ];
    expect(familyOf(students, students[0]).map((s) => s.id)).toEqual(['a', 'b']);
    expect(familyOf(students, students[2]).map((s) => s.id)).toEqual(['c']);
    expect(familyOf([{ id: 'x', parentPhone: '' }, { id: 'y', parentPhone: '' }], { id: 'x', parentPhone: '' }).map((s) => s.id)).toEqual(['x']);
    expect(phoneKey('010 1234-5678')).toBe('01012345678');
  });

  it('입금 확인한 해·달(한국 시간)로 묶고, 추가 청구·미납은 넣지 않는다', () => {
    const paid = (billingMonth: string, iso: string, amount = 100000, chargeKey = 'TUITION', status = 'PAID') => ({
      billingMonth,
      chargeKey,
      amount,
      status,
      paidAt: new Date(iso),
    });
    const invoices = [
      paid('2026-01', '2026-01-05T01:00:00Z'),
      paid('2026-02', '2026-01-31T16:00:00Z'), // 한국 시간 2월 1일
      paid('2026-02', '2026-02-03T01:00:00Z', 30000, 'charge-1'), // 대회비
      paid('2026-03', '2026-03-02T01:00:00Z', 100000, 'TUITION', 'UNPAID'),
      paid('2025-12', '2025-12-31T15:30:00Z'), // 한국 시간 2026-01-01
      paid('2025-11', '2025-11-30T01:00:00Z'),
    ];
    const { rows, total } = certificateRows(invoices, 2026);
    expect(rows).toEqual([
      { paidMonth: '2026.01', billingMonths: ['2025-12', '2026-01'], amount: 200000 },
      { paidMonth: '2026.02', billingMonths: ['2026-02'], amount: 100000 },
    ]);
    expect(total).toBe(300000);
    expect(certificateYears(invoices)).toEqual([2026, 2025]);
    expect(certificateRows(invoices, 2024)).toEqual({ rows: [], total: 0 });
  });

  it('종목으로 학원·체육시설 기본값', () => {
    expect(guessInstitutionKind(['수영'])).toBe('체육시설');
    expect(guessInstitutionKind(['유소년 축구'])).toBe('체육시설');
    expect(guessInstitutionKind(['피아노', '미술'])).toBe('학원');
  });

  it('날짜·파일 이름', () => {
    expect(kstDate(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01');
    expect(kstDate(null)).toBe('');
    expect(safeFileName('해오름/수영:교실')).toBe('해오름수영교실');
  });
});
