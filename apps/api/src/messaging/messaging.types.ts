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
