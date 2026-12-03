import { buildFunnel, furthestStep, type FunnelUser } from '../src/admin/funnel';

const day = (n: number) => new Date(Date.UTC(2026, 11, 1 + n));
const user = (id: string, reached: FunnelUser['reached']): FunnelUser => ({
  userId: id,
  name: id,
  email: `${id}@example.com`,
  phone: null,
  signedUpAt: day(0),
  academyId: reached.academy ? `a-${id}` : null,
  academyName: reached.academy ? `학원 ${id}` : null,
  reached,
});

describe('가입 퍼널', () => {
  const users = [
    user('only-signup', {}),
    user('academy', { academy: day(1), setup: null }),
    user('setup', { academy: day(1), setup: true }),
    user('sent', { academy: day(1), setup: true, student: day(2), invoiceSent: day(4) }),
    user('paid', { academy: day(0), setup: true, student: day(1), invoiceSent: day(2), paid: day(6) }),
  ];

  it('앞 단계를 건너뛴 사람은 거기서 멈춘 것으로 본다', () => {
    expect(furthestStep(user('x', { academy: day(1), setup: null, student: day(2) }))).toBe('academy');
    expect(furthestStep(users[4])).toBe('paid');
  });

  it('단계별 수와 비율, 가입부터 걸린 날(중앙값)', () => {
    const { steps } = buildFunnel(users, day(10));
    expect(steps.map((step) => step.count)).toEqual([5, 4, 3, 2, 2, 1, 0]);
    const sentStep = steps.find((step) => step.key === 'invoiceSent')!;
    expect(sentStep.rateFromSignup).toBeCloseTo(0.4);
    expect(sentStep.rateFromPrev).toBeCloseTo(1);
    expect(sentStep.medianDaysFromSignup).toBe(3);
    expect(steps.find((step) => step.key === 'setup')!.medianDaysFromSignup).toBeNull();
    expect(steps.find((step) => step.key === 'platformPaid')!.rateFromPrev).toBe(0);
  });

  it('첫 입금 확인 전에 멈춘 사람을 오래 멈춘 순으로', () => {
    const { stuck } = buildFunnel(users, day(10));
    expect(stuck.map((row) => row.userId)).toEqual(['only-signup', 'academy', 'setup', 'sent']);
    expect(stuck[0]).toMatchObject({ stepLabel: '가입', nextLabel: '학원 만들기', daysSince: 10 });
    expect(stuck[3]).toMatchObject({ stepLabel: '첫 청구 보냄', nextLabel: '첫 입금 확인', daysSince: 6 });
  });

  it('아무도 없으면 비율은 비어 있다', () => {
    const { steps, stuck } = buildFunnel([]);
    expect(steps[0].rateFromSignup).toBeNull();
    expect(stuck).toEqual([]);
  });
});
