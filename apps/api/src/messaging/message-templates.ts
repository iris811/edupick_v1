/**
 * 발송 문구 템플릿.
 *
 * 알림톡은 카카오 심사를 통과한 템플릿 문구와 "글자 하나까지" 같아야 발송된다.
 * 아래 `alimtalkBody`를 솔라피 콘솔에 그대로 등록하고, 승인된 템플릿 ID를
 * ALIMTALK_TEMPLATE_INVOICE / ALIMTALK_TEMPLATE_REMINDER / ALIMTALK_TEMPLATE_NOTICE 에 넣는다.
 * 템플릿 ID가 없으면 같은 내용이 SMS/LMS(`smsText`)로 나간다.
 *
 * INVOICE / REMINDER 템플릿에는 웹링크 버튼 1개("결제 안내 보기")를 두고
 * 버튼 URL을 `https://<WEB 도메인>/pay/#{토큰}` 으로 등록한다.
 * 템플릿에 쓰는 변수와 아래 variables 키가 정확히 일치해야 한다.
 */

export interface InvoiceTemplateInput {
  academyName: string;
  studentName: string;
  billingMonth: string; // YYYY-MM
  amount: number;
  dueDate: Date | null;
  payUrl: string;
}

export interface NoticeTemplateInput {
  academyName: string;
  title: string;
  content: string;
}

export function formatMonthLabel(billingMonth: string) {
  const [year, month] = billingMonth.split('-');
  return `${year}년 ${Number(month)}월`;
}

export function formatDueDate(date: Date | null) {
  if (!date) return '안내 시 확인';
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
}

const won = (amount: number) => `${amount.toLocaleString('ko-KR')}원`;

export const ALIMTALK_TEMPLATE_BODIES = {
  INVOICE: [
    '[#{학원명}] 수강료 안내',
    '',
    '#{원생명} 학생의 #{청구월} 수강료를 안내드립니다.',
    '',
    '- 금액: #{금액}',
    '- 납부기한: #{납부기한}',
    '',
    '아래 버튼에서 입금 계좌를 확인하시고, 입금 후 "입금했어요"를 눌러주세요.',
  ].join('\n'),
  REMINDER: [
    '[#{학원명}] 수강료 납부 확인 요청',
    '',
    '#{원생명} 학생의 #{청구월} 수강료(#{금액})가 아직 확인되지 않았습니다.',
    '',
    '이미 입금하셨다면 아래 버튼에서 "입금했어요"를 눌러주세요.',
  ].join('\n'),
  NOTICE: ['[#{학원명}] #{제목}', '', '#{내용}'].join('\n'),
} as const;

export function invoiceMessage(input: InvoiceTemplateInput, reminder: boolean) {
  const variables: Record<string, string> = {
    '#{학원명}': input.academyName,
    '#{원생명}': input.studentName,
    '#{청구월}': formatMonthLabel(input.billingMonth),
    '#{금액}': won(input.amount),
    '#{납부기한}': formatDueDate(input.dueDate),
    // 알림톡 버튼(웹링크) URL: https://<도메인>/pay/#{토큰}
    '#{토큰}': input.payUrl.split('/').pop() ?? '',
  };

  // REMINDER 템플릿에는 납부기한 변수가 없다.
  if (reminder) delete variables['#{납부기한}'];

  const smsText = reminder
    ? [
        `[${input.academyName}] ${input.studentName} 학생 ${variables['#{청구월}']} 수강료(${variables['#{금액}']})가 아직 확인되지 않았습니다.`,
        `입금하셨다면 링크에서 "입금했어요"를 눌러주세요.`,
        input.payUrl,
      ].join('\n')
    : [
        `[${input.academyName}] ${input.studentName} 학생 ${variables['#{청구월}']} 수강료 안내`,
        `금액: ${variables['#{금액}']} / 기한: ${variables['#{납부기한}']}`,
        `입금 계좌 확인: ${input.payUrl}`,
      ].join('\n');

  return {
    smsText,
    subject: reminder ? `[${input.academyName}] 수강료 확인 요청` : `[${input.academyName}] 수강료 안내`,
    variables,
  };
}

export function noticeMessage(input: NoticeTemplateInput) {
  return {
    smsText: `[${input.academyName}] ${input.title}\n\n${input.content}`,
    subject: `[${input.academyName}] ${input.title}`.slice(0, 40),
    variables: {
      '#{학원명}': input.academyName,
      '#{제목}': input.title,
      '#{내용}': input.content,
    },
  };
}

export interface AbsenceTemplateInput {
  academyName: string;
  studentName: string;
  /** 'YYYY-MM-DD' */
  date: string;
}

/** 결석 알림. 알림톡 템플릿은 아직 없어 문자(SMS)로 보낸다 */
export function absenceMessage(input: AbsenceTemplateInput) {
  const [, m, d] = input.date.split('-').map(Number);
  return {
    smsText: `[${input.academyName}] ${input.studentName} 학생이 ${m}월 ${d}일 수업에 출석하지 않았어요. 사정이 있으면 학원으로 연락 부탁드려요.`,
  };
}

/** 빈자리 안내(대기자에게). 먼저 수락한 분에게 배정한다는 점을 분명히 쓴다 */
export function seatOfferMessage(input: { academyName: string; childName: string; slot: string; deadline: string; url: string }) {
  return {
    smsText: [
      `[${input.academyName}] ${input.slot}에 자리가 생겼어요.`,
      `${input.childName} 학생 등록을 원하시면 ${input.deadline}까지 아래 링크에서 알려 주세요. 먼저 신청하신 분께 드려요.`,
      input.url,
    ].join('\n'),
    subject: `[${input.academyName}] 빈자리 안내`,
  };
}

/** 대기자 등록 확정 */
export function enrollConfirmMessage(input: { academyName: string; childName: string; slot: string; startDate: string | null }) {
  const start = input.startDate
    ? ` 첫 수업은 ${Number(input.startDate.slice(5, 7))}월 ${Number(input.startDate.slice(8, 10))}일이에요.`
    : '';
  return {
    smsText: `[${input.academyName}] ${input.childName} 학생 ${input.slot} 등록이 확정됐어요.${start}`,
  };
}

/** 일회성 추가 청구(대회비·유니폼비 등) 안내·독촉. 추가 청구용 알림톡 템플릿 전에는 문자로 보낸다 */
export function extraChargeMessage(
  input: { academyName: string; studentName: string; title: string; amount: number; dueDate: Date | null; payUrl: string },
  reminder: boolean,
) {
  const amount = won(input.amount);
  const smsText = reminder
    ? [
        `[${input.academyName}] ${input.studentName} 학생 ${input.title}(${amount})가 아직 확인되지 않았어요.`,
        `입금하셨다면 링크에서 "입금했어요"를 눌러 주세요.`,
        input.payUrl,
      ].join('\n')
    : [
        `[${input.academyName}] ${input.studentName} 학생 ${input.title} 안내`,
        `금액: ${amount}${input.dueDate ? ` / 기한: ${formatDueDate(input.dueDate)}` : ''}`,
        `입금 계좌 확인: ${input.payUrl}`,
      ].join('\n');
  return {
    smsText,
    subject: `[${input.academyName}] ${reminder ? `${input.title} 확인 요청` : input.title}`.slice(0, 40),
    variables: {} as Record<string, string>,
  };
}
