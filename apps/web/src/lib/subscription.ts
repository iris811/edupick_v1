import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AcademyPlan, PriceBreakdown, Pricing } from "@/lib/plans";

/** 학원 → 에듀픽 이용료(2026-12-03). 서버: apps/api/src/subscription */
export type SubscriptionStatus = "TRIAL" | "ACTIVE" | "PAST_DUE" | "CANCELED";
export type PlatformInvoiceStatus = "UNPAID" | "REPORTED" | "PAID" | "VOID";

export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  TRIAL: "무료 체험 중",
  ACTIVE: "이용 중",
  PAST_DUE: "미납",
  CANCELED: "해지",
};

export const PLATFORM_INVOICE_STATUS_LABEL: Record<PlatformInvoiceStatus, string> = {
  UNPAID: "입금 전",
  REPORTED: "입금 확인 중",
  PAID: "입금 완료",
  VOID: "면제·취소",
};

export const PLATFORM_INVOICE_STATUS_TONE: Record<PlatformInvoiceStatus, "warning" | "info" | "success" | "neutral"> = {
  UNPAID: "warning",
  REPORTED: "info",
  PAID: "success",
  VOID: "neutral",
};

export interface StudioPlatformInvoice {
  id: string;
  plan: AcademyPlan;
  periodStart: string;
  periodEnd: string;
  supplyAmount: number;
  vatAmount: number;
  amount: number;
  status: PlatformInvoiceStatus;
  dueDate: string;
  reportedAt: string | null;
  depositorName: string | null;
  paidAt: string | null;
  taxInvoiceAt: string | null;
  downgradedAt: string | null;
  /** 납부일이 지났는지(입금 전만) */
  overdue: boolean;
  /** 이날부터 에듀픽 셔틀 → 에듀픽(YYYY-MM-DD) */
  downgradeOn: string;
}

export interface StudioSubscription {
  demo: boolean;
  plan: AcademyPlan;
  pricing: Pricing;
  /** 이용료 안내를 받을 학원 관리자 연락처가 있는지 */
  contact: { phone: boolean; email: boolean };
  subscription: {
    id: string;
    status: SubscriptionStatus;
    trialEndsAt: string;
    periodStart: string | null;
    periodEnd: string | null;
    canceledAt: string | null;
    /** 운영팀이 정한 학원별 가격이 있는지(파일럿) */
    hasCustomPrice: boolean;
  } | null;
  /** 다음 청구일(YYYY-MM-DD)과 금액. 해지했으면 null */
  nextCharge: ({ date: string } & PriceBreakdown) | null;
  invoices: StudioPlatformInvoice[];
  bank: { name: string; account: string; holder: string | null } | null;
}

export function useStudioSubscription(academyId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["studio-subscription", academyId],
    queryFn: () => api.get<StudioSubscription>(`/studio/academies/${academyId}/subscription`),
    enabled: Boolean(academyId) && enabled,
    staleTime: 60_000,
  });
}

/** ISO → ‘2027. 1. 2.’ (한국 날짜) */
export function kstDay(iso: string | null | undefined) {
  if (!iso) return "-";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00+09:00`) : new Date(iso);
  return date.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" });
}

/** 기간 끝(다음 기간 시작 자정)의 하루 전까지로 보여 준다 */
export function periodText(start: string, end: string) {
  return `${kstDay(start)} ~ ${kstDay(new Date(new Date(end).getTime() - 1).toISOString())}`;
}

/** 오늘부터 그날까지 남은 날(한국 날짜 기준, 지났으면 음수) */
export function daysUntil(isoOrDate: string) {
  const target = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate) ? new Date(`${isoOrDate}T00:00:00+09:00`) : new Date(isoOrDate);
  const today = new Date(`${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })}T00:00:00+09:00`);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}
