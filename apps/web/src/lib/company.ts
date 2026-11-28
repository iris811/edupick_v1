/**
 * 사업자 정보. 이용약관, 개인정보처리방침, 화면 하단에 쓰인다.
 * 대괄호로 된 값은 파일럿 시작 전에 실제 정보로 바꿔야 한다(docs/dev-log/PilotPrepGuide.md 참고).
 */
export const COMPANY = {
  serviceName: "에듀픽",
  name: "[사업자명]",
  ceo: "[대표자 이름]",
  bizNo: "[사업자등록번호]",
  address: "[사업장 주소]",
  email: "[문의 이메일]",
  phone: "[문의 전화번호]",
  privacyOfficer: "[개인정보 보호책임자 이름]",
  privacyOfficerContact: "[책임자 이메일 또는 전화번호]",
} as const;

/** 약관·개인정보처리방침 버전(시행일). API의 TERMS_VERSION과 같아야 한다 */
export const TERMS_VERSION = "2026-11-28";
