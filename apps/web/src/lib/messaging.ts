"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

/**
 * 학부모에게 가는 메시지는 카카오 알림톡이 기본이다(승인 전·실패 시 같은 내용의 문자).
 * 문구는 서버(apps/api/src/messaging/message-templates.ts)가 하나뿐인 원본이고,
 * 웹 미리보기는 /studio/messaging/templates로 받아 같은 규칙으로 변수를 채운다.
 */

export type TemplateCode =
  | "INVOICE"
  | "REMINDER"
  | "NOTICE"
  | "CLASS_CANCEL"
  | "CLASS_VENUE"
  | "CLASS_TIME"
  | "ABSENCE"
  | "SEAT_OFFER"
  | "SEAT_OFFER_TURN"
  | "ENROLL_CONFIRM"
  | "SHUTTLE_BOARD"
  | "SHUTTLE_ALIGHT"
  | "SHUTTLE_SKIP"
  | "SHUTTLE_ARRIVING";

export interface MessagingTemplates {
  alimtalkEnabled: boolean;
  approved: Record<TemplateCode, boolean>;
  templates: Record<TemplateCode, { name: string; body: string; button?: { name: string; urlPath: string } }>;
  /** 수업 변경 이유와 안내문 앞말(서버 class-change.ts와 같은 목록) */
  classChange: { reasons: Array<{ label: string; phrase: string }>; makeupDefault: string };
}

export function useMessageTemplates() {
  return useQuery({
    queryKey: ["messaging-templates"],
    queryFn: () => api.get<MessagingTemplates>("/studio/messaging/templates"),
    staleTime: Infinity,
  });
}

/** 템플릿 본문에 변수를 채운다. values의 키는 ‘#{}’ 없이(예: 원생명) */
export function fillTemplate(body: string, values: Record<string, string>) {
  return body.replace(/#\{([^}]+)\}/g, (match, key: string) => values[key] ?? match);
}

const won = (amount: number) => `${amount.toLocaleString("ko-KR")}원`;

/** 납부 안내·다시 안내 미리보기 값(서버 invoiceMessage와 같은 규칙) */
export function invoicePreviewValues(input: {
  academyName: string;
  studentName: string;
  billingMonth: string;
  title?: string | null;
  amount: number;
  dueDate?: string | null;
}) {
  const [year, month] = input.billingMonth.split("-");
  const item = input.title?.trim() || `${year}년 ${Number(month)}월 수강료`;
  let due = "학원 안내에 따름";
  if (input.dueDate) {
    const d = new Date(input.dueDate.length === 10 ? `${input.dueDate}T00:00:00+09:00` : input.dueDate);
    const kst = new Date(d.getTime() + 9 * 3600_000);
    due = `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
  }
  return { 학원명: input.academyName, 원생명: input.studentName, 항목: item, 금액: won(input.amount), 납부기한: due };
}
