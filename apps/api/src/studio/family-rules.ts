/**
 * 학부모 페이지(/p/[familyToken])·교육비 납입증명서·엑셀 내보내기에서 함께 쓰는 순수 규칙.
 */

const KST_MS = 9 * 60 * 60 * 1000;

/** 한국 시간 'YYYY-MM-DD'(없으면 빈 문자열) */
export function kstDate(date: Date | null | undefined) {
  if (!date) return '';
  return new Date(date.getTime() + KST_MS).toISOString().slice(0, 10);
}

/** 한국 시간 'YYYY-MM-DD HH:mm' */
export function kstDateTime(date: Date | null | undefined) {
  if (!date) return '';
  return new Date(date.getTime() + KST_MS).toISOString().slice(0, 16).replace('T', ' ');
}

/** 한국 시간 연도 */
export function kstYear(date: Date) {
  return new Date(date.getTime() + KST_MS).getUTCFullYear();
}

/** 전화번호 비교용(숫자만) */
export const phoneKey = (phone: string | null | undefined) => (phone ?? '').replace(/\D/g, '');

/** 같은 학원에서 학부모 번호가 같은 원생 = 한 가족(형제) */
export function familyOf<T extends { id: string; parentPhone: string }>(students: T[], me: T) {
  const key = phoneKey(me.parentPhone);
  if (!key) return [me];
  return students.filter((student) => student.id === me.id || phoneKey(student.parentPhone) === key);
}

/** 체육시설로 볼 종목(납입증명서 ‘종류’ 기본값). 학원이 아니라 체육시설업으로 신고한 곳이 많다 */
const SPORTS = ['수영', '축구', '농구', '야구', '태권도', '발레', '체조', '줄넘기', '배드민턴', '테니스', '골프', '스케이트', '아이스하키', '클라이밍', '검도', '유도', '주짓수', '복싱', '배구', '탁구', '승마', '스키', '체육'];

export function guessInstitutionKind(categories: string[]): '학원' | '체육시설' {
  return categories.some((category) => SPORTS.some((sport) => category.includes(sport))) ? '체육시설' : '학원';
}

export interface CertificateInvoice {
  billingMonth: string;
  chargeKey: string;
  amount: number;
  status: string;
  paidAt: Date | null;
}

export interface CertificateRow {
  /** 납부연월 'YYYY.MM'(입금 확인한 달, 한국 시간) */
  paidMonth: string;
  /** 어느 달 수강료인지 'YYYY-MM' */
  billingMonths: string[];
  amount: number;
}

/**
 * 교육비 납입증명서 명세: 그 해(한국 시간)에 입금 확인한 월 수강료를 입금한 달별로 묶는다.
 * 추가 청구(대회비·유니폼비 등)는 교육비가 아니라서 넣지 않는다.
 */
export function certificateRows(invoices: CertificateInvoice[], year: number): { rows: CertificateRow[]; total: number } {
  const byMonth = new Map<string, CertificateRow>();
  for (const invoice of invoices) {
    if (invoice.status !== 'PAID' || !invoice.paidAt || invoice.chargeKey !== 'TUITION') continue;
    if (kstYear(invoice.paidAt) !== year) continue;
    const paidMonth = kstDate(invoice.paidAt).slice(0, 7).replace('-', '.');
    const row = byMonth.get(paidMonth) ?? { paidMonth, billingMonths: [], amount: 0 };
    row.amount += invoice.amount;
    row.billingMonths.push(invoice.billingMonth);
    byMonth.set(paidMonth, row);
  }
  const rows = [...byMonth.values()]
    .map((row) => ({ ...row, billingMonths: [...row.billingMonths].sort() }))
    .sort((a, b) => a.paidMonth.localeCompare(b.paidMonth));
  return { rows, total: rows.reduce((sum, row) => sum + row.amount, 0) };
}

/** 납입증명서를 뽑을 수 있는 해(입금 확인한 월 수강료가 있는 해), 최근 순 */
export function certificateYears(invoices: CertificateInvoice[]) {
  const years = new Set<number>();
  for (const invoice of invoices) {
    if (invoice.status === 'PAID' && invoice.paidAt && invoice.chargeKey === 'TUITION') years.add(kstYear(invoice.paidAt));
  }
  return [...years].sort((a, b) => b - a);
}

export const STUDENT_STATUS_LABEL: Record<string, string> = { ACTIVE: '재원', PAUSED: '휴원', LEFT: '퇴원' };
export const INVOICE_STATUS_LABEL: Record<string, string> = { UNPAID: '미납', REPORTED: '입금 알림', PAID: '완납', CANCELLED: '취소' };
export const PAID_METHOD_LABEL: Record<string, string> = { BANK_TRANSFER: '계좌이체', CARD: '카드', CASH: '현금', OTHER: '기타' };

/** 엑셀 파일 이름에 넣을 수 없는 글자 빼기 */
export const safeFileName = (name: string) => name.replace(/[\\/:*?"<>|]/g, '').trim() || '에듀픽';
