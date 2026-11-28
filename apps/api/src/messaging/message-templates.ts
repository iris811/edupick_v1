/**
 * 학부모에게 보내는 모든 메시지의 문구. **카카오 알림톡을 기본**으로 한다.
 *
 * - 알림톡은 카카오 검수를 통과한 템플릿 문구와 "글자 하나까지" 같아야 나간다.
 *   아래 `ALIMTALK_TEMPLATES`의 본문·버튼을 솔라피 콘솔에 그대로 등록하고,
 *   승인된 템플릿 ID를 환경 변수 `ALIMTALK_TEMPLATE_<코드>`(예: ALIMTALK_TEMPLATE_INVOICE)에 넣는다.
 *   등록용 정리는 docs/dev-log/AlimtalkTemplates.md에 있다.
 * - 템플릿 ID가 없거나 알림톡이 실패하면 같은 내용이 문자(SMS/LMS)로 대신 나간다(`smsText` = 본문 + 링크).
 * - 문구를 바꾸면 템플릿을 다시 검수받아야 한다. 이 파일과 AlimtalkTemplates.md를 함께 고친다.
 */

export type TemplateCode =
  | 'INVOICE'
  | 'REMINDER'
  | 'NOTICE'
  | 'CLASS_CHANGE'
  | 'ABSENCE'
  | 'SEAT_OFFER'
  | 'SEAT_OFFER_TURN'
  | 'ENROLL_CONFIRM';

export interface AlimtalkTemplate {
  /** 솔라피·카카오에 등록할 템플릿 이름 */
  name: string;
  body: string;
  /** 웹링크 버튼(URL은 `https://<웹 도메인>` + urlPath, #{토큰}만 변수) */
  button?: { name: string; urlPath: string };
}

export const ALIMTALK_TEMPLATES: Record<TemplateCode, AlimtalkTemplate> = {
  INVOICE: {
    name: '에듀픽_납부안내',
    body: [
      '[#{학원명}] 납부 안내',
      '',
      '#{원생명} 학생의 납부 안내예요.',
      '',
      '- 항목: #{항목}',
      '- 금액: #{금액}',
      '- 납부기한: #{납부기한}',
      '',
      '아래 버튼에서 입금 계좌를 확인하시고, 입금 후 "입금했어요"를 눌러 주세요.',
    ].join('\n'),
    button: { name: '결제 안내 보기', urlPath: '/pay/#{토큰}' },
  },
  REMINDER: {
    name: '에듀픽_납부확인요청',
    body: [
      '[#{학원명}] 납부 확인 요청',
      '',
      '#{원생명} 학생의 #{항목}(#{금액}) 입금이 아직 확인되지 않았어요.',
      '',
      '이미 입금하셨다면 아래 버튼에서 "입금했어요"를 눌러 주세요.',
    ].join('\n'),
    button: { name: '결제 안내 보기', urlPath: '/pay/#{토큰}' },
  },
  NOTICE: {
    name: '에듀픽_학원안내',
    body: ['[#{학원명}] 학원 안내', '', '#{제목}', '', '#{내용}', '', '※ #{학원명}에 등록된 원생의 보호자께 보내는 안내예요.'].join('\n'),
  },
  CLASS_CHANGE: {
    name: '에듀픽_수업변경안내',
    body: [
      '[#{학원명}] 수업 변경 안내',
      '',
      '#{날짜} #{시간} #{반이름} 수업이 변경되었어요.',
      '',
      '- 변경 내용: #{변경내용}',
      '- 사유: #{사유}',
      '',
      '#{안내}',
    ].join('\n'),
  },
  ABSENCE: {
    name: '에듀픽_출결안내',
    body: ['[#{학원명}] 출결 안내', '', '#{원생명} 학생이 #{날짜} 수업에 출석하지 않았어요.', '사정이 있으시면 학원으로 연락 부탁드려요.'].join('\n'),
  },
  SEAT_OFFER: {
    name: '에듀픽_빈자리안내',
    body: [
      '[#{학원명}] 빈자리 안내',
      '',
      '#{원생명} 학생이 대기 중인 #{타임}에 자리가 생겼어요.',
      '',
      '- 응답 마감: #{마감}',
      '- 먼저 신청하신 분께 자리를 드려요.',
      '',
      '등록을 원하시면 아래 버튼에서 알려 주세요.',
    ].join('\n'),
    button: { name: '등록 여부 알리기', urlPath: '/w/#{토큰}' },
  },
  SEAT_OFFER_TURN: {
    name: '에듀픽_빈자리순번안내',
    body: [
      '[#{학원명}] 빈자리 안내',
      '',
      '#{원생명} 학생이 대기 중인 #{타임}에 자리가 생겨, 대기 순번에 따라 먼저 안내드려요.',
      '',
      '- 응답 마감: #{마감}',
      '- 마감까지 알려 주지 않으시면 다음 순번으로 넘어가요.',
      '',
      '등록을 원하시면 아래 버튼에서 알려 주세요.',
    ].join('\n'),
    button: { name: '등록 여부 알리기', urlPath: '/w/#{토큰}' },
  },
  ENROLL_CONFIRM: {
    name: '에듀픽_등록확정안내',
    body: [
      '[#{학원명}] 등록 확정 안내',
      '',
      '#{원생명} 학생의 #{타임} 등록이 확정되었어요.',
      '',
      '- 첫 수업: #{첫수업}',
      '',
      '궁금한 점은 학원으로 연락 주세요.',
    ].join('\n'),
  },
};

export const TEMPLATE_CODES = Object.keys(ALIMTALK_TEMPLATES) as TemplateCode[];

/** 메시지 한 건: 알림톡 템플릿 코드·변수와, 알림톡을 못 쓸 때 보낼 문자 */
export interface TemplateMessage {
  code: TemplateCode;
  /** 키는 템플릿 변수 그대로: `#{원생명}` */
  variables: Record<string, string>;
  /** 템플릿에 변수를 채운 알림톡 본문 */
  text: string;
  /** 문자로 대신 보낼 때: 본문 + 링크 */
  smsText: string;
  /** LMS 제목 */
  subject: string;
  link?: string;
}

/** 템플릿 본문에 변수를 채운다(웹 미리보기도 같은 규칙) */
export function renderTemplate(code: TemplateCode, variables: Record<string, string>) {
  return ALIMTALK_TEMPLATES[code].body.replace(/#\{([^}]+)\}/g, (match) => variables[match] ?? match);
}

function build(code: TemplateCode, values: Record<string, string>, link?: string): TemplateMessage {
  const variables = Object.fromEntries(Object.entries(values).map(([key, value]) => [`#{${key}}`, value]));
  const text = renderTemplate(code, variables);
  const button = ALIMTALK_TEMPLATES[code].button;
  return {
    code,
    variables,
    text,
    smsText: link ? `${text}\n\n${button?.name ?? '바로가기'}: ${link}` : text,
    subject: text.split('\n')[0].slice(0, 40),
    link,
  };
}

const tokenOf = (url: string) => url.split('/').pop() ?? '';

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

export interface InvoiceTemplateInput {
  academyName: string;
  studentName: string;
  billingMonth: string; // YYYY-MM
  amount: number;
  dueDate: Date | null;
  payUrl: string;
  /** 추가 청구 항목 이름(월 수강료면 비움) */
  title?: string | null;
}

/** 납부 안내·독촉(월 수강료와 추가 청구 공용. 항목 이름만 다르다) */
export function invoiceMessage(input: InvoiceTemplateInput, reminder: boolean) {
  const item = input.title?.trim() || `${formatMonthLabel(input.billingMonth)} 수강료`;
  const common = { 학원명: input.academyName, 원생명: input.studentName, 항목: item, 금액: won(input.amount) };
  return reminder
    ? build('REMINDER', { ...common, 토큰: tokenOf(input.payUrl) }, input.payUrl)
    : build('INVOICE', { ...common, 납부기한: formatDueDate(input.dueDate), 토큰: tokenOf(input.payUrl) }, input.payUrl);
}

/** 추가 청구(대회비·유니폼비 등). 납부 안내 템플릿을 항목 이름만 바꿔 쓴다 */
export function extraChargeMessage(
  input: { academyName: string; studentName: string; title: string; amount: number; dueDate: Date | null; payUrl: string },
  reminder: boolean,
) {
  return invoiceMessage({ ...input, billingMonth: '' }, reminder);
}

export interface NoticeTemplateInput {
  academyName: string;
  title: string;
  content: string;
}

export function noticeMessage(input: NoticeTemplateInput) {
  return build('NOTICE', { 학원명: input.academyName, 제목: input.title, 내용: input.content });
}

/** 수업 변경(휴강·장소·시간). 값은 class-change.ts의 classChangeNotice가 만든다 */
export function classChangeMessage(input: {
  academyName: string;
  dateText: string;
  timeText: string;
  className: string;
  changeText: string;
  reason: string;
  guide: string;
}) {
  return build('CLASS_CHANGE', {
    학원명: input.academyName,
    날짜: input.dateText,
    시간: input.timeText,
    반이름: input.className,
    변경내용: input.changeText,
    사유: input.reason,
    안내: input.guide,
  });
}

export interface AbsenceTemplateInput {
  academyName: string;
  studentName: string;
  /** 'YYYY-MM-DD' */
  date: string;
}

export function absenceMessage(input: AbsenceTemplateInput) {
  const [, m, d] = input.date.split('-').map(Number);
  return build('ABSENCE', { 학원명: input.academyName, 원생명: input.studentName, 날짜: `${m}월 ${d}일` });
}

/**
 * 빈자리 안내(대기자에게). 동시 안내는 ‘먼저 신청하신 분께’, 순번대로는 ‘마감까지 답이 없으면 다음 순번’을 분명히 쓴다
 */
export function seatOfferMessage(input: {
  academyName: string;
  childName: string;
  slot: string;
  deadline: string;
  url: string;
  sequential?: boolean;
}) {
  return build(
    input.sequential ? 'SEAT_OFFER_TURN' : 'SEAT_OFFER',
    { 학원명: input.academyName, 원생명: input.childName, 타임: input.slot, 마감: input.deadline, 토큰: tokenOf(input.url) },
    input.url,
  );
}

/** 대기자 등록 확정 */
export function enrollConfirmMessage(input: { academyName: string; childName: string; slot: string; startDate: string | null }) {
  const first = input.startDate
    ? `${Number(input.startDate.slice(5, 7))}월 ${Number(input.startDate.slice(8, 10))}일`
    : '학원에서 따로 안내드려요';
  return build('ENROLL_CONFIRM', { 학원명: input.academyName, 원생명: input.childName, 타임: input.slot, 첫수업: first });
}
