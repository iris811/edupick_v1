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
  | 'CLASS_CANCEL'
  | 'CLASS_VENUE'
  | 'CLASS_TIME'
  | 'ABSENCE'
  | 'SEAT_OFFER'
  | 'SEAT_OFFER_TURN'
  | 'ENROLL_CONFIRM'
  | 'SHUTTLE_BOARD'
  | 'SHUTTLE_ALIGHT'
  | 'SHUTTLE_SKIP'
  | 'SHUTTLE_ARRIVING'
  | 'PLATFORM_TRIAL_END'
  | 'PLATFORM_INVOICE'
  | 'PLATFORM_OVERDUE'
  | 'PLATFORM_SUSPEND_SOON'
  | 'PLATFORM_SUSPENDED';

export interface AlimtalkTemplate {
  /** 솔라피·카카오에 등록할 템플릿 이름 */
  name: string;
  body: string;
  /** 웹링크 버튼(URL은 `https://<웹 도메인>` + urlPath, #{토큰}만 변수) */
  button?: { name: string; urlPath: string };
}

/**
 * 문구 원칙(2026-11-29 정리)
 * - 학원이 학부모께 보내는 글이므로 ‘안녕하세요, 학부모님.’으로 시작하고 합니다체로 정중하게 쓴다.
 * - 돈 이야기는 재촉하지 않는다. 미납은 ‘독촉’이 아니라 ‘확인 부탁’으로 다시 안내한다.
 * - 바뀐 것(무엇이·언제·어디로)은 목록으로, 사정 설명과 양해는 문장으로 쓴다.
 */
export const ALIMTALK_TEMPLATES: Record<TemplateCode, AlimtalkTemplate> = {
  INVOICE: {
    name: '에듀픽_납부안내',
    body: [
      '[#{학원명}] 납부 안내',
      '',
      '안녕하세요, 학부모님.',
      '#{원생명} 학생의 #{항목} 납부를 안내드립니다.',
      '',
      '- 금액: #{금액}',
      '- 납부일: #{납부기한}',
      '- 입금자명: #{원생명}',
      '',
      '아래 버튼에서 입금 계좌를 확인하실 수 있습니다. 입금하신 뒤 "입금했어요"를 눌러 주시면 학원에서 바로 확인하겠습니다.',
    ].join('\n'),
    button: { name: '결제 안내 보기', urlPath: '/pay/#{토큰}' },
  },
  REMINDER: {
    name: '에듀픽_납부확인요청',
    body: [
      '[#{학원명}] 납부 확인 부탁드립니다',
      '',
      '안녕하세요, 학부모님.',
      '#{원생명} 학생의 #{항목}(#{금액}) 입금이 아직 확인되지 않아 한 번 더 안내드립니다.',
      '',
      '이미 입금하셨다면 아래 버튼에서 "입금했어요"를 눌러 주세요. 확인이 늦어 안내가 겹쳤다면 너른 양해 부탁드립니다.',
    ].join('\n'),
    button: { name: '결제 안내 보기', urlPath: '/pay/#{토큰}' },
  },
  NOTICE: {
    name: '에듀픽_학원안내',
    body: ['[#{학원명}] 학원 안내', '', '■ #{제목}', '', '#{내용}', '', '※ #{학원명}에 다니는 원생의 학부모님께 보내드리는 안내입니다.'].join('\n'),
  },
  CLASS_CANCEL: {
    name: '에듀픽_휴강안내',
    body: [
      '[#{학원명}] 휴강 안내',
      '',
      '안녕하세요, 학부모님.',
      '#{사유} #{일시} #{반이름} 수업을 휴강하게 되었습니다.',
      '',
      '#{보강안내}',
      '너른 양해 부탁드립니다. 감사합니다.',
    ].join('\n'),
  },
  CLASS_VENUE: {
    name: '에듀픽_장소변경안내',
    body: [
      '[#{학원명}] 수업 장소 변경 안내',
      '',
      '안녕하세요, 학부모님.',
      '#{사유} #{일시} #{반이름} 수업 장소가 변경되었습니다.',
      '',
      '- 변경 장소: #{장소}',
      '- 수업 시간: 기존과 같습니다',
      '',
      '이용에 착오 없으시길 바랍니다. 감사합니다.',
    ].join('\n'),
  },
  CLASS_TIME: {
    name: '에듀픽_시간변경안내',
    body: [
      '[#{학원명}] 수업 시간 변경 안내',
      '',
      '안녕하세요, 학부모님.',
      '#{사유} #{날짜} #{반이름} 수업 시간이 변경되었습니다.',
      '',
      '- 변경 시간: #{변경시간}',
      '- 기존 시간: #{기존시간}',
      '- 수업 장소: 기존과 같습니다',
      '',
      '이용에 착오 없으시길 바랍니다. 감사합니다.',
    ].join('\n'),
  },
  ABSENCE: {
    name: '에듀픽_출결안내',
    body: [
      '[#{학원명}] 출결 안내',
      '',
      '안녕하세요, 학부모님.',
      '#{원생명} 학생이 #{날짜} 수업에 출석하지 않아 알려 드립니다.',
      '혹시 사정이 있으셨다면 학원으로 편하게 연락 주세요.',
    ].join('\n'),
  },
  SEAT_OFFER: {
    name: '에듀픽_빈자리안내',
    body: [
      '[#{학원명}] 빈자리 안내',
      '',
      '안녕하세요, 학부모님.',
      '#{원생명} 학생이 기다리던 #{타임}에 자리가 생겨 안내드립니다.',
      '',
      '- 응답 마감: #{마감}',
      '- 먼저 신청해 주신 분께 자리를 드립니다.',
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
      '안녕하세요, 학부모님.',
      '#{원생명} 학생이 기다리던 #{타임}에 자리가 생겨, 대기 순서에 따라 먼저 안내드립니다.',
      '',
      '- 응답 마감: #{마감}',
      '- 마감까지 답이 없으시면 다음 순서의 학부모님께 안내가 넘어갑니다.',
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
      '안녕하세요, 학부모님.',
      '#{원생명} 학생의 #{타임} 등록이 확정되었습니다.',
      '',
      '- 첫 수업: #{첫수업}',
      '',
      '함께하게 되어 반갑습니다. 궁금한 점은 학원으로 편하게 연락 주세요.',
    ].join('\n'),
  },
  // 차량(PLUS 요금제): 인솔 선생님이 운행 화면에서 누를 때마다 그 아이 학부모에게. 알림톡만(문자 대체 없음, 건당 요금)
  SHUTTLE_BOARD: {
    name: '에듀픽_차량탑승안내',
    body: [
      '[#{학원명}] 차량 탑승 안내',
      '',
      '안녕하세요, 학부모님.',
      '#{원생명} 학생이 #{시각}에 #{방향} 차량에 탔습니다.',
      '',
      '- 차량: #{차량}',
      '- 정류장: #{정류장}',
      '',
      '아래 버튼에서 오늘 승하차 기록을 보실 수 있습니다.',
    ].join('\n'),
    button: { name: '차량 현황 보기', urlPath: '/r/#{토큰}' },
  },
  SHUTTLE_ALIGHT: {
    name: '에듀픽_차량하차안내',
    body: [
      '[#{학원명}] 차량 하차 안내',
      '',
      '안녕하세요, 학부모님.',
      '#{원생명} 학생이 #{시각}에 #{하차장소}에 도착해 차량에서 내렸습니다.',
      '',
      '- 차량: #{차량}',
      '',
      '아래 버튼에서 오늘 승하차 기록을 보실 수 있습니다.',
    ].join('\n'),
    button: { name: '차량 현황 보기', urlPath: '/r/#{토큰}' },
  },
  SHUTTLE_SKIP: {
    name: '에듀픽_차량미탑승안내',
    body: [
      '[#{학원명}] 차량 미탑승 안내',
      '',
      '안녕하세요, 학부모님.',
      '#{원생명} 학생이 오늘 #{정류장}에서 #{방향} 차량에 타지 않았습니다.',
      '',
      '- 차량: #{차량}',
      '- 확인 시각: #{시각}',
      '',
      '다른 일정이 있으셨다면 괜찮습니다. 확인이 필요하시면 학원으로 연락 부탁드립니다.',
    ].join('\n'),
    button: { name: '차량 현황 보기', urlPath: '/r/#{토큰}' },
  },
  SHUTTLE_ARRIVING: {
    name: '에듀픽_차량도착안내',
    body: [
      '[#{학원명}] 차량 도착 안내',
      '',
      '안녕하세요, 학부모님.',
      '#{원생명} 학생의 #{방향} 차량이 곧 #{정류장}에 도착합니다.',
      '',
      '- 차량: #{차량}',
      '- 알린 시각: #{시각}',
      '',
      '아래 버튼에서 오늘 승하차 기록을 보실 수 있습니다.',
    ].join('\n'),
    button: { name: '차량 현황 보기', urlPath: '/r/#{토큰}' },
  },
  // 에듀픽 이용료(2026-12-03): 학원이 아니라 에듀픽이 원장님께 보내는 안내. 원장 휴대폰으로, 알림톡이 안 되면 문자.
  // 버튼은 원장 화면 ‘요금제·이용료’(로그인 필요, 토큰 없음)
  PLATFORM_TRIAL_END: {
    name: '에듀픽_무료체험종료안내',
    body: [
      '[에듀픽] 무료 체험 종료 안내',
      '',
      '안녕하세요, #{학원명} 원장님.',
      '에듀픽 무료 체험이 #{체험종료일}에 끝납니다. 그다음 날부터 아래와 같이 이용료가 청구됩니다.',
      '',
      '- 요금제: #{요금제}',
      '- 월 이용료: #{금액}(부가세 포함)',
      '- 첫 청구일: #{청구일}',
      '',
      '요금제 변경이나 해지는 아래 버튼에서 확인하실 수 있습니다.',
    ].join('\n'),
    button: { name: '이용료 보기', urlPath: '/studio/plan' },
  },
  PLATFORM_INVOICE: {
    name: '에듀픽_이용료안내',
    body: [
      '[에듀픽] 이용료 안내',
      '',
      '안녕하세요, #{학원명} 원장님.',
      '에듀픽 이용료를 안내드립니다.',
      '',
      '- 요금제: #{요금제}',
      '- 기간: #{기간}',
      '- 금액: #{금액}(부가세 포함)',
      '- 납부일: #{납부일}',
      '',
      '아래 버튼에서 입금 계좌를 확인하실 수 있습니다. 입금하신 뒤 "입금했어요"를 눌러 주세요.',
    ].join('\n'),
    button: { name: '이용료 보기', urlPath: '/studio/plan' },
  },
  PLATFORM_OVERDUE: {
    name: '에듀픽_이용료확인요청',
    body: [
      '[에듀픽] 이용료 확인 요청',
      '',
      '안녕하세요, #{학원명} 원장님.',
      '#{납부일}까지였던 에듀픽 이용료(#{금액}) 입금이 아직 확인되지 않아 안내드립니다.',
      '',
      '이미 입금하셨다면 아래 버튼에서 "입금했어요"를 눌러 주세요. 확인이 늦어 안내가 겹쳤다면 양해 부탁드립니다.',
    ].join('\n'),
    button: { name: '이용료 보기', urlPath: '/studio/plan' },
  },
  PLATFORM_SUSPEND_SOON: {
    name: '에듀픽_기능제한예정안내',
    body: [
      '[에듀픽] 차량 기능 제한 예정 안내',
      '',
      '안녕하세요, #{학원명} 원장님.',
      '에듀픽 이용료(#{금액}) 입금이 아직 확인되지 않았습니다.',
      '',
      '#{제한일}까지 확인되지 않으면 요금제가 에듀픽으로 바뀌어 차량 승하차 안내가 멈춥니다. 노선과 운행 기록은 그대로 남습니다.',
      '',
      '입금하셨다면 아래 버튼에서 "입금했어요"를 눌러 주세요.',
    ].join('\n'),
    button: { name: '이용료 보기', urlPath: '/studio/plan' },
  },
  PLATFORM_SUSPENDED: {
    name: '에듀픽_기능제한안내',
    body: [
      '[에듀픽] 차량 기능 제한 안내',
      '',
      '안녕하세요, #{학원명} 원장님.',
      '에듀픽 이용료(#{금액}) 입금이 확인되지 않아 오늘부터 차량 승하차 안내를 멈췄습니다. 노선과 운행 기록은 그대로 남아 있습니다.',
      '',
      '입금이 확인되면 바로 다시 켜 드립니다.',
    ].join('\n'),
    button: { name: '이용료 보기', urlPath: '/studio/plan' },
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
  if (!date) return '학원 안내에 따름';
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

/** 납부 안내·다시 안내(월 수강료와 추가 청구 공용. 항목 이름만 다르다) */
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

/** 수업 변경(휴강·장소·시간). 종류마다 템플릿이 다르다. 값은 class-change.ts의 classChangeParts가 만든다 */
export function classChangeMessage(input: { academyName: string; code: 'CLASS_CANCEL' | 'CLASS_VENUE' | 'CLASS_TIME'; values: Record<string, string> }) {
  return build(input.code, { 학원명: input.academyName, ...input.values });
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

export type ShuttleEventKind = 'BOARD' | 'ALIGHT' | 'SKIP' | 'ARRIVING';

const SHUTTLE_CODE: Record<ShuttleEventKind, TemplateCode> = {
  BOARD: 'SHUTTLE_BOARD',
  ALIGHT: 'SHUTTLE_ALIGHT',
  SKIP: 'SHUTTLE_SKIP',
  ARRIVING: 'SHUTTLE_ARRIVING',
};

/**
 * 차량 승하차 알림톡(탔어요·내렸어요·안 탔어요·곧 도착).
 * 하차 장소: 등원은 ‘학원’, 하원은 그 아이 정류장
 */
export function shuttleMessage(input: {
  type: ShuttleEventKind;
  academyName: string;
  studentName: string;
  direction: 'PICKUP' | 'DROPOFF';
  stopName: string;
  vehicleName: string;
  /** 예: 오후 5:12 */
  time: string;
  url: string;
}) {
  const code = SHUTTLE_CODE[input.type];
  const all: Record<string, string> = {
    학원명: input.academyName,
    원생명: input.studentName,
    방향: input.direction === 'PICKUP' ? '등원' : '하원',
    정류장: input.stopName,
    하차장소: input.direction === 'PICKUP' ? '학원' : input.stopName,
    차량: input.vehicleName,
    시각: input.time,
    토큰: tokenOf(input.url),
  };
  // 템플릿에 있는 변수만 보낸다(알림톡은 템플릿에 없는 변수를 받으면 실패할 수 있다)
  const template = ALIMTALK_TEMPLATES[code];
  const used = `${template.body}${template.button?.urlPath ?? ''}`;
  return build(code, Object.fromEntries(Object.entries(all).filter(([key]) => used.includes(`#{${key}}`))), input.url);
}

export type PlatformNoticeCode = 'PLATFORM_TRIAL_END' | 'PLATFORM_INVOICE' | 'PLATFORM_OVERDUE' | 'PLATFORM_SUSPEND_SOON' | 'PLATFORM_SUSPENDED';

/**
 * 에듀픽 이용료 안내(원장에게). 값은 템플릿에 있는 변수만 넘긴다.
 * url은 원장 화면 ‘요금제·이용료’ 전체 주소(문자로 대신 보낼 때 붙인다)
 */
export function platformNoticeMessage(code: PlatformNoticeCode, values: Record<string, string>, url: string) {
  const used = ALIMTALK_TEMPLATES[code].body;
  return build(code, Object.fromEntries(Object.entries(values).filter(([key]) => used.includes(`#{${key}}`))), url);
}
