/**
 * 전화번호 입력칸: 숫자만 쳐도 대시가 자동으로 붙는다(대시·띄어쓰기·+82를 넣어 붙여넣어도 정리).
 * 서버는 어떤 모양이든 숫자만 남겨 저장하므로, 화면에서는 보기 좋게만 만든다.
 * - 010: 010-1234-5678(치는 동안 010-1234-5…)
 * - 서울 02: 02-123-4567 / 02-1234-5678
 * - 그 밖(011·031·070 등): 10자리 031-123-4567, 11자리 031-1234-5678
 */
export function formatPhoneInput(raw: string) {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("82") && d.length > 10) d = `0${d.slice(2)}`;
  if (d.startsWith("02")) {
    d = d.slice(0, 10);
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}-${d.slice(2)}`;
    if (d.length <= 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
    return `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}`;
  }
  d = d.slice(0, 11);
  if (d.length <= 3) return d;
  if (d.startsWith("010") || d.length === 11) {
    if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
    return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  }
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}
