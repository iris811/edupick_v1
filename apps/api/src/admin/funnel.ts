/**
 * 가입 퍼널: 강사가 가입한 뒤 어디까지 왔는지.
 * 따로 이벤트를 쌓지 않고 이미 있는 기록(가입·학원·원생·청구서·이용료)에서 다시 만든다.
 */

export const FUNNEL_STEPS = [
  { key: 'signup', label: '가입' },
  { key: 'academy', label: '학원 만들기' },
  { key: 'setup', label: '시작 설정 끝' },
  { key: 'student', label: '원생 등록' },
  { key: 'invoiceSent', label: '첫 청구 보냄' },
  { key: 'paid', label: '첫 입금 확인' },
  { key: 'platformPaid', label: '이용료 첫 입금' },
] as const;

export type FunnelStepKey = (typeof FUNNEL_STEPS)[number]['key'];

export interface FunnelUser {
  userId: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  signedUpAt: Date;
  academyId: string | null;
  academyName: string | null;
  /** 단계마다 처음 닿은 때. 닿았지만 때를 모르면 true(시작 설정), 못 닿았으면 null */
  reached: Partial<Record<FunnelStepKey, Date | true | null>>;
}

const DAY_MS = 86_400_000;

function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** 마지막으로 닿은 단계(가입은 늘 닿음). 앞 단계를 건너뛰었으면 거기서 멈춘 것으로 본다 */
export function furthestStep(user: FunnelUser): FunnelStepKey {
  let last: FunnelStepKey = 'signup';
  for (const step of FUNNEL_STEPS.slice(1)) {
    if (!user.reached[step.key]) break;
    last = step.key;
  }
  return last;
}

export function buildFunnel(users: FunnelUser[], now = new Date()) {
  const furthest = users.map((user) => ({ user, step: furthestStep(user) }));
  const indexOf = (key: FunnelStepKey) => FUNNEL_STEPS.findIndex((step) => step.key === key);

  const steps = FUNNEL_STEPS.map((step, index) => {
    const reachedUsers = furthest.filter((row) => indexOf(row.step) >= index).map((row) => row.user);
    const daysFromSignup = reachedUsers
      .map((user) => {
        const at = user.reached[step.key];
        return at instanceof Date ? Math.max(0, (at.getTime() - user.signedUpAt.getTime()) / DAY_MS) : null;
      })
      .filter((value): value is number => value != null);
    return {
      key: step.key,
      label: step.label,
      count: reachedUsers.length,
      medianDaysFromSignup: index === 0 ? 0 : median(daysFromSignup),
    };
  });

  const withRates = steps.map((step, index) => ({
    ...step,
    rateFromSignup: steps[0].count ? step.count / steps[0].count : null,
    rateFromPrev: index === 0 ? null : steps[index - 1].count ? step.count / steps[index - 1].count : null,
  }));

  // 멈춘 사람: 첫 입금 확인(학원이 실제로 쓰기 시작한 때) 전에 멈춘 강사. 오래 멈춘 순
  const stuck = furthest
    .filter((row) => indexOf(row.step) < indexOf('paid'))
    .map(({ user, step }) => {
      // 멈춘 단계의 때를 모르면(시작 설정) 그 앞에서 때를 아는 마지막 단계부터 센다
      const known = FUNNEL_STEPS.slice(1, indexOf(step) + 1)
        .map((item) => user.reached[item.key])
        .filter((value): value is Date => value instanceof Date);
      const since = known.length ? known[known.length - 1] : user.signedUpAt;
      const next = FUNNEL_STEPS[indexOf(step) + 1];
      return {
        userId: user.userId,
        name: user.name,
        email: user.email,
        phone: user.phone,
        academyId: user.academyId,
        academyName: user.academyName,
        signedUpAt: user.signedUpAt,
        step,
        stepLabel: FUNNEL_STEPS[indexOf(step)].label,
        nextLabel: next.label,
        daysSince: Math.floor((now.getTime() - since.getTime()) / DAY_MS),
      };
    })
    .sort((a, b) => b.daysSince - a.daysSince);

  return { steps: withRates, stuck };
}
