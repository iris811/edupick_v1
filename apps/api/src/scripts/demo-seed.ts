/**
 * 영업 설명용 체험(데모) 학원 5곳을 만든다: 축구·수영·태권도·피아노·발레.
 * 실제 학원처럼 반(타임)·정원·원생 수십~백여 명·형제·휴원/퇴원·3개월 청구 내역(완납·입금 알림·미납·발송 실패)·
 * 추가 청구·출결 2주·공지·대기자와 빈자리 안내를 오늘 날짜 기준으로 채운다.
 *
 * - 계정 이메일: demo-<종류>@edupick.local (예: demo-soccer@edupick.local). .local이라 파일럿 지표에서 빠진다.
 * - 학원은 isDemo=true라서 문자를 눌러도 실제로 나가지 않는다(발송 기록만 남음). 학부모 번호도 모두 가짜(010-0000-xxxx).
 * - 다시 실행하면 같은 계정을 지우고 새로 만든다(날짜가 오늘 기준으로 새로워진다). 예전 체험 계정(demo-teacher@edupick.local)도 지운다.
 *
 * 실행: DEMO_SEED_PASSWORDS="soccer=...,swim=...,taekwondo=...,piano=...,ballet=..." node dist/scripts/demo-seed.js [--only soccer,swim]
 * 비밀번호를 주지 않은 종류는 무작위로 만들어 화면에 출력한다.
 */
import { randomBytes, randomUUID, scryptSync } from 'crypto';
import {
  AttendanceStatus,
  ClassStatus,
  DayOfWeek,
  DiscountType,
  InvoicePaidMethod,
  AcademyPlan,
  PayDayMode,
  InvoiceStatus,
  MessageChannel,
  MessageKind,
  MessageStatus,
  Prisma,
  PrismaClient,
  Role,
  RosterStudentStatus,
  SeatOfferResponse,
  SeatOfferStatus,
  WaitlistSource,
  WaitlistStatus,
} from '@prisma/client';
import { TERMS_VERSION } from '../auth/terms';
import { extraChargeMessage, invoiceMessage, noticeMessage, seatOfferMessage, absenceMessage } from '../messaging/message-templates';
import { friendlySendError } from '../messaging/messaging.types';
import { draftInvoices } from '../studio/billing-calc';
import { slotLabel } from '../studio/seats';
import { classChangeNotice } from '../studio/class-change';

type Kind = 'soccer' | 'swim' | 'taekwondo' | 'piano' | 'ballet';
type Scenario = 'openSeat' | 'offerOpen' | 'accepted';

interface ClassSpec {
  name: string;
  subject: string;
  ageGroup: string;
  capacity: number;
  fee: number;
  days: DayOfWeek[];
  start: string;
  end: string;
  /** 재원생 수(비우면 정원만큼). scenario가 있으면 정원 − 1 */
  fill?: number;
  waiting?: number;
  scenario?: Scenario;
}

interface ExtraSpec {
  title: string;
  amount: number;
  daysAgo: number;
  dueInDays: number;
  target: { classes: string[] } | { pick: number } | 'all';
  paidRatio: number;
  /** 원생 몇 명은 금액을 바꾼다(사이즈 추가 등) */
  varied?: { count: number; amount: number; note: string };
}

interface NoticeSpec {
  title: string;
  content: string;
  daysAgo: number;
  className?: string;
  /** 수업 변경(휴강) 공지면 ClassChange도 만들고, 그날 그 반 출결은 비운다. 제목·내용은 실제 문구로 만든다 */
  change?: { type: 'CANCEL'; reason: string; makeupNote: string };
}

interface Profile {
  kind: Kind;
  label: string;
  ownerName: string;
  academy: {
    name: string;
    address: string;
    lat: number;
    lng: number;
    phone: string;
    categories: string[];
    description: string;
    hasShuttle: boolean;
    hasParking: boolean;
  };
  bank: { bankName: string; bankAccount: string; bankHolder: string };
  sibling: { type: DiscountType; value: number } | null;
  autoRemind: boolean;
  /** 원생마다 수업 시작일에 내는 학원(태권도·발레 예시). 없으면 매달 10일 */
  payDayMode?: PayDayMode;
  classes: ClassSpec[];
  extras: ExtraSpec[];
  notices: NoticeSpec[];
  memos: string[];
}

const MWF: DayOfWeek[] = ['MON', 'WED', 'FRI'];
const TT: DayOfWeek[] = ['TUE', 'THU'];
const MW: DayOfWeek[] = ['MON', 'WED'];
const WEEKDAYS: DayOfWeek[] = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
const SAT: DayOfWeek[] = ['SAT'];

const PROFILES: Profile[] = [
  {
    kind: 'soccer',
    label: '축구',
    ownerName: '축구 체험 · 박태오 감독',
    academy: {
      name: '해오름 유소년 축구클럽',
      address: '서울 송파구 올림픽로 25',
      lat: 37.5146,
      lng: 127.0731,
      phone: '02-0000-1101',
      categories: ['축구'],
      description: '6세~초6 연령별 유소년 축구. 주말 리그 참가, 차량 운행.',
      hasShuttle: true,
      hasParking: true,
    },
    bank: { bankName: '국민은행', bankAccount: '000000-00-110101', bankHolder: '박태오(해오름FC)' },
    sibling: { type: DiscountType.AMOUNT, value: 10000 },
    autoRemind: true,
    classes: [
      { name: 'U7 새싹반', subject: '축구', ageGroup: '6~7세', capacity: 14, fee: 140000, days: SAT, start: '10:00', end: '11:00', waiting: 3 },
      { name: 'U9 저학년 A', subject: '축구', ageGroup: '초1~2', capacity: 16, fee: 160000, days: TT, start: '16:00', end: '17:00', waiting: 4, scenario: 'accepted' },
      { name: 'U9 저학년 B', subject: '축구', ageGroup: '초1~2', capacity: 16, fee: 160000, days: MW, start: '16:00', end: '17:00', waiting: 2, scenario: 'openSeat' },
      { name: 'U11 고학년', subject: '축구', ageGroup: '초3~4', capacity: 18, fee: 170000, days: TT, start: '17:30', end: '19:00', fill: 17 },
      { name: 'U13 대표반', subject: '축구', ageGroup: '초5~6', capacity: 18, fee: 190000, days: MWF, start: '18:00', end: '19:30', waiting: 4 },
      { name: '주말 U11', subject: '축구', ageGroup: '초3~4', capacity: 16, fee: 120000, days: SAT, start: '12:00', end: '13:30', fill: 12 },
    ],
    extras: [
      { title: '12월 동계 리그 참가비', amount: 35000, daysAgo: 9, dueInDays: 10, target: { classes: ['U11 고학년', 'U13 대표반'] }, paidRatio: 0.7 },
      {
        title: '2027 동계 유니폼(상하의)',
        amount: 68000,
        daysAgo: 4,
        dueInDays: 14,
        target: { pick: 22 },
        paidRatio: 0.4,
        varied: { count: 3, amount: 73000, note: '주니어 L 사이즈' },
      },
    ],
    notices: [
      {
        title: '',
        content: '',
        daysAgo: 9,
        className: 'U9 저학년 B',
        change: { type: 'CANCEL', reason: '우천', makeupNote: '보강은 다음 주 토요일 오전에 진행합니다.' },
      },
      { title: '12월 동계 리그 일정 안내', content: '12월 매주 토요일 잠실 보조경기장에서 동계 리그가 열립니다. U11·U13 선수는 참가비 안내 문자를 확인해 주세요.', daysAgo: 10 },
      { title: '겨울철 훈련복 안내', content: '기온이 내려가 긴팔 훈련복과 넥워머를 꼭 챙겨 주세요. 분실물은 클럽하우스 보관함에 있어요.', daysAgo: 3 },
    ],
    memos: ['천식 있음(흡입기 지참)', '형과 같은 차량 이용', '왼발잡이 · 골키퍼 희망', '수요일은 할머니 픽업'],
  },
  {
    kind: 'swim',
    label: '수영',
    ownerName: '수영 체험 · 정하은 코치',
    academy: {
      name: '물빛 어린이 수영교실',
      address: '서울 강남구 개포로 310',
      lat: 37.4823,
      lng: 127.0559,
      phone: '02-0000-1102',
      categories: ['수영'],
      description: '타임당 6명 소수 정원 어린이 수영. 유아 물놀이부터 4영법까지.',
      hasShuttle: true,
      hasParking: false,
    },
    bank: { bankName: '신한은행', bankAccount: '000-000-110202', bankHolder: '정하은(물빛수영)' },
    sibling: { type: DiscountType.AMOUNT, value: 10000 },
    autoRemind: true,
    classes: [
      { name: '초급 A', subject: '수영', ageGroup: '초1~3', capacity: 6, fee: 200000, days: TT, start: '14:00', end: '14:50', waiting: 6, scenario: 'offerOpen' },
      { name: '초급 B', subject: '수영', ageGroup: '초1~3', capacity: 6, fee: 200000, days: TT, start: '15:00', end: '15:50', waiting: 4 },
      { name: '초급 C', subject: '수영', ageGroup: '초1~3', capacity: 6, fee: 260000, days: MWF, start: '15:00', end: '15:50', waiting: 3, scenario: 'accepted' },
      { name: '중급 A', subject: '수영', ageGroup: '초2~5', capacity: 6, fee: 200000, days: TT, start: '16:00', end: '16:50', waiting: 2 },
      { name: '중급 B', subject: '수영', ageGroup: '초2~5', capacity: 6, fee: 260000, days: MWF, start: '16:00', end: '16:50', waiting: 3, scenario: 'openSeat' },
      { name: '상급(4영법)', subject: '수영', ageGroup: '초3~6', capacity: 8, fee: 150000, days: SAT, start: '10:00', end: '11:00', fill: 7 },
      { name: '유아 물놀이반', subject: '수영', ageGroup: '5~7세', capacity: 6, fee: 150000, days: SAT, start: '11:10', end: '11:50', waiting: 5 },
    ],
    extras: [
      { title: '12월 어린이 수영대회 참가비', amount: 30000, daysAgo: 7, dueInDays: 10, target: { classes: ['중급 A', '중급 B', '상급(4영법)'] }, paidRatio: 0.6 },
      { title: '수영복·수모 단체 구매', amount: 45000, daysAgo: 12, dueInDays: 7, target: { pick: 14 }, paidRatio: 0.85, varied: { count: 2, amount: 52000, note: '수경 추가' } },
    ],
    notices: [
      { title: '다음 주 월요일 수영장 정기 점검', content: '다음 주 월요일은 수영장 수질 점검으로 휴강합니다. 월·수·금 반은 다음 달 중 보강 1회를 드려요.', daysAgo: 6 },
      { title: '겨울철 머리 말리기 안내', content: '감기 예방을 위해 수업 후 드라이를 꼭 하고 귀가해요. 수건과 모자를 챙겨 주세요.', daysAgo: 2 },
    ],
    memos: ['귀에 물 들어가면 아파함(귀마개)', '물 공포 있음 · 천천히', '초급 A 대기 중인 동생 있음'],
  },
  {
    kind: 'taekwondo',
    label: '태권도',
    ownerName: '태권도 체험 · 최강민 관장',
    academy: {
      name: '한빛 태권도장',
      address: '서울 노원구 동일로 1414',
      lat: 37.6542,
      lng: 127.0612,
      phone: '02-0000-1103',
      categories: ['태권도'],
      description: '유치부~중등부 태권도, 품새·겨루기·시범단. 등하원 차량 운행.',
      hasShuttle: true,
      hasParking: true,
    },
    bank: { bankName: '우리은행', bankAccount: '0000-000-110303', bankHolder: '최강민(한빛태권도)' },
    sibling: { type: DiscountType.PERCENT, value: 10 },
    autoRemind: true,
    payDayMode: PayDayMode.START_DAY,
    classes: [
      { name: '유치부', subject: '태권도', ageGroup: '5~7세', capacity: 30, fee: 150000, days: WEEKDAYS, start: '14:00', end: '14:50', fill: 26 },
      { name: '초등 1부', subject: '태권도', ageGroup: '초1~2', capacity: 30, fee: 150000, days: WEEKDAYS, start: '15:00', end: '15:50', waiting: 3 },
      { name: '초등 2부', subject: '태권도', ageGroup: '초3~4', capacity: 30, fee: 150000, days: WEEKDAYS, start: '16:00', end: '16:50', fill: 28 },
      { name: '초등 3부', subject: '태권도', ageGroup: '초5~6', capacity: 25, fee: 150000, days: WEEKDAYS, start: '17:00', end: '17:50', fill: 22 },
      { name: '중등부', subject: '태권도', ageGroup: '중1~3', capacity: 20, fee: 160000, days: WEEKDAYS, start: '18:00', end: '19:00', fill: 12 },
      { name: '시범단', subject: '태권도', ageGroup: '초3~중등', capacity: 15, fee: 80000, days: TT, start: '19:10', end: '20:30', waiting: 2, scenario: 'openSeat' },
    ],
    extras: [
      { title: '12월 승급 심사비', amount: 50000, daysAgo: 8, dueInDays: 10, target: { pick: 34 }, paidRatio: 0.65, varied: { count: 5, amount: 70000, note: '품 심사' } },
      { title: '겨울방학 캠프(1박 2일)', amount: 120000, daysAgo: 5, dueInDays: 14, target: { pick: 18 }, paidRatio: 0.35 },
      { title: '새 도복', amount: 45000, daysAgo: 15, dueInDays: 7, target: { pick: 7 }, paidRatio: 1 },
    ],
    notices: [
      { title: '12월 승급 심사 일정 안내', content: '12월 13일(토) 오전 10시 승급 심사가 있습니다. 대상자는 심사비 안내 문자를 확인해 주세요.', daysAgo: 8 },
      { title: '12월부터 차량 운행 시간 변경', content: '12월 1일부터 하원 차량이 10분씩 당겨집니다. 바뀐 시간표는 도장 게시판에 붙여 두었어요.', daysAgo: 4 },
      { title: '독감 유행 주의', content: '열이 나면 등원하지 말고 연락 주세요. 수업 전후 손 씻기를 지도하고 있어요.', daysAgo: 1 },
    ],
    memos: ['차량 이용(하원만)', '발목 부상 회복 중 · 겨루기 제외', '형제 할인 적용', '품새 대회 준비 중'],
  },
  {
    kind: 'piano',
    label: '피아노',
    ownerName: '피아노 체험 · 이서연 원장',
    academy: {
      name: '도레미 피아노 교습소',
      address: '서울 서초구 반포대로 58',
      lat: 37.4925,
      lng: 127.0118,
      phone: '02-0000-1104',
      categories: ['피아노'],
      description: '타임당 6명 개인 레슨 중심. 체르니·콩쿠르·성인 취미.',
      hasShuttle: false,
      hasParking: false,
    },
    bank: { bankName: '하나은행', bankAccount: '000-000000-11404', bankHolder: '이서연(도레미피아노)' },
    sibling: { type: DiscountType.AMOUNT, value: 10000 },
    autoRemind: false,
    classes: [
      { name: '개인레슨 A', subject: '피아노', ageGroup: '초1~3', capacity: 6, fee: 170000, days: MWF, start: '14:00', end: '15:00' },
      { name: '개인레슨 B', subject: '피아노', ageGroup: '초1~6', capacity: 6, fee: 170000, days: MWF, start: '15:00', end: '16:00', waiting: 2 },
      { name: '개인레슨 C', subject: '피아노', ageGroup: '초1~6', capacity: 6, fee: 170000, days: MWF, start: '16:00', end: '17:00', waiting: 2, scenario: 'openSeat' },
      { name: '개인레슨 D', subject: '피아노', ageGroup: '초1~6', capacity: 6, fee: 150000, days: TT, start: '15:00', end: '16:00' },
      { name: '개인레슨 E', subject: '피아노', ageGroup: '초3~중등', capacity: 6, fee: 150000, days: TT, start: '16:00', end: '17:00', waiting: 3 },
      { name: '입시·콩쿠르반', subject: '피아노', ageGroup: '초4~중등', capacity: 4, fee: 300000, days: SAT, start: '10:00', end: '12:00', waiting: 1 },
      { name: '성인 취미반', subject: '피아노', ageGroup: '성인', capacity: 6, fee: 180000, days: ['TUE'], start: '19:00', end: '20:00', fill: 4 },
    ],
    extras: [
      { title: '12월 정기 연주회 참가비', amount: 30000, daysAgo: 6, dueInDays: 10, target: 'all', paidRatio: 0.55 },
      { title: '교재비(체르니 30)', amount: 12000, daysAgo: 10, dueInDays: 7, target: { pick: 6 }, paidRatio: 0.8 },
    ],
    notices: [
      { title: '12/20(토) 정기 연주회 안내', content: '12월 20일 오후 2시 반포 아트홀에서 정기 연주회가 열립니다. 리허설은 12/13(토) 오전이에요.', daysAgo: 6 },
      { title: '연말 휴원 안내(12/29~1/2)', content: '12월 29일부터 1월 2일까지 휴원합니다. 해당 주 수업은 12월 중 보강해 드려요.', daysAgo: 2 },
    ],
    memos: ['콩쿠르 준비(1월)', '손가락 힘 약함 · 하농 위주', '성인 · 퇴근 후 수업'],
  },
  {
    kind: 'ballet',
    label: '발레',
    ownerName: '발레 체험 · 한지민 원장',
    academy: {
      name: '라온 발레 스튜디오',
      address: '서울 마포구 월드컵북로 120',
      lat: 37.5636,
      lng: 126.9105,
      phone: '02-0000-1105',
      categories: ['발레'],
      description: '유아·초등 발레와 예중 입시. 12월 정기 공연.',
      hasShuttle: false,
      hasParking: true,
    },
    bank: { bankName: '카카오뱅크', bankAccount: '0000-00-1105055', bankHolder: '한지민(라온발레)' },
    sibling: { type: DiscountType.PERCENT, value: 10 },
    autoRemind: true,
    payDayMode: PayDayMode.START_DAY,
    classes: [
      { name: '유아 발레', subject: '발레', ageGroup: '5~6세', capacity: 10, fee: 170000, days: TT, start: '16:00', end: '16:50', waiting: 4 },
      { name: '초등 기초', subject: '발레', ageGroup: '초1~2', capacity: 12, fee: 180000, days: MW, start: '17:00', end: '18:00', fill: 11 },
      { name: '초등 중급', subject: '발레', ageGroup: '초3~6', capacity: 12, fee: 200000, days: TT, start: '17:30', end: '18:40', waiting: 2, scenario: 'accepted' },
      { name: '토요 유아반', subject: '발레', ageGroup: '5~7세', capacity: 10, fee: 140000, days: SAT, start: '10:00', end: '10:50', waiting: 3 },
      { name: '토요 초등반', subject: '발레', ageGroup: '초1~4', capacity: 12, fee: 150000, days: SAT, start: '11:30', end: '12:40', fill: 9 },
      { name: '예중 입시반', subject: '발레', ageGroup: '초5~6', capacity: 6, fee: 350000, days: MWF, start: '18:30', end: '20:30', fill: 5 },
    ],
    extras: [
      { title: '12월 정기 공연 의상비', amount: 85000, daysAgo: 11, dueInDays: 10, target: { classes: ['유아 발레', '초등 기초', '초등 중급', '토요 유아반'] }, paidRatio: 0.75 },
      { title: '공연 대관·촬영비', amount: 40000, daysAgo: 3, dueInDays: 14, target: 'all', paidRatio: 0.3 },
    ],
    notices: [
      { title: '12월 정기 공연 리허설 일정', content: '12월 14일(일) 오후 1시 리허설이 있습니다. 머리는 번 헤어로, 의상은 스튜디오에서 갈아입어요.', daysAgo: 5 },
      { title: '발레복·타이츠 색상 안내', content: '유아반은 연분홍 레오타드, 초등반은 남색 레오타드로 통일해요. 타이츠는 살구색이에요.', daysAgo: 12 },
    ],
    memos: ['유연성 좋음 · 공연 솔로', '발목 테이핑 필요', '예중 입시 준비(2027)'],
  },
];

// ─── 차량(셔틀) ───

interface BusPlan {
  vehicle: string;
  note: string;
  days: DayOfWeek[];
  pickupTime: string;
  dropoffTime: string;
  stops: string[];
  riders: number;
}

const BUS_PLANS: Partial<Record<Kind, BusPlan[]>> = {
  soccer: [
    { vehicle: '1호차', note: '스타렉스 · 기사 박기사', days: ['MON', 'TUE', 'WED', 'THU', 'FRI'], pickupTime: '15:20', dropoffTime: '19:10', stops: ['해오름아파트 정문', '초록마을 3단지', '송파초 후문', '올림픽공원역 2번 출구'], riders: 16 },
  ],
  taekwondo: [
    { vehicle: '1호차', note: '노란 버스 · 기사 최기사', days: ['MON', 'TUE', 'WED', 'THU', 'FRI'], pickupTime: '13:40', dropoffTime: '18:00', stops: ['한빛아파트 101동', '동일로 상가 앞', '노원초 정문', '중계역 3번 출구'], riders: 18 },
    { vehicle: '2호차', note: '카니발 · 기사 이기사', days: ['MON', 'TUE', 'WED', 'THU', 'FRI'], pickupTime: '14:40', dropoffTime: '18:50', stops: ['상계주공 5단지', '수락초 후문', '마들역 1번 출구'], riders: 14 },
  ],
  swim: [
    { vehicle: '노란 차량', note: '스타리아 · 기사 정기사', days: ['TUE', 'THU', 'SAT'], pickupTime: '13:30', dropoffTime: '17:10', stops: ['개포래미안 정문', '대치초 후문', '구룡역 2번 출구'], riders: 10 },
  ],
};
const DEMO_SHUTTLE_PIN = process.env.DEMO_SHUTTLE_PIN ?? '2580';

/** 체험 학원 정류장 좌표: 학원을 가운데 두고 차량마다 다른 방향으로 고리 모양(등원·하원 같은 정류장은 같은 자리) */
function demoStopPosition(center: { lat: number; lng: number }, index: number, count: number, vehicleIndex: number) {
  const angle = (vehicleIndex * 150 + (index * 200) / Math.max(1, count - 1) - 100) * (Math.PI / 180);
  const km = 0.9 + 0.35 * index;
  return {
    lat: Number((center.lat + (km / 111) * Math.sin(angle)).toFixed(6)),
    lng: Number((center.lng + (km / 88) * Math.cos(angle)).toFixed(6)),
  };
}

function hashPin(pin: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(pin, salt, 32).toString('hex')}`;
}

const addMinutes = (time: string, minutes: number) => {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

// ─── 이름·번호 만들기 ───

const SURNAMES = ['김', '김', '김', '이', '이', '박', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '류', '홍', '전', '문'];
const CHILD_NAMES = [
  '서준', '하준', '도윤', '시우', '은우', '지호', '이준', '선우', '유준', '우진', '민준', '건우', '현우', '준우', '연우', '주원', '예준', '로운', '이안', '태윤',
  '시윤', '지훈', '승우', '정우', '도현', '준서', '하율', '지환', '은찬', '유찬', '서아', '하윤', '지유', '서윤', '하은', '지안', '아린', '수아', '시아', '윤서',
  '채원', '예린', '다은', '지우', '하린', '소율', '은서', '나윤', '다인', '서연', '유나', '리아', '아윤', '수현', '민서', '가온', '나래', '다솜', '라희', '채아',
  '예서', '로아', '주아', '서하', '지아', '하엘', '연서', '세아', '이서', '도하', '라온', '시온', '하람', '은재', '지율', '서진', '태오', '이현', '건호', '재윤',
];
const MOTHER_NAMES = ['지은', '수진', '민정', '혜진', '은영', '정희', '미영', '현주', '선영', '유진', '지현', '소영', '은정', '보람', '혜원', '진아', '수연', '나영', '세미', '윤희', '다혜', '주연', '은비', '한나'];
const FATHER_NAMES = ['성호', '재훈', '동현', '준혁', '민수', '상우', '정훈', '태영', '기범', '현석', '승철', '영준'];
const WAIT_NOTES = ['형제 재원 중', '화요일만 가능', '이사 예정(12월)', '체험 수업 1회 함', '친구 소개'];

function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

// ─── 날짜(한국 시간) ───

const DAY_MS = 86_400_000;
const kstDate = (d: Date) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
const at = (date: string, time = '10:00') => new Date(`${date}T${time}:00+09:00`);
const addDays = (date: string, days: number) => kstDate(new Date(at(date, '12:00').getTime() + days * DAY_MS));
const monthOf = (date: string) => date.slice(0, 7);
const shiftMonth = (month: string, diff: number) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + diff, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const DOW: DayOfWeek[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const dowOf = (date: string) => DOW[new Date(`${date}T12:00:00+09:00`).getUTCDay()];
const runsOnDemo = (days: DayOfWeek[], date: string) => days.includes(dowOf(date));

function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
const token = () => randomBytes(18).toString('base64url');

interface Student {
  id: string;
  classId: string;
  className: string;
  name: string;
  parentName: string;
  parentPhone: string;
  fatherName: string;
  status: RosterStudentStatus;
  createdAt: Date;
  startDate: Date | null;
  memo: string | null;
  fee: number;
}

/**
 * 주인 계정(owner)에 체험 학원 하나를 만들고 3개월치 예시 데이터를 채운다(isDemo라 발송은 기록만).
 * 운영 체험 계정(demo-seed)과, 가입한 사람의 ‘체험 학원으로 둘러보기’(DemoAcademyService)가 함께 쓴다.
 */
export async function seedAcademy(
  prisma: PrismaClient,
  profile: Profile,
  owner: { id: string; createdAt: Date },
  now: Date,
  opts: { name?: string } = {},
) {
  const academyName = opts.name ?? profile.academy.name;
  const r = rng(`${profile.kind}-edupick-demo`);
  const pick = <T>(list: T[]) => list[Math.floor(r() * list.length)];
  const chance = (p: number) => r() < p;
  const today = kstDate(now);
  const month = monthOf(today);
  const webBase = (process.env.WEB_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  const payUrl = (t: string) => `${webBase}/pay/${t}`;
  const academy = await prisma.academy.create({
    data: {
      ownerId: owner.id,
      ...profile.academy,
      name: academyName,
      // 체험 학원은 확인된 학원으로 둔다(어차피 발송은 기록만 남는다)
      verifiedAt: now,
      verifiedBy: 'demo',
      ...profile.bank,
      isDemo: true,
      // 차량(PLUS 요금제)까지 보여 줄 수 있게
      plan: AcademyPlan.PLUS,
      // 대기 신청 링크도 켜 둔다(설명하며 QR을 보여 줄 수 있게)
      joinEnabled: true,
      joinCode: randomBytes(5).toString('hex').slice(0, 8),
      autoRemindEnabled: profile.autoRemind,
      autoRemindDaysAfterDue: 3,
      payDayMode: profile.payDayMode ?? PayDayMode.FIXED,
      payDay: 10,
      // 시작일에 내는 학원은 납부일 3일 전 자동 안내를 켜 둔다(‘납부 전’ 상태 시연)
      autoInvoiceEnabled: profile.payDayMode === PayDayMode.START_DAY,
      autoInvoiceDaysBefore: profile.payDayMode === PayDayMode.START_DAY ? 3 : 0,
      siblingDiscountType: profile.sibling?.type ?? null,
      siblingDiscountValue: profile.sibling?.value ?? 0,
      monthlyFeeMin: Math.min(...profile.classes.map((c) => c.fee)),
      monthlyFeeMax: Math.max(...profile.classes.map((c) => c.fee)),
      createdAt: owner.createdAt,
    },
  });

  // 반(타임)
  const classIds = new Map<string, string>();
  for (const spec of profile.classes) {
    const klass = await prisma.class.create({
      data: {
        academyId: academy.id,
        instructorId: owner.id,
        name: spec.name,
        subject: spec.subject,
        ageGroup: spec.ageGroup,
        maxStudents: spec.capacity,
        monthlyFee: spec.fee,
        schedules: { create: spec.days.map((dayOfWeek) => ({ dayOfWeek, startTime: spec.start, endTime: spec.end })) },
      },
    });
    classIds.set(spec.name, klass.id);
  }

  // 원생: 반마다 채우고, 형제(같은 학부모 번호)·휴원·퇴원·이번 달 신규를 섞는다
  const usedNames = new Set<string>();
  let phoneSeq = 1;
  const families: Array<{ surname: string; parentName: string; fatherName: string; phone: string }> = [];
  const newFamily = (surname: string, forcePhone?: string) => {
    const fam = {
      surname,
      parentName: `${pick(SURNAMES)}${pick(MOTHER_NAMES)}`,
      fatherName: `${surname}${pick(FATHER_NAMES)}`,
      phone: forcePhone ?? `0100000${String(1000 + phoneSeq++).padStart(4, '0')}`,
    };
    families.push(fam);
    return fam;
  };
  const childName = (surname: string) => {
    for (let i = 0; i < 50; i++) {
      const name = `${surname}${pick(CHILD_NAMES)}`;
      if (!usedNames.has(name)) {
        usedNames.add(name);
        return name;
      }
    }
    const name = `${surname}${pick(CHILD_NAMES)}${usedNames.size}`;
    usedNames.add(name);
    return name;
  };

  const students: Student[] = [];
  const makeStudent = (spec: ClassSpec, status: RosterStudentStatus, opts: { daysAgo?: number; forcePhone?: string } = {}) => {
    let fam: (typeof families)[number];
    if (!opts.forcePhone && families.length > 4 && chance(0.12)) fam = pick(families);
    else fam = newFamily(pick(SURNAMES), opts.forcePhone);
    const daysAgo = opts.daysAgo ?? 40 + Math.floor(r() * 480);
    const createdAt = new Date(now.getTime() - daysAgo * DAY_MS);
    const student: Student = {
      id: randomUUID(),
      classId: classIds.get(spec.name)!,
      className: spec.name,
      name: childName(fam.surname),
      parentName: fam.parentName,
      parentPhone: fam.phone,
      fatherName: fam.fatherName,
      status,
      createdAt,
      // 수업 시작일은 필수: 등록한 날을 시작일로(시작일 방식 학원은 이 날짜가 매달 납부일)
      startDate: at(kstDate(createdAt), '00:00'),
      memo: chance(0.08) ? pick(profile.memos) : null,
      fee: spec.fee,
    };
    students.push(student);
    return student;
  };

  profile.classes.forEach((spec, index) => {
    const active = spec.scenario ? spec.capacity - 1 : spec.fill ?? spec.capacity;
    for (let i = 0; i < active; i++) {
      // 첫 반 첫 원생은 ‘번호가 틀린’ 학부모(체험 발송기에서 9999로 끝나면 실패) → 발송 실패·다시 보내기 시연
      makeStudent(spec, RosterStudentStatus.ACTIVE, index === 0 && i === 0 ? { forcePhone: '01000009999' } : {});
    }
    if (spec.scenario === 'openSeat') {
      const left = makeStudent(spec, RosterStudentStatus.LEFT);
      left.memo = '11월 말 이사로 퇴원';
    }
  });
  // 휴원 2명(정원에 안 셈)
  for (let i = 0; i < 2; i++) makeStudent(pick(profile.classes), RosterStudentStatus.PAUSED).memo = i === 0 ? '부상으로 12월까지 휴원' : '가족 여행(한 달)';

  // 이번 달 신규: 중간 등록 1명(일할 계산 청구됨), 최근 등록 2명(아직 청구 전)
  const actives = students.filter((s) => s.status === RosterStudentStatus.ACTIVE && s.parentPhone !== '01000009999');
  const day = Number(today.slice(8, 10));
  if (day >= 6) {
    const mid = actives[3];
    const midDay = Math.max(2, Math.min(day - 2, 16));
    mid.createdAt = at(`${month}-${String(midDay - 2).padStart(2, '0')}`);
    mid.startDate = at(`${month}-${String(midDay).padStart(2, '0')}`, '00:00');
    mid.memo = '체험 수업 후 등록';
  }
  const recentJoin = [actives[8], actives[15]].filter(Boolean);
  for (const s of recentJoin) {
    s.createdAt = new Date(now.getTime() - 2 * DAY_MS);
    s.startDate = at(addDays(today, 3), '00:00');
    s.memo = '이번 주 신규 등록';
  }

  await prisma.rosterStudent.createMany({
    data: students.map((s) => ({
      id: s.id,
      academyId: academy.id,
      classId: s.classId,
      name: s.name,
      parentName: null,
      parentPhone: s.parentPhone,
      monthlyFee: null,
      memo: s.memo,
      status: s.status,
      startDate: s.startDate,
      createdAt: s.createdAt,
    })),
  });

  // 청구(지난 2달 + 이번 달)
  const discount = { type: profile.sibling?.type ?? null, value: profile.sibling?.value ?? 0 };
  const payDays = { payDayMode: profile.payDayMode ?? PayDayMode.FIXED, payDay: 10 };
  const invoiceRows: Prisma.InvoiceCreateManyInput[] = [];
  const logRows: Prisma.MessageLogCreateManyInput[] = [];
  const byId = new Map(students.map((s) => [s.id, s]));
  const failText = friendlySendError('[mock] invalid number(없는 번호)');
  let mismatchUsed = false;
  const clampPast = (date: Date) => (date.getTime() > now.getTime() - 3600_000 ? new Date(now.getTime() - 3600_000) : date);

  for (const offset of [-2, -1, 0]) {
    const m = shiftMonth(month, offset);
    const monthStart = at(`${m}-01`, '09:00');
    // 그 달 1일에 있던 원생(이번 달은 중간 등록 1명 포함, 최근 등록 2명 제외). 퇴원생은 지난달까지
    const eligible = students.filter((s) => {
      if (offset === 0) return s.status === RosterStudentStatus.ACTIVE && !recentJoin.includes(s);
      return s.createdAt < monthStart;
    });
    const { drafts } = draftInvoices(
      eligible.map((s) => ({ id: s.id, name: s.name, parentPhone: s.parentPhone, createdAt: s.createdAt, startDate: s.startDate, fee: s.fee })),
      m,
      discount,
      new Map(),
      undefined,
      payDays,
    );
    const lateIndex = new Set<number>(offset === -1 ? [5, 21] : []);
    drafts.forEach((draft, index) => {
      const s = byId.get(draft.studentId)!;
      const due = draft.dueDate;
      const startDay = payDays.payDayMode === PayDayMode.START_DAY;
      // 고정일 학원은 1일에 한 번에, 시작일 학원은 납부일 3일 전 자동 안내(오늘보다 늦으면 아직 안 보냄 → 청구 안 함)
      let sentDate = s.startDate && monthOf(kstDate(s.startDate)) === m ? kstDate(new Date(s.startDate.getTime() - DAY_MS)) : `${m}-01`;
      if (startDay) sentDate = addDays(due, -3) < `${m}-01` ? `${m}-01` : addDays(due, -3);
      if (offset === 0 && sentDate > today) return;
      const sentAt = at(sentDate, '10:05');
      // 납부일이 아직 안 온 이번 달 청구서(‘납부 전’)
      const beforeDue = offset === 0 && due >= today;
      const payToken = token();
      const failed = s.parentPhone === '01000009999' && offset === 0;
      let status: InvoiceStatus = InvoiceStatus.PAID;
      if (offset === 0) {
        const roll = r();
        status = failed
          ? InvoiceStatus.UNPAID
          : beforeDue
            ? roll < 0.3 ? InvoiceStatus.PAID : roll < 0.4 ? InvoiceStatus.REPORTED : InvoiceStatus.UNPAID
            : roll < 0.74 ? InvoiceStatus.PAID : roll < 0.81 ? InvoiceStatus.REPORTED : InvoiceStatus.UNPAID;
      } else if (lateIndex.has(index) && s.status === RosterStudentStatus.ACTIVE) {
        status = InvoiceStatus.UNPAID;
      }
      // 입금 날짜: 안내 다음 날 ~ 기한 며칠 뒤(오늘을 넘지 않게)
      const lastDay = offset === 0 ? today : addDays(`${shiftMonth(m, 1)}-01`, -1);
      const span = Math.max(1, Math.round((at(lastDay).getTime() - sentAt.getTime()) / DAY_MS));
      const paidAt = clampPast(new Date(sentAt.getTime() + (1 + Math.floor(r() * Math.min(span, 14))) * DAY_MS + Math.floor(r() * 8) * 3600_000));
      const reportedAt = new Date(paidAt.getTime() - (2 + Math.floor(r() * 20)) * 3600_000);
      const dueDate = at(due, '00:00');
      const overdueDays = Math.floor((now.getTime() - dueDate.getTime()) / DAY_MS);
      const remindCount = status === InvoiceStatus.UNPAID && !failed && overdueDays >= 3 ? (offset < 0 ? 2 : profile.autoRemind ? 1 + (chance(0.3) ? 1 : 0) : 0) : 0;
      // 이번 달 입금 알림 중 첫 건은 아빠 이름으로 입금(‘이름 다름’ 시연)
      const mismatch = status === InvoiceStatus.REPORTED && !mismatchUsed;
      if (mismatch) mismatchUsed = true;
      // 입금자명은 대부분 학생 이름(안내대로), 가끔 학부모 이름
      const depositor = mismatch ? s.fatherName : chance(0.85) ? s.name : s.parentName;
      const id = randomUUID();
      invoiceRows.push({
        id,
        academyId: academy.id,
        studentId: s.id,
        billingMonth: m,
        amount: draft.amount,
        baseAmount: draft.baseAmount,
        discountAmount: draft.discountAmount,
        adjustmentNote: draft.notes.length ? draft.notes.join(' · ') : null,
        dueDate,
        status,
        payToken,
        sentAt: failed ? null : sentAt,
        lastSendFailedAt: failed ? sentAt : null,
        lastSendError: failed ? failText : null,
        remindCount,
        autoRemindCount: profile.autoRemind ? remindCount : 0,
        lastRemindedAt: remindCount ? at(addDays(due, 3 + (remindCount - 1) * 7), '10:00') : null,
        reportedAt: status === InvoiceStatus.PAID ? (chance(0.8) ? reportedAt : null) : status === InvoiceStatus.REPORTED ? new Date(now.getTime() - Math.floor(r() * 40 + 2) * 3600_000) : null,
        depositorName: status === InvoiceStatus.UNPAID ? null : depositor,
        paidAt: status === InvoiceStatus.PAID ? paidAt : null,
        paidMethod: status === InvoiceStatus.PAID ? (chance(0.92) ? InvoicePaidMethod.BANK_TRANSFER : InvoicePaidMethod.CASH) : null,
        createdAt: new Date(sentAt.getTime() - 5 * 60_000),
      });
      const message = invoiceMessage(
        { academyName: academyName, studentName: s.name, billingMonth: m, amount: draft.amount, dueDate, payUrl: payUrl(payToken) },
        false,
      );
      logRows.push({
        academyId: academy.id,
        kind: MessageKind.INVOICE,
        channel: MessageChannel.MOCK,
        status: failed ? MessageStatus.FAILED : MessageStatus.SENT,
        recipientPhone: s.parentPhone,
        studentId: s.id,
        invoiceId: id,
        text: message.smsText,
        error: failed ? '[mock] invalid number(없는 번호)' : null,
        createdAt: sentAt,
      });
      for (let k = 0; k < remindCount; k++) {
        logRows.push({
          academyId: academy.id,
          kind: MessageKind.REMINDER,
          channel: MessageChannel.MOCK,
          status: MessageStatus.SENT,
          recipientPhone: s.parentPhone,
          studentId: s.id,
          invoiceId: id,
          text: invoiceMessage({ academyName: academyName, studentName: s.name, billingMonth: m, amount: draft.amount, dueDate, payUrl: payUrl(payToken) }, true).smsText,
          createdAt: at(addDays(due, 3 + k * 7), '10:00'),
        });
      }
    });
  }

  // 추가 청구
  const activeNow = students.filter((s) => s.status === RosterStudentStatus.ACTIVE);
  for (const extra of profile.extras) {
    const createdDate = addDays(today, -extra.daysAgo);
    const createdAt = at(createdDate, '11:20');
    const dueDate = at(addDays(createdDate, extra.dueInDays), '00:00');
    const targets =
      extra.target === 'all'
        ? activeNow.filter((s) => s.createdAt < createdAt)
        : 'classes' in extra.target
          ? activeNow.filter((s) => (extra.target as { classes: string[] }).classes.includes(s.className) && s.createdAt < createdAt)
          : [...activeNow].filter((s) => s.createdAt < createdAt).sort(() => r() - 0.5).slice(0, (extra.target as { pick: number }).pick);
    const charge = await prisma.charge.create({
      data: { academyId: academy.id, title: extra.title, amount: extra.amount, dueDate, createdAt },
    });
    targets.forEach((s, index) => {
      const amount = extra.varied && index < extra.varied.count ? extra.varied.amount : extra.amount;
      const failed = s.parentPhone === '01000009999';
      const roll = r();
      const status = failed ? InvoiceStatus.UNPAID : roll < extra.paidRatio ? InvoiceStatus.PAID : roll < extra.paidRatio + 0.05 ? InvoiceStatus.REPORTED : InvoiceStatus.UNPAID;
      const span = Math.max(1, extra.daysAgo);
      const paidAt = clampPast(new Date(createdAt.getTime() + (0.5 + r() * Math.min(span - 0.5, 9)) * DAY_MS));
      const payToken = token();
      const id = randomUUID();
      invoiceRows.push({
        id,
        academyId: academy.id,
        studentId: s.id,
        billingMonth: monthOf(createdDate),
        chargeKey: charge.id,
        chargeId: charge.id,
        title: extra.title,
        amount,
        baseAmount: extra.amount,
        adjustmentNote: amount !== extra.amount ? extra.varied!.note : null,
        dueDate,
        status,
        payToken,
        sentAt: failed ? null : createdAt,
        lastSendFailedAt: failed ? createdAt : null,
        lastSendError: failed ? failText : null,
        reportedAt: status === InvoiceStatus.REPORTED ? new Date(now.getTime() - Math.floor(r() * 30 + 2) * 3600_000) : null,
        depositorName: status === InvoiceStatus.UNPAID ? null : s.parentName,
        paidAt: status === InvoiceStatus.PAID ? paidAt : null,
        paidMethod: status === InvoiceStatus.PAID ? InvoicePaidMethod.BANK_TRANSFER : null,
        createdAt,
      });
      logRows.push({
        academyId: academy.id,
        kind: MessageKind.INVOICE,
        channel: MessageChannel.MOCK,
        status: failed ? MessageStatus.FAILED : MessageStatus.SENT,
        recipientPhone: s.parentPhone,
        studentId: s.id,
        invoiceId: id,
        text: extraChargeMessage({ academyName: academyName, studentName: s.name, title: extra.title, amount, dueDate, payUrl: payUrl(payToken) }, false).smsText,
        error: failed ? '[mock] invalid number(없는 번호)' : null,
        createdAt,
      });
    });
  }
  await prisma.invoice.createMany({ data: invoiceRows });

  // 휴강 공지가 있는 날짜(반이 수업하는 요일에 맞춘다)
  const changeDates = new Map<NoticeSpec, string>();
  for (const notice of profile.notices.filter((n) => n.change && n.className)) {
    const spec = profile.classes.find((c) => c.name === notice.className)!;
    for (let back = notice.daysAgo; back < notice.daysAgo + 7; back++) {
      const date = addDays(today, -back);
      if (spec.days.includes(dowOf(date))) {
        changeDates.set(notice, date);
        break;
      }
    }
  }
  const cancelledOn = new Set([...changeDates].map(([notice, date]) => `${notice.className}|${date}`));

  // 출결: 어제까지 2주. 오늘은 비워 둔다(설명하면서 직접 체크). 휴강한 날 그 반은 비운다
  const attendanceRows: Prisma.AttendanceCreateManyInput[] = [];
  for (let back = 14; back >= 1; back--) {
    const date = addDays(today, -back);
    const dow = dowOf(date);
    for (const spec of profile.classes.filter((c) => c.days.includes(dow) && !cancelledOn.has(`${c.name}|${date}`))) {
      for (const s of students.filter((x) => x.className === spec.name && x.status === RosterStudentStatus.ACTIVE)) {
        if (s.createdAt > at(date, '00:00') || (s.startDate && s.startDate > at(date, '23:00'))) continue;
        const roll = r();
        const status = roll < 0.9 ? AttendanceStatus.PRESENT : roll < 0.94 ? AttendanceStatus.LATE : AttendanceStatus.ABSENT;
        const notified = status === AttendanceStatus.ABSENT && chance(0.8);
        attendanceRows.push({ academyId: academy.id, studentId: s.id, date, status, notifiedAt: notified ? at(date, spec.end) : null, createdAt: at(date, spec.start) });
        if (notified) {
          logRows.push({
            academyId: academy.id,
            kind: MessageKind.ATTENDANCE,
            channel: MessageChannel.MOCK,
            status: MessageStatus.SENT,
            recipientPhone: s.parentPhone,
            studentId: s.id,
            text: absenceMessage({ academyName: academyName, studentName: s.name, date }).smsText,
            createdAt: at(date, spec.end),
          });
        }
      }
    }
  }
  await prisma.attendance.createMany({ data: attendanceRows });

  // 공지
  for (const notice of profile.notices) {
    const changeDate = changeDates.get(notice);
    const createdAt = changeDate ? at(changeDate, '12:40') : at(addDays(today, -notice.daysAgo), notice.className ? '13:10' : '17:30');
    const classId = notice.className ? classIds.get(notice.className)! : null;
    if (notice.change && changeDate) {
      const spec = profile.classes.find((c) => c.name === notice.className)!;
      const text = classChangeNotice(
        { className: spec.name, date: changeDate, startTime: spec.start, type: notice.change.type, reason: notice.change.reason, makeupNote: notice.change.makeupNote },
        changeDate,
      );
      notice.title = text.title;
      notice.content = text.content;
    }
    const recipients = new Map<string, Student>();
    for (const s of students) {
      if (s.status !== RosterStudentStatus.ACTIVE || s.createdAt > createdAt) continue;
      if (classId && s.classId !== classId) continue;
      if (!recipients.has(s.parentPhone)) recipients.set(s.parentPhone, s);
    }
    const broadcast = await prisma.broadcast.create({
      data: { academyId: academy.id, classId, senderId: owner.id, title: notice.title, content: notice.content, recipientCount: recipients.size, createdAt },
    });
    if (notice.change && changeDate && classId) {
      await prisma.classChange.create({
        data: {
          academyId: academy.id,
          classId,
          date: changeDate,
          type: notice.change.type,
          reason: notice.change.reason,
          makeupNote: notice.change.makeupNote,
          broadcastId: broadcast.id,
          createdAt,
        },
      });
    }
    const text = noticeMessage({ academyName: academyName, title: notice.title, content: notice.content }).smsText;
    for (const s of recipients.values()) {
      const failed = s.parentPhone === '01000009999';
      logRows.push({
        academyId: academy.id,
        kind: MessageKind.ANNOUNCEMENT,
        channel: MessageChannel.MOCK,
        status: failed ? MessageStatus.FAILED : MessageStatus.SENT,
        recipientPhone: s.parentPhone,
        studentId: s.id,
        broadcastId: broadcast.id,
        text,
        error: failed ? '[mock] invalid number(없는 번호)' : null,
        createdAt,
      });
    }
  }

  // 대기자와 빈자리 안내
  let waitSeq = 1;
  for (const spec of profile.classes.filter((c) => (c.waiting ?? 0) > 0)) {
    const classId = classIds.get(spec.name)!;
    const entries = Array.from({ length: spec.waiting! }, (_, i) => {
      const surname = pick(SURNAMES);
      return {
        id: randomUUID(),
        academyId: academy.id,
        classId,
        childName: childName(surname),
        parentName: `${pick(SURNAMES)}${pick(MOTHER_NAMES)}`,
        parentPhone: `0100000${String(8000 + waitSeq++).padStart(4, '0')}`,
        note: chance(0.3) ? pick(WAIT_NOTES) : null,
        createdAt: new Date(now.getTime() - (70 - i * Math.floor(60 / spec.waiting!)) * DAY_MS),
        status: WaitlistStatus.WAITING as WaitlistStatus,
        acceptedAt: null as Date | null,
        // 맨 뒤 대기자는 학부모가 링크로 신청한 것으로(‘새 신청’ 시연)
        ...(i === spec.waiting! - 1
          ? {
              source: WaitlistSource.PUBLIC,
              kakaoVerified: true,
              birthYear: 2018 + (i % 3),
              consentAt: new Date(now.getTime() - 26 * 3600_000),
              consentVersion: '2026-11-29',
              statusToken: token(),
              createdAt: new Date(now.getTime() - 26 * 3600_000),
            }
          : {}),
      };
    });
    // 대기 순번은 신청 시각 순서
    for (const entry of entries) Object.assign(entry, { sortAt: entry.createdAt });
    const label = slotLabel(spec.name, spec.days.map((dayOfWeek) => ({ dayOfWeek, startTime: spec.start })));
    const tokens = entries.map(() => token());

    if (spec.scenario === 'accepted' && entries.length >= 2) {
      // 어제 보낸 안내에 2번이 먼저 수락 → 원생 등록 대기(홈 ‘대기자 수락 1건’)
      const sentAt = new Date(now.getTime() - 20 * 3600_000);
      entries[1].status = WaitlistStatus.ACCEPTED;
      entries[1].acceptedAt = new Date(sentAt.getTime() + 25 * 60_000);
      await prisma.waitlistEntry.createMany({ data: entries });
      await prisma.seatOffer.create({
        data: {
          academyId: academy.id,
          classId,
          seats: 1,
          remaining: 0,
          status: SeatOfferStatus.FILLED,
          expiresAt: new Date(sentAt.getTime() + 6 * 3600_000),
          createdAt: sentAt,
          closedAt: entries[1].acceptedAt!,
          recipients: {
            create: entries.map((entry, i) => ({
              entryId: entry.id,
              token: tokens[i],
              sentAt,
              respondedAt: i === 1 ? entry.acceptedAt : i === 2 ? new Date(sentAt.getTime() + 70 * 60_000) : null,
              response: i === 1 ? SeatOfferResponse.ACCEPT : i === 2 ? SeatOfferResponse.LATE : null,
            })),
          },
        },
      });
      entries.forEach((entry, i) =>
        logRows.push({
          academyId: academy.id,
          kind: MessageKind.WAITLIST,
          channel: MessageChannel.MOCK,
          status: MessageStatus.SENT,
          recipientPhone: entry.parentPhone,
          text: seatOfferMessage({ academyName: academyName, childName: entry.childName, slot: label, deadline: '어제 오후 6시', url: `${webBase}/w/${tokens[i]}` }).smsText,
          createdAt: sentAt,
        }),
      );
    } else if (spec.scenario === 'offerOpen') {
      // 2시간 전 보낸 안내가 진행 중: 1번은 ‘이번엔 괜찮아요’, 나머지는 응답 기다림
      const sentAt = new Date(now.getTime() - 2 * 3600_000);
      await prisma.waitlistEntry.createMany({ data: entries });
      await prisma.seatOffer.create({
        data: {
          academyId: academy.id,
          classId,
          seats: 1,
          remaining: 1,
          status: SeatOfferStatus.OPEN,
          expiresAt: new Date(sentAt.getTime() + 6 * 3600_000),
          createdAt: sentAt,
          recipients: {
            create: entries.map((entry, i) => ({
              entryId: entry.id,
              token: tokens[i],
              sentAt,
              respondedAt: i === 0 ? new Date(sentAt.getTime() + 30 * 60_000) : null,
              response: i === 0 ? SeatOfferResponse.DECLINE : null,
            })),
          },
        },
      });
    } else {
      await prisma.waitlistEntry.createMany({ data: entries });
    }
  }

  await prisma.messageLog.createMany({ data: logRows });

  // 차량: 노선(등원·하원), 정류장별 원생, 오늘 등원 운행 기록(이미 지난 시간이면)
  let riderPool = students.filter((s) => s.status === RosterStudentStatus.ACTIVE && !recentJoin.includes(s));
  let vehicles = 0;
  for (const plan of BUS_PLANS[profile.kind] ?? []) {
    const vehicle = await prisma.vehicle.create({
      data: { academyId: academy.id, name: plan.vehicle, note: plan.note, guideToken: token(), guidePinHash: hashPin(DEMO_SHUTTLE_PIN) },
    });
    vehicles += 1;
    const riders = riderPool.slice(0, plan.riders);
    riderPool = riderPool.slice(plan.riders);
    for (const direction of ['PICKUP', 'DROPOFF'] as const) {
      const depart = direction === 'PICKUP' ? plan.pickupTime : plan.dropoffTime;
      const order = direction === 'PICKUP' ? plan.stops : [...plan.stops].reverse();
      const route = await prisma.busRoute.create({
        data: {
          academyId: academy.id,
          vehicleId: vehicle.id,
          name: `${direction === 'PICKUP' ? '등원' : '하원'} ${plan.vehicle} 코스`,
          direction,
          days: plan.days,
          departTime: depart,
        },
      });
      const stopIds: string[] = [];
      for (const [index, name] of order.entries()) {
        const stopRiders = riders.filter((_, i) => i % order.length === (direction === 'PICKUP' ? index : order.length - 1 - index));
        const stop = await prisma.busStop.create({
          data: {
            routeId: route.id,
            order: index,
            name,
            time: addMinutes(depart, 8 + index * 7),
            // 지도 시연용: 학원 둘레 1~2km에 정류장을 둔다(이름과 실제 장소는 맞지 않는다)
            ...demoStopPosition(profile.academy, plan.stops.indexOf(name), plan.stops.length, vehicles),
            riders: { create: stopRiders.map((rider) => ({ routeId: route.id, studentId: rider.id })) },
          },
        });
        stopIds.push(stop.id);
      }
      // 오늘 등원 운행이 이미 끝났을 시간이면 기록을 남긴다(강사 화면·학부모 화면 시연)
      const departAt = at(today, depart);
      if (direction === 'PICKUP' && runsOnDemo(plan.days, today) && now.getTime() > departAt.getTime() + 70 * 60_000) {
        const run = await prisma.busRun.create({ data: { routeId: route.id, date: today, startedAt: departAt, finishedAt: new Date(departAt.getTime() + 55 * 60_000) } });
        const events: Prisma.BusEventCreateManyInput[] = [];
        order.forEach((_, index) => {
          const stopRiders = riders.filter((__, i) => i % order.length === index);
          const time = new Date(departAt.getTime() + (8 + index * 7) * 60_000);
          events.push({ runId: run.id, type: 'ARRIVING', stopId: stopIds[index], at: new Date(time.getTime() - 3 * 60_000) });
          stopRiders.forEach((rider, k) => {
            events.push({ runId: run.id, type: index === 1 && k === 0 ? 'SKIP' : 'BOARD', studentId: rider.id, stopId: stopIds[index], at: new Date(time.getTime() + k * 30_000) });
          });
        });
        const arrive = new Date(departAt.getTime() + 50 * 60_000);
        for (const event of [...events]) {
          if (event.type === 'BOARD') events.push({ runId: run.id, type: 'ALIGHT', studentId: event.studentId, stopId: event.stopId, at: arrive });
        }
        events.push({ runId: run.id, type: 'FINISH', at: new Date(arrive.getTime() + 5 * 60_000) });
        await prisma.busEvent.createMany({ data: events });
      }
    }
  }

  // 반 상태(정원 마감 표시)와 예전 칸(currentStudents)을 맞춘다
  for (const spec of profile.classes) {
    const classId = classIds.get(spec.name)!;
    const active = students.filter((s) => s.classId === classId && s.status === RosterStudentStatus.ACTIVE).length;
    const accepted = spec.scenario === 'accepted' && (spec.waiting ?? 0) >= 2 ? 1 : 0;
    await prisma.class.update({
      where: { id: classId },
      data: { currentStudents: active, status: active + accepted >= spec.capacity ? ClassStatus.FULL : ClassStatus.OPEN },
    });
  }

  const countBy = (status: RosterStudentStatus) => students.filter((s) => s.status === status).length;
  return {
    kind: profile.kind,
    academyId: academy.id,
    academy: academyName,
    classes: profile.classes.length,
    active: countBy(RosterStudentStatus.ACTIVE),
    paused: countBy(RosterStudentStatus.PAUSED),
    left: countBy(RosterStudentStatus.LEFT),
    invoices: invoiceRows.length,
    extras: profile.extras.length,
    attendance: attendanceRows.length,
    waiting: profile.classes.reduce((sum, c) => sum + (c.waiting ?? 0), 0),
    messages: logRows.length,
    vehicles,
  };
}

async function seedProfile(prisma: PrismaClient, profile: Profile, password: string, now: Date) {
  const email = `demo-${profile.kind}@edupick.local`;
  await prisma.user.deleteMany({ where: { email } });
  const owner = await prisma.user.create({
    data: {
      email,
      name: profile.ownerName,
      passwordHash: hashPassword(password),
      role: Role.INSTRUCTOR,
      termsAgreedAt: now,
      termsVersion: TERMS_VERSION,
      createdAt: new Date(now.getTime() - 120 * DAY_MS),
    },
  });
  return { email, ...(await seedAcademy(prisma, profile, owner, now)) };
}

/** 체험 학원 종류(가입한 사람이 고른다) */
export const DEMO_KINDS = PROFILES.map((profile) => ({ kind: profile.kind, label: profile.label, name: profile.academy.name }));
export function demoProfile(kind: string) {
  return PROFILES.find((profile) => profile.kind === kind) ?? null;
}

async function main() {
  const args = process.argv.slice(2);
  const onlyArg = args.find((arg) => arg.startsWith('--only'));
  const only = onlyArg ? (onlyArg.includes('=') ? onlyArg.split('=')[1] : args[args.indexOf(onlyArg) + 1]).split(',') : null;
  const given = new Map(
    (process.env.DEMO_SEED_PASSWORDS ?? '')
      .split(',')
      .map((pair) => pair.trim().split('='))
      .filter((pair) => pair.length === 2 && pair[1]) as Array<[string, string]>,
  );

  const prisma = new PrismaClient();
  const now = new Date();
  try {
    // 예전 체험 계정(원생 6명짜리)은 지운다
    await prisma.user.deleteMany({ where: { email: 'demo-teacher@edupick.local' } });
    for (const profile of PROFILES) {
      if (only && !only.includes(profile.kind)) continue;
      let password = given.get(profile.kind);
      if (!password) {
        password = `${profile.kind}-demo-${randomBytes(3).toString('hex')}`;
        console.log(`[${profile.kind}] 비밀번호를 만들었어요: ${password}`);
      }
      const summary = await seedProfile(prisma, profile, password, now);
      console.log(JSON.stringify(summary));
    }
  } finally {
    await prisma.$disconnect();
  }
}

// 스크립트로 직접 실행할 때만(서버가 seedAcademy를 가져다 쓸 때는 돌지 않는다)
if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
