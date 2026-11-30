import { MessageChannel } from '@prisma/client';

export interface AlimtalkPayload {
  templateId: string;
  /** 키는 템플릿 변수 그대로: `#{원생명}` */
  variables: Record<string, string>;
}

export interface OutgoingMessage {
  /** 숫자만 남긴 수신번호 (예: 01012345678) */
  to: string;
  /** SMS/LMS 본문이자 알림톡 실패 시 대체 발송 본문 */
  text: string;
  /** LMS 제목 */
  subject?: string;
  /** 지정되고 알림톡이 설정되어 있으면 알림톡으로 우선 발송 */
  alimtalk?: AlimtalkPayload;
  /** true면 알림톡이 실패해도 문자로 대신 보내지 않는다(차량 ‘곧 도착’처럼 자주 가는 알림) */
  noSmsFallback?: boolean;
}

export interface SendResult {
  to: string;
  ok: boolean;
  channel: MessageChannel;
  providerMessageId?: string;
  error?: string;
}

export interface MessageProvider {
  readonly name: 'mock' | 'solapi';
  readonly alimtalkEnabled: boolean;
  send(messages: OutgoingMessage[]): Promise<SendResult[]>;
}

export const MESSAGE_PROVIDER = Symbol('MESSAGE_PROVIDER');

/** 휴대폰 번호를 숫자만 남겨 정규화. 유효하지 않으면 null. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('82')) digits = `0${digits.slice(2)}`;
  return /^01[016789]\d{7,8}$/.test(digits) ? digits : null;
}

export function formatPhone(digits: string) {
  return digits.length === 11
    ? `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`
    : `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

/** SMS(90 byte) 초과 여부 판단용 EUC-KR 기준 바이트 수 근사치 */
export function smsByteLength(text: string) {
  let bytes = 0;
  for (const ch of text) bytes += ch.charCodeAt(0) > 0x7f ? 2 : 1;
  return bytes;
}

/**
 * 발송 실패 이유를 강사가 이해할 수 있는 말로 바꾼다(원문은 발송 기록에 남는다).
 * 솔라피 실패 코드·문구는 다양해서 자주 나오는 것만 묶는다.
 */
export function friendlySendError(raw: string | null | undefined): string {
  const text = (raw ?? '').toLowerCase();
  if (/daily_limit|발송 한도/.test(text)) return '새 학원은 운영팀 확인 전까지 하루 50건까지 보낼 수 있어요. 내일 다시 보내거나 ‘운영팀에 요청하기’로 확인을 요청해 주세요';
  if (/수신\s*거부|reject|spam|block|차단/.test(text)) return '학부모가 문자를 받지 않도록 막아 두었어요(수신 거부)';
  if (/결번|없는\s*번호|invalid|not\s*exist|unknown|형식|number/.test(text)) return '없는 번호이거나 번호가 잘못됐어요. 번호를 확인해 주세요';
  if (/잔액|balance|insufficient|point|충전/.test(text)) return '문자 충전 잔액이 부족해요(운영자에게 알려 주세요)';
  if (/timeout|network|econn|fetch|http/.test(text)) return '일시적인 연결 오류예요. 잠시 후 다시 보내 주세요';
  return '보내지 못했어요. 번호를 확인하고 다시 보내 주세요';
}
