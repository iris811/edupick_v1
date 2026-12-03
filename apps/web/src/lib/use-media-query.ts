"use client";

import { useEffect, useState } from "react";

/** PC 강사 화면 기준(Tailwind lg = 1024px). 왼쪽 메뉴·표가 이 폭부터 나온다 */
export const DESKTOP_QUERY = "(min-width: 1024px)";

/**
 * 미디어 쿼리가 맞는지. 서버·첫 그림에서는 false(휴대폰 화면)로 그리고, 붙은 뒤 실제 값으로 바꾼다.
 * 같은 내용을 CSS로 숨겨 두 번 그리지 않으려고 쓴다(숨은 표가 화면 읽기·테스트에 잡히지 않게).
 */
export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export const useIsDesktop = () => useMediaQuery(DESKTOP_QUERY);
