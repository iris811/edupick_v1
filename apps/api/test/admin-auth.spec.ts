import { ConfigService } from '@nestjs/config';
import { AdminAuthService, ADMIN_2FA_TTL_MS, pickOtpChannel } from '../src/admin/admin-auth.service';

const config = (values: Record<string, string>) => ({ get: (key: string) => values[key] }) as unknown as ConfigService;
const make = (values: Record<string, string> = { JWT_SECRET: 's1' }) =>
  new AdminAuthService({} as never, config(values), { enabled: false } as never, { name: 'mock' } as never);

describe('운영자 2단계 인증 토큰', () => {
  const uid = '11111111-1111-1111-1111-111111111111';

  it('본인 토큰은 12시간 동안 통과한다', () => {
    const auth = make();
    const now = Date.now();
    const token = auth.sign(uid, now);
    expect(auth.verifyToken(token, uid, now + 1000)).toBe(true);
    expect(auth.verifyToken(token, uid, now + ADMIN_2FA_TTL_MS + 1)).toBe(false);
  });

  it('다른 사람·고친 토큰·다른 서버 비밀값은 막는다', () => {
    const auth = make();
    const token = auth.sign(uid);
    expect(auth.verifyToken(token, '22222222-2222-2222-2222-222222222222')).toBe(false);
    const [body, mac] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ uid, exp: Date.now() + 10 * ADMIN_2FA_TTL_MS })).toString('base64url');
    expect(auth.verifyToken(`${forged}.${mac}`, uid)).toBe(false);
    expect(auth.verifyToken(`${body}.x${mac.slice(1)}`, uid)).toBe(false);
    expect(make({ JWT_SECRET: 's2' }).verifyToken(token, uid)).toBe(false);
    expect(auth.verifyToken(undefined, uid)).toBe(false);
    expect(auth.verifyToken('garbage', uid)).toBe(false);
  });

  it('인증번호 길: 실제 발송이면 문자, 시험 발송 모드면 메일(설정 있을 때), 없으면 로그', () => {
    expect(pickOtpChannel('solapi', true)).toBe('sms');
    expect(pickOtpChannel('solapi', false)).toBe('sms');
    expect(pickOtpChannel('mock', true)).toBe('mail');
    expect(pickOtpChannel('mock', false)).toBe('log');
  });

  it('ADMIN_2FA=off(자동 테스트 전용)이면 토큰 없이 통과한다', () => {
    expect(make({ JWT_SECRET: 's1', ADMIN_2FA: 'off' }).verifyToken(undefined, uid)).toBe(true);
  });
});
