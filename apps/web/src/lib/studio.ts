"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AcademyPlan } from "@/lib/plans";

export interface StudioAcademy {
  /** 영업 설명용 체험 학원(문자가 실제로 나가지 않음) */
  isDemo?: boolean;
  /** 요금제(차량은 PLUS부터). 이름은 lib/plans.ts */
  plan?: AcademyPlan;
  address?: string;
  categories?: string[];
  /** 학원 관리자(만든 사람)의 직함 */
  ownerTitle?: string | null;
  bizNo?: string | null;
  /** 운영팀 확인. 비어 있으면 새 학원이라 학부모 발송이 하루 50건까지 */
  verifiedAt?: string | null;
  /** 처음 설정 마법사에서 다음에 할 단계(2~5). 비어 있으면 끝 */
  onboardingStep?: number | null;
  /** 빈자리 안내 기본값(마지막으로 쓴 방식·응답 시간) */
  seatOfferMode?: SeatOfferMode;
  seatOfferHours?: number;
  id: string;
  name: string;
  phone: string | null;
  bankName: string | null;
  bankAccount: string | null;
  bankHolder: string | null;
  hasBankAccount: boolean;
  activeStudentCount: number;
  autoRemindEnabled: boolean;
  autoRemindDaysAfterDue: number;
  autoRemindRepeat: boolean;
  siblingDiscountType: "AMOUNT" | "PERCENT" | null;
  siblingDiscountValue: number;
  /** 납부일: FIXED(모두 payDay일) / START_DAY(원생마다 수업 시작일의 날짜) */
  payDayMode: PayDayMode;
  payDay: number;
  /** 납부일 자동 안내 */
  autoInvoiceEnabled: boolean;
  autoInvoiceDaysBefore: number;
  /** 강사(TEACHER)면 담당 반만 */
  classes: Array<{ id: string; name: string; monthlyFee: number; instructorId: string | null }>;
  /** 이 학원에서 내 역할 */
  myRole: AcademyRole;
}

export type PayDayMode = "FIXED" | "START_DAY";
export type AcademyRole = "OWNER" | "MANAGER" | "TEACHER";
export const ROLE_LABEL: Record<AcademyRole, string> = { OWNER: "학원 관리자", MANAGER: "관리자", TEACHER: "강사" };

/** 직함 고르기(권한과 따로 보여 준다) */
export const TITLE_CHOICES = ["원장", "실장", "강사"] as const;

/** 수납·차량·대기·설정은 학원 관리자와 관리자만 */
export const canManage = (academy: Pick<StudioAcademy, "myRole"> | null | undefined) => academy?.myRole !== "TEACHER";

/** ‘매달 10일’, ‘매달 말일’ */
export const payDayLabel = (day: number) => (day >= 31 ? "매달 말일" : `매달 ${day}일`);

/** 원생의 매달 납부일: 원생 지정 → (시작일 방식이면) 수업 시작일의 날짜 → 학원 납부일 */
export function studentPayDay(student: Pick<RosterStudent, "payDay" | "startDate">, academy: Pick<StudioAcademy, "payDayMode" | "payDay">) {
  if (student.payDay) return student.payDay;
  if (academy.payDayMode === "START_DAY" && student.startDate) {
    return new Date(new Date(student.startDate).getTime() + 9 * 3600_000).getUTCDate();
  }
  return academy.payDay;
}

/**
 * 엑셀·구글시트에서 붙여 넣은 수업 시작일을 'YYYY-MM-DD'로. 못 읽으면 null.
 * 2026-11-28, 2026.11.28, 2026/11/28, 2026. 11. 28, 26.11.28, 20261128, 2026년 11월 28일, 11/28·11.28·11월 28일(올해)
 */
export function parseStartDate(raw: string, today = todayKst()): string | null {
  const text = raw.trim().replace(/\s+/g, " ");
  if (!text) return null;
  let year: number;
  let month: number;
  let day: number;
  let m = text.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*(일|\.)?$/);
  if (m) [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = text.match(/^(\d{2})[-./](\d{1,2})[-./](\d{1,2})\.?$/))) [year, month, day] = [2000 + Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = text.match(/^(\d{4})(\d{2})(\d{2})$/))) [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = text.match(/^(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*(일|\.)?$/))) [year, month, day] = [Number(today.slice(0, 4)), Number(m[1]), Number(m[2])];
  else return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** 학원 납부일 방식 설명 */
export function describePayDay(academy: Pick<StudioAcademy, "payDayMode" | "payDay">) {
  return academy.payDayMode === "START_DAY" ? "원생마다 수업 시작일" : payDayLabel(academy.payDay);
}

export interface MessagingStatus {
  provider: "mock" | "solapi";
  testMode: boolean;
  alimtalkEnabled: boolean;
  templates: { invoice: boolean; reminder: boolean; notice: boolean };
}

export type RosterStatus = "ACTIVE" | "PAUSED" | "LEFT";

export interface RosterStudent {
  id: string;
  name: string;
  parentName: string | null;
  parentPhone: string;
  classId: string | null;
  monthlyFee: number | null;
  effectiveFee: number | null;
  memo: string | null;
  status: RosterStatus;
  startDate: string | null;
  /** 이 원생만 따로 정한 납부일(없으면 학원 방식) */
  payDay: number | null;
  class: { id: string; name: string; monthlyFee: number } | null;
}

export type InvoiceStatus = "UNPAID" | "REPORTED" | "PAID" | "CANCELLED";

export interface Invoice {
  /** 추가 청구 항목 이름(월 수강료면 null) */
  title: string | null;
  chargeId: string | null;
  id: string;
  billingMonth: string;
  amount: number;
  baseAmount: number | null;
  discountAmount: number;
  adjustmentNote: string | null;
  lastSendFailedAt: string | null;
  lastSendError: string | null;
  depositorMismatch: boolean;
  dueDate: string | null;
  status: InvoiceStatus;
  payUrl: string;
  sentAt: string | null;
  lastRemindedAt: string | null;
  remindCount: number;
  autoRemindCount: number;
  reportedAt: string | null;
  depositorName: string | null;
  paidAt: string | null;
  paidMethod: "BANK_TRANSFER" | "CASH" | "CARD" | "OTHER" | null;
  student: {
    id: string;
    name: string;
    parentName: string | null;
    parentPhone: string;
    status: RosterStatus;
    class: { id: string; name: string } | null;
  };
}

export interface ExtraSummary {
  unpaidCount: number;
  reportedCount: number;
  failedCount: number;
  outstandingAmount: number;
}

export interface ChargeItem {
  id: string;
  title: string;
  amount: number;
  dueDate: string | null;
  classId: string | null;
  createdAt: string;
  count: number;
  paidCount: number;
  reportedCount: number;
  unpaidCount: number;
  failedCount: number;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  cancelled: boolean;
}

export interface InvoiceBoard {
  /** 추가 청구(대회비 등) 중 아직 끝나지 않은 것 */
  extras: ExtraSummary;
  month: string;
  academy: { id: string; name: string; hasBankAccount: boolean };
  summary: {
    count: number;
    paidCount: number;
    reportedCount: number;
    unpaidCount: number;
    /** 납부일이 지난 미납 */
    overdueCount: number;
    failedCount: number;
    totalAmount: number;
    paidAmount: number;
    outstandingAmount: number;
  };
  invoices: Invoice[];
  /** 이번 달 청구서가 없는 재원생. startsLater면 다음 달부터 수업이라 이번 달은 청구하지 않는다 */
  notBilled: Array<{ id: string; name: string; fee: number | null; startDate: string | null; dueDate: string; startsLater: boolean }>;
}

export interface SendResult {
  sent: number;
  failed: Array<{ invoiceId: string; error?: string }>;
  skipped: Array<{ invoiceId: string; name: string; reason: string }>;
}

const SELECTED_KEY = "edupick.studio.academyId";
const SELECTED_EVENT = "edupick:academy-selected";

function readSelected() {
  try {
    return window.localStorage.getItem(SELECTED_KEY);
  } catch {
    return null;
  }
}

/** 내가 원장이거나 초대받은 학원 목록 + 선택된 학원 (여러 개면 마지막 선택 기억) */
export function useStudioAcademies(enabled: boolean) {
  const query = useQuery({
    queryKey: ["studio-academies"],
    queryFn: () => api.get<StudioAcademy[]>("/studio/academies"),
    enabled,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedId(readSelected());
    // 다른 곳(헤더 선택)에서 학원을 바꾸면 하단 탭 등도 따라 바뀐다
    const onChange = () => setSelectedId(readSelected());
    window.addEventListener(SELECTED_EVENT, onChange);
    return () => window.removeEventListener(SELECTED_EVENT, onChange);
  }, []);

  const academies = query.data ?? [];
  const academy = academies.find((item) => item.id === selectedId) ?? academies[0] ?? null;

  const select = (id: string) => {
    setSelectedId(id);
    try {
      window.localStorage.setItem(SELECTED_KEY, id);
      window.dispatchEvent(new Event(SELECTED_EVENT));
    } catch {
      // 저장 실패는 무시 (선택은 이번 화면에서만 유지)
    }
  };

  return { query, academies, academy, select };
}

export function useMessagingStatus(enabled: boolean) {
  return useQuery({
    queryKey: ["studio-messaging-status"],
    queryFn: () => api.get<MessagingStatus>("/studio/messaging/status"),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function currentMonth(offset = 0) {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000); // KST
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(month: string, delta: number) {
  const [year, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, m - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string) {
  const [year, m] = month.split("-");
  return `${year}년 ${Number(m)}월`;
}

export function won(amount: number | null | undefined) {
  return amount == null ? "-" : `${amount.toLocaleString("ko-KR")}원`;
}

export function formatPhone(digits: string) {
  if (!/^\d{10,11}$/.test(digits)) return digits;
  return digits.length === 11
    ? `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`
    : `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function shortDate(value: string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", timeZone: "Asia/Seoul" }).format(
    new Date(value),
  );
}

export interface InvoiceDraft {
  studentId: string;
  name: string;
  /** 그 달 납부일 'YYYY-MM-DD' */
  dueDate: string;
  baseAmount: number;
  discountAmount: number;
  amount: number;
  notes: string[];
  overridden: boolean;
}

export interface InvoicePreview {
  month: string;
  drafts: InvoiceDraft[];
  total: number;
  skippedNoFee: string[];
  notStarted: string[];
}

export type AttendanceStatus = "PRESENT" | "LATE" | "ABSENT";

export interface AttendanceDay {
  date: string;
  rows: Array<{
    student: { id: string; name: string; parentName: string | null; classId: string | null; class: { id: string; name: string } | null };
    status: AttendanceStatus | null;
    notifiedAt: string | null;
    /** 그날 반이 휴강이면 true */
    cancelled: boolean;
  }>;
  summary: { total: number; present: number; late: number; absent: number; unchecked: number; cancelled: number };
  changes: Array<{ id: string; classId: string; type: ClassChangeType; reason: string; venue: string | null; newStartTime: string | null }>;
}

export type ClassChangeType = "CANCEL" | "VENUE" | "TIME";

export interface ClassChangeDay {
  date: string;
  classes: Array<{
    classId: string;
    name: string;
    label: string;
    startTime: string;
    endTime: string;
    activeCount: number;
    change: { id: string; type: ClassChangeType; reason: string; venue: string | null; newStartTime: string | null } | null;
  }>;
  recentVenues: string[];
}

/** 한국 시간 기준 오늘(YYYY-MM-DD) */
export function todayKst() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** ‘11월 28일 (금)’ */
export function dateLabel(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${days[d.getUTCDay()]})`;
}

/** 형제 할인 설명 */
export function describeSiblingDiscount(academy: Pick<StudioAcademy, "siblingDiscountType" | "siblingDiscountValue">) {
  if (!academy.siblingDiscountType || academy.siblingDiscountValue <= 0) return "없음";
  return academy.siblingDiscountType === "PERCENT"
    ? `둘째부터 ${academy.siblingDiscountValue}%`
    : `둘째부터 ${academy.siblingDiscountValue.toLocaleString("ko-KR")}원`;
}

// ─── 대기자 ───

export interface SeatSlot {
  classId: string;
  name: string;
  /** ‘수영 초급(화·목 14:00)’ */
  label: string;
  capacity: number;
  monthlyFee: number;
  activeCount: number;
  waitingCount: number;
  /** 수락했지만 아직 원생 등록 전 */
  acceptedPending: number;
  openSeats: number;
  /** 학부모가 링크로 새로 신청했고 아직 안 본 수 */
  newApplications: number;
  /** 타임표용 시간표 */
  schedules: Array<{ dayOfWeek: DayOfWeek; startTime: string; endTime: string }>;
  offer: SeatOfferSummary | null;
}

export type DayOfWeek = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
export type SeatOfferMode = "SIMULTANEOUS" | "SEQUENTIAL";
export type SeatOfferProgressState = "ACCEPT" | "DECLINE" | "LATE" | "FAILED" | "QUEUED" | "NO_RESPONSE" | "WAITING_REPLY";

export interface SeatOfferSummary {
  id: string;
  seats: number;
  remaining: number;
  mode: SeatOfferMode;
  stepHours: number | null;
  /** 동시: 응답 마감, 순번대로: 지금 차례인 사람의 마감 */
  expiresAt: string | null;
  recipients: number;
  current: { childName: string; expiresAt: string | null } | null;
  progress: Array<{ childName: string; expiresAt: string | null; state: SeatOfferProgressState }>;
}

export type WaitlistStatus = "WAITING" | "ACCEPTED" | "ENROLLED" | "CANCELLED";
export type SeatOfferResponse = "ACCEPT" | "DECLINE" | "LATE";

export interface WaitlistEntry {
  id: string;
  classId: string;
  childName: string;
  parentName: string | null;
  parentPhone: string;
  note: string | null;
  status: WaitlistStatus;
  acceptedAt: string | null;
  /** 강사 직접 추가 / 학부모 링크 신청 */
  source: "TEACHER" | "PUBLIC";
  kakaoVerified: boolean;
  birthYear: number | null;
  /** 이번에 처음 본 링크 신청 */
  isNew?: boolean;
  createdAt: string;
  position: number | null;
  lastOffer: {
    /** 학부모 응답 링크 토큰(/w/[token]) */
    token: string;
    response: SeatOfferResponse | null;
    respondedAt: string | null;
    sentAt: string | null;
    sendError: string | null;
    /** 순번대로: 이 사람의 응답 마감 */
    expiresAt: string | null;
    offer: { status: "OPEN" | "FILLED" | "EXPIRED" | "CLOSED"; createdAt: string; mode: SeatOfferMode };
  } | null;
}

export interface AcceptedWaitlistEntry extends WaitlistEntry {
  slot: string;
  class: { id: string; name: string; monthlyFee: number };
}

/** ‘오늘 오후 6시’ 형태(한국 시간) */
export function deadlineLabel(value: string) {
  const fmt = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(d);
  const target = new Date(value);
  const today = fmt(new Date());
  const tomorrow = fmt(new Date(Date.now() + 86_400_000));
  const day = fmt(target) === today ? "오늘" : fmt(target) === tomorrow ? "내일" : new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", timeZone: "Asia/Seoul" }).format(target);
  const time = new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" }).format(target);
  return `${day} ${time}`;
}

// ─── 공개 대기 신청(대기자 C단계) ───

export interface JoinSettings {
  enabled: boolean;
  code: string | null;
  showWaitCount: boolean;
  requireKakao: boolean;
  /** 서버에 카카오 로그인 키가 있는지(없으면 확인 없이 받고 ‘미확인’ 표시) */
  kakaoAvailable: boolean;
  classes: Array<{ classId: string; label: string; joinOpen: boolean }>;
}
