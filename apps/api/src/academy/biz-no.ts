import { Logger } from '@nestjs/common';

/** 사업자등록번호: 숫자만 10자리로. 아니면 null */
export function normalizeBizNo(raw: string | null | undefined) {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length === 10 ? digits : null;
}

/** 사업자등록번호 검증번호(마지막 자리) 확인 */
export function isValidBizNo(digits: string) {
  if (!/^\d{10}$/.test(digits)) return false;
  const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * weights[i];
  sum += Math.floor((Number(digits[8]) * 5) / 10);
  return (10 - (sum % 10)) % 10 === Number(digits[9]);
}

export const formatBizNo = (digits: string) => `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;

export type BizStatus = '01' | '02' | '03' | 'NONE';
export const BIZ_STATUS_LABEL: Record<BizStatus, string> = { '01': '계속사업자', '02': '휴업', '03': '폐업', NONE: '국세청에 없는 번호' };

/**
 * 국세청 사업자 상태 조회(공공데이터포털 ‘국세청_사업자등록정보 진위확인 및 상태조회’, 무료).
 * 환경 변수 NTS_API_KEY(일반 인증키, 디코딩)가 없거나 조회에 실패하면 null(확인하지 않음).
 */
export async function lookupBizStatus(digits: string, apiKey: string | undefined): Promise<BizStatus | null> {
  if (!apiKey) return null;
  try {
    const response = await fetch(`https://api.odcloud.kr/api/nts-businessman/v1/status?serviceKey=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ b_no: [digits] }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = (await response.json()) as { data?: Array<{ b_stt_cd?: string }> };
    const code = json.data?.[0]?.b_stt_cd ?? '';
    return code === '01' || code === '02' || code === '03' ? code : 'NONE';
  } catch (error) {
    new Logger('BizNo').warn(`사업자 상태 조회 실패: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
