"use client";

import { use, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Clock, Phone, SearchX } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Feedback";
import { EmptyState, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { deadlineLabel } from "@/lib/studio";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";

interface PublicSeatOffer {
  academy: { name: string; phone: string | null };
  childName: string;
  slot: string;
  expiresAt: string | null;
  mode: "SIMULTANEOUS" | "SEQUENTIAL";
  /** 순번대로: 내 응답 시간이 지나 다음 순번으로 넘어감 */
  turnOver: boolean;
  offerStatus: "OPEN" | "FILLED" | "EXPIRED" | "CLOSED";
  response: "ACCEPT" | "DECLINE" | "LATE" | null;
  respondedAt: string | null;
  stillWaiting: boolean;
  enrolled: boolean;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers: { "Content-Type": "application/json" } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "요청에 실패했어요.");
  return body as T;
}

/** 대기자 학부모가 빈자리 안내 문자 링크로 여는 페이지. 먼저 ‘등록할게요’를 누른 분께 자리가 간다 */
export default function SeatOfferPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const queryClient = useQueryClient();
  const queryKey = ["public-seat-offer", token];
  const [declining, setDeclining] = useState(false);
  const offer = useQuery({
    queryKey,
    queryFn: () => request<PublicSeatOffer>(`/public/seat-offers/${encodeURIComponent(token)}`),
    retry: false,
  });
  const respond = useMutation({
    mutationFn: (accept: boolean) =>
      request<PublicSeatOffer>(`/public/seat-offers/${encodeURIComponent(token)}/respond`, {
        method: "POST",
        body: JSON.stringify({ accept }),
      }),
    onSuccess: (data) => {
      setDeclining(false);
      queryClient.setQueryData(queryKey, data);
    },
  });

  const data = offer.data;
  const canAnswer = data?.offerStatus === "OPEN" && !data.response && data.stillWaiting;

  let result: React.ReactNode = null;
  if (data) {
    if (data.enrolled || data.response === "ACCEPT") {
      result = (
        <Card className="mt-3 flex items-start gap-3">
          <CircleCheck size={28} className="shrink-0 text-success" />
          <div>
            <p className="text-base font-semibold text-text-primary">{data.enrolled ? "등록이 확정됐어요" : "자리를 잡았어요"}</p>
            <p className="mt-0.5 text-sm leading-6 text-text-secondary">
              {data.enrolled ? "학원에서 보낸 확정 안내를 확인해 주세요." : "학원에서 확인한 뒤 첫 수업 날짜와 함께 확정 안내를 보내 드려요."}
            </p>
          </div>
        </Card>
      );
    } else if (data.response === "DECLINE") {
      result = (
        <Notice tone="info" className="mt-3">
          <b>이번 자리는 넘겼어요.</b> 대기 순번은 그대로예요. 다음에 자리가 생기면 다시 알려 드려요.
        </Notice>
      );
    } else if (data.response === "LATE" || data.offerStatus === "FILLED") {
      result = (
        <Notice tone="warning" className="mt-3">
          <b>아쉽게도 자리가 찼어요.</b> 먼저 신청하신 분이 있었어요. 대기 순번은 그대로예요.
        </Notice>
      );
    } else if (data.turnOver) {
      result = (
        <Notice tone="warning" className="mt-3">
          <b>응답 시간이 지나 다음 순번으로 넘어갔어요.</b> 대기 순번은 그대로예요. 다음에 자리가 생기면 다시 알려 드려요.
        </Notice>
      );
    } else if (data.offerStatus === "EXPIRED" || data.offerStatus === "CLOSED") {
      result = (
        <Notice tone="warning" className="mt-3">
          <b>안내가 마감됐어요.</b> 대기 순번은 그대로예요. 궁금한 점은 학원에 문의해 주세요.
        </Notice>
      );
    } else if (!data.stillWaiting) {
      result = (
        <Notice tone="info" className="mt-3">
          지금은 대기 명단에 없어요. 학원에 문의해 주세요.
        </Notice>
      );
    }
  }

  return (
    <main id="main-content" className={`mx-auto min-h-screen max-w-lg px-4 pt-8 ${canAnswer ? "pb-40" : "pb-12"}`}>
      {offer.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-36" />
        </div>
      ) : null}

      {offer.error ? (
        <EmptyState icon={<SearchX size={22} />} title="안내를 찾을 수 없어요" description="링크가 바뀌었을 수 있어요. 학원에 문의해 주세요." />
      ) : null}

      {data ? (
        <>
          <p className="text-sm font-semibold text-text-secondary">{data.academy.name}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">빈자리 안내</h1>

          <Card className="mt-5">
            <p className="text-sm text-text-secondary">{data.childName} 학생 대기 중인 타임</p>
            <p className="mt-1 text-xl font-bold text-text-primary">{data.slot}</p>
            {data.offerStatus === "OPEN" && !data.response && data.expiresAt ? (
              <p className="mt-3 flex items-center gap-1.5 text-sm text-text-secondary">
                <Clock size={16} className="shrink-0" /> {deadlineLabel(data.expiresAt)}까지 알려 주세요
              </p>
            ) : null}
          </Card>

          {canAnswer ? (
            <p className="mt-3 text-sm leading-6 text-text-secondary">
              {data.mode === "SEQUENTIAL" ? (
                <>
                  대기 순번에 따라 <b className="text-text-primary">{data.childName} 학생께 먼저</b> 안내드려요. 시간 안에 알려 주지 않으시면 다음 순번으로 넘어가요.
                </>
              ) : (
                <>
                  대기하신 분들께 같은 안내를 드렸어요. <b className="text-text-primary">먼저 ‘등록할게요’를 누르신 분께</b> 자리를 드려요.
                </>
              )}
            </p>
          ) : null}

          {result}

          {respond.error instanceof Error ? (
            <Notice tone="danger" className="mt-3">
              {respond.error.message}
            </Notice>
          ) : null}

          {data.academy.phone ? (
            <a
              href={`tel:${data.academy.phone}`}
              className="mt-6 flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-medium text-text-secondary hover:bg-black/5"
            >
              <Phone size={16} /> 학원에 전화하기 {data.academy.phone}
            </a>
          ) : null}
          <p className="mt-4 text-center text-xs text-text-tertiary">
            에듀픽으로 보낸 안내예요 ·{" "}
            <a href="/privacy" className="underline underline-offset-2 hover:text-text-secondary">개인정보처리방침</a>
          </p>

          {canAnswer ? (
            <StickyActionBar aboveTabBar={false}>
              <div className="space-y-2">
                <Button size="lg" className="w-full" disabled={respond.isPending} onClick={() => respond.mutate(true)}>
                  {respond.isPending && !declining ? "신청하는 중…" : "등록할게요"}
                </Button>
                <Button
                  variant="ghost"
                  className="w-full"
                  disabled={respond.isPending}
                  onClick={() => {
                    setDeclining(true);
                    respond.mutate(false);
                  }}
                >
                  이번엔 괜찮아요
                </Button>
              </div>
            </StickyActionBar>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
