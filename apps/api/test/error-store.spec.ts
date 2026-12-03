import { errorFingerprint, normalizeMessage, normalizeRoute } from '../src/monitoring/error-store.service';
import { decideIncludeTest, isTestAcademy, parsePicked } from '../src/admin/admin-console.service';

describe('오류 묶기', () => {
  it('경로의 ID·링크 토큰을 지운다(학부모 링크 토큰이 저장되지 않게)', () => {
    expect(normalizeRoute('/pay/Ab3dEfGhIjKlMnOpQrSt?x=1')).toBe('/pay/:token');
    expect(normalizeRoute('GET /v1/studio/academies/1f0e8a5c-2b3d-4e5f-8a9b-0c1d2e3f4a5b/shuttle')).toBe('GET /v1/studio/academies/:id/shuttle');
    expect(normalizeRoute('/studio/billing')).toBe('/studio/billing');
  });

  it('메시지 속 숫자·ID가 달라도 같은 오류로 본다', () => {
    expect(normalizeMessage('Invoice 12345 not found')).toBe('Invoice :n not found');
    const a = errorFingerprint({ source: 'web', route: '/r/Ab3dEfGhIjKlMnOpQrSt', message: 'TypeError: x is undefined (at 1234)\nstack' });
    const b = errorFingerprint({ source: 'web', route: '/r/Zz9yXwVuTsRqPoNmLkJi', message: 'TypeError: x is undefined (at 5678)' });
    expect(a).toBe(b);
    expect(errorFingerprint({ source: 'api', route: '/r/x', message: 'TypeError: x is undefined' })).not.toBe(a);
  });

  it('체험 학원·테스트 이메일 학원은 테스트로 분류한다', () => {
    expect(isTestAcademy({ isDemo: true, owner: { email: 'a@b.com' } })).toBe(true);
    expect(isTestAcademy({ isDemo: false, owner: { email: 'e2e@edupick.test' } })).toBe(true);
    expect(isTestAcademy({ isDemo: false, owner: { email: 'owner@gmail.com' } })).toBe(false);
    // 카카오로 가입해 이메일이 없는 원장은 실제 학원이다
    expect(isTestAcademy({ isDemo: false, owner: { email: null } })).toBe(false);
  });

  it('운영자가 고르지 않으면 실제 학원이 없을 때만 테스트·체험 학원을 센다', () => {
    expect(decideIncludeTest(undefined, 0)).toBe(true);
    expect(decideIncludeTest(undefined, 1)).toBe(false);
    expect(decideIncludeTest(false, 0)).toBe(false);
    expect(decideIncludeTest(true, 5)).toBe(true);
    expect(parsePicked('true')).toBe(true);
    expect(parsePicked('false')).toBe(false);
    expect(parsePicked(undefined)).toBeUndefined();
  });
});
