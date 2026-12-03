/** 운영자(어드민) 화면 공통: 이름표, 날짜, 번호 표시 */

export type SupportCategory = "DATA_FIX" | "BILLING" | "MESSAGING" | "SHUTTLE" | "ACCOUNT" | "PLAN" | "OTHER";
export type SupportStatus = "OPEN" | "IN_PROGRESS" | "DONE";

export const SUPPORT_CATEGORY_LABEL: Record<SupportCategory, string> = {
  DATA_FIX: "데이터 수정",
  BILLING: "수납·청구",
  MESSAGING: "알림·문자",
  SHUTTLE: "차량",
  ACCOUNT: "계정·선생님",
  PLAN: "요금제",
  OTHER: "기타 문의",
};

export const SUPPORT_STATUS_LABEL: Record<SupportStatus, string> = { OPEN: "접수", IN_PROGRESS: "처리 중", DONE: "완료" };
export const SUPPORT_STATUS_TONE: Record<SupportStatus, "warning" | "info" | "success"> = { OPEN: "warning", IN_PROGRESS: "info", DONE: "success" };

export const STUDENT_STATUS_LABEL: Record<string, string> = { ACTIVE: "재원", PAUSED: "휴원", LEFT: "퇴원" };
export const INVOICE_STATUS_LABEL: Record<string, string> = { UNPAID: "미납", REPORTED: "입금 알림", PAID: "완납", CANCELLED: "취소" };
export const MESSAGE_KIND_LABEL: Record<string, string> = {
  INVOICE: "납부 안내",
  REMINDER: "다시 안내",
  ANNOUNCEMENT: "공지·수업 변경",
  ATTENDANCE: "출결",
  WAITLIST: "대기자",
  SHUTTLE: "차량",
  PLATFORM: "에듀픽 이용료(원장)",
};
export const ROLE_LABEL: Record<string, string> = { OWNER: "학원 관리자", MANAGER: "관리자", TEACHER: "강사" };

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  "academy.view": "학원 열람",
  "academy.update": "학원 정보 수정",
  "academy.verify": "새 학원 확인",
  "academy.unverify": "학원 확인 취소",
  "student.update": "원생 정보 수정",
  "request.update": "요청 답변·상태",
  "error.resolve": "오류 해결 표시",
  "error.reopen": "오류 다시 열기",
  "subscription.update": "이용료 설정 수정",
  "platformInvoice.confirm": "이용료 입금 확인",
  "platformInvoice.unconfirm": "이용료 입금 확인 되돌림",
  "platformInvoice.void": "이용료 면제·취소",
  "platformInvoice.tax_invoice": "세금계산서 발행 표시",
};

export function dateTime(iso: string | null | undefined) {
  if (!iso) return "–";
  return new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" }).format(new Date(iso));
}

export function dateOnly(iso: string | null | undefined) {
  if (!iso) return "–";
  return new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "numeric", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(iso));
}

/** ‘3시간 전’, ‘2일 전’ */
export function ago(iso: string | null | undefined) {
  if (!iso) return "활동 없음";
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "방금";
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  return `${Math.floor(hours / 24)}일 전`;
}

export function phone(digits: string | null | undefined) {
  if (!digits) return "–";
  const d = digits.replace(/\D/g, "");
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return digits;
}

/** 목록에서는 가운데를 가린다(상세에서 전체) */
export function maskPhone(digits: string | null | undefined) {
  const full = phone(digits);
  return full.replace(/-(\d{3,4})-/, "-****-");
}

export const won = (amount: number) => `${amount.toLocaleString("ko-KR")}원`;

/** 서버 오류 문구를 그대로 보여 준다 */
export const errorText = (error: unknown) => (error instanceof Error ? error.message : "요청에 실패했어요.");
