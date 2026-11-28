"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface StudioAcademy {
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
  classes: Array<{ id: string; name: string; monthlyFee: number }>;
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
  class: { id: string; name: string; monthlyFee: number } | null;
}

export type InvoiceStatus = "UNPAID" | "REPORTED" | "PAID" | "CANCELLED";

export interface Invoice {
  id: string;
  billingMonth: string;
  amount: number;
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

export interface InvoiceBoard {
  month: string;
  academy: { id: string; name: string; hasBankAccount: boolean };
  summary: {
    count: number;
    paidCount: number;
    reportedCount: number;
    unpaidCount: number;
    totalAmount: number;
    paidAmount: number;
    outstandingAmount: number;
  };
  invoices: Invoice[];
  notBilled: Array<{ id: string; name: string; fee: number | null }>;
}

export interface SendResult {
  sent: number;
  failed: Array<{ invoiceId: string; error?: string }>;
  skipped: Array<{ invoiceId: string; name: string; reason: string }>;
}

const SELECTED_KEY = "edupick.studio.academyId";

function readSelected() {
  try {
    return window.localStorage.getItem(SELECTED_KEY);
  } catch {
    return null;
  }
}

/** 강사 소유 학원 목록 + 선택된 학원 (여러 개면 마지막 선택 기억) */
export function useStudioAcademies(enabled: boolean) {
  const query = useQuery({
    queryKey: ["studio-academies"],
    queryFn: () => api.get<StudioAcademy[]>("/studio/academies"),
    enabled,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedId(readSelected());
  }, []);

  const academies = query.data ?? [];
  const academy = academies.find((item) => item.id === selectedId) ?? academies[0] ?? null;

  const select = (id: string) => {
    setSelectedId(id);
    try {
      window.localStorage.setItem(SELECTED_KEY, id);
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
