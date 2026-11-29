/**
 * 로그인·가입 뒤 돌아갈 주소(예: 선생님 초대 링크 /team/abc).
 * 카카오 로그인은 다른 사이트를 거쳐 오므로 sessionStorage에 잠깐 둔다. 같은 사이트 경로만 받는다.
 */
const KEY = "edupick.next";

const safe = (value: string | null | undefined) => (value && value.startsWith("/") && !value.startsWith("//") ? value : null);

export function rememberNext(value: string | null) {
  const next = safe(value);
  if (!next) return;
  try {
    window.sessionStorage.setItem(KEY, next);
  } catch {
    // 저장이 막혀도 로그인은 된다(홈으로 간다)
  }
}

/** 저장해 둔 주소를 꺼내고 지운다 */
export function takeNext(): string | null {
  try {
    const value = safe(window.sessionStorage.getItem(KEY));
    window.sessionStorage.removeItem(KEY);
    return value;
  } catch {
    return null;
  }
}
