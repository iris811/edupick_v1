"use client";

import { use, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Phone, SearchX } from "lucide-react";
import { StatusBadge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmSheet, Notice } from "@/components/ui/Feedback";
import { EmptyState, Skeleton } from "@/components/ui/Layout";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";

interface MyWaitlist {
  academy: { name: string; phone: string | null };
  childName: string;
  entries: Array<{
    id: string;
    label: string;
    status: "WAITING" | "ACCEPTED" | "ENROLLED" | "CANCELLED";
    position: number | null;
    createdAt: string;
    /** 빈자리 안내가 와 있으면 응답 링크 토큰 */
    offerToken: string | null;
  }>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers: { "Content-Type": "application/json" } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "요청에 실패했어요.");
  return body as T;
}

const STATUS: Record<MyWaitlist["entries"][number]["status"], { label: string; tone: "info" | "success" | "neutral" }> = {
  WAITING: { label: "대기 중", tone: "info" },
  ACCEPTED: { label: "등록 진행 중", tone: "success" },
  ENROLLED: { label: "등록됨", tone: "success" },
  CANCELLED: { label: "취소됨", tone: "neutral" },
};

/** 학부모가 링크로 신청한 대기를 보고 취소하는 페이지(로그인 없음) */
export default function MyWaitlistPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const queryClient = useQueryClient();
  const queryKey = ["public-waitlist-status", token];
  const status = useQuery({ queryKey, queryFn: () => request<MyWaitlist>(`/public/waitlist-status/${encodeURIComponent(token)}`), retry: false });
  const [cancelling, setCancelling] = useState<MyWaitlist["entries"][number] | null>(null);
  const cancel = useMutation({
    mutationFn: (entryId: string) =>
      request<MyWaitlist>(`/public/waitlist-status/${encodeURIComponent(token)}/cancel`, { method: "POST", body: JSON.stringify({ entryId }) }),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      setCancelling(null);
    },
  });
  const data = status.data;

  return (
    <main id="main-content" className="mx-auto min-h-screen max-w-lg px-4 pb-12 pt-8">
      {status.isLoading ? <Skeleton className="h-48" /> : null}
      {status.error ? <EmptyState icon={<SearchX size={22} />} title="대기 신청을 찾을 수 없어요" description="링크를 다시 확인하거나 학원에 문의해 주세요." /> : null}
      {data ? (
        <>
          <p className="text-sm font-semibold text-text-secondary">{data.academy.name}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">{data.childName} 학생 대기</h1>
          <p className="mt-2 text-sm leading-6 text-text-secondary">순번은 앞사람이 등록하거나 취소하면 당겨져요. 자리가 생기면 카카오톡으로 알려 드려요.</p>
          <ul className="mt-5 space-y-2">
            {data.entries.map((entry) => (
              <li key={entry.id} className="rounded-2xl bg-surface px-4 py-3 shadow-card">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-[15px] font-semibold text-text-primary">{entry.label}</span>
                  <StatusBadge tone={STATUS[entry.status].tone}>{STATUS[entry.status].label}</StatusBadge>
                </div>
                {entry.status === "WAITING" ? (
                  <div className="mt-1 flex items-center gap-2">
                    <p className="flex-1 text-sm text-text-secondary">{entry.position ? `대기 ${entry.position}번째` : "대기 중"}</p>
                    <Button variant="ghost" size="sm" className="text-danger" onClick={() => setCancelling(entry)}>
                      대기 취소
                    </Button>
                  </div>
                ) : null}
                {entry.offerToken ? (
                  <ButtonLink href={`/w/${entry.offerToken}`} className="mt-2 w-full">
                    <BellRing size={18} /> 빈자리 안내가 와 있어요 · 답하기
                  </ButtonLink>
                ) : null}
              </li>
            ))}
          </ul>
          {cancel.error instanceof Error ? (
            <Notice tone="danger" className="mt-3">
              {cancel.error.message}
            </Notice>
          ) : null}
          {data.academy.phone ? (
            <a href={`tel:${data.academy.phone}`} className="mt-6 flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-medium text-text-secondary hover:bg-black/5">
              <Phone size={16} /> 학원에 전화하기 {data.academy.phone}
            </a>
          ) : null}
          <ConfirmSheet
            open={cancelling !== null}
            tone="danger"
            title={cancelling ? `${cancelling.label} 대기를 취소할까요?` : ""}
            description="취소하면 순번이 없어져요. 다시 신청하면 맨 뒤 순번이 돼요."
            confirmLabel="대기 취소"
            busy={cancel.isPending}
            onClose={() => setCancelling(null)}
            onConfirm={() => cancelling && cancel.mutate(cancelling.id)}
          />
        </>
      ) : null}
    </main>
  );
}
