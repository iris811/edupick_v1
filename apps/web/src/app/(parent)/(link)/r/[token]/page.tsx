"use client";

import { use } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bus, Phone, SearchX } from "lucide-react";
import { StatusBadge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/Layout";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";
const DAY_LABEL: Record<string, string> = { MON: "월", TUE: "화", WED: "수", THU: "목", FRI: "금", SAT: "토", SUN: "일" };

interface Ride {
  academy: { name: string; phone: string | null };
  studentName: string;
  routes: Array<{
    name: string;
    direction: "PICKUP" | "DROPOFF";
    vehicleName: string;
    days: string[];
    departTime: string;
    stopName: string;
    stopTime: string | null;
    runsToday: boolean;
    today: { startedAt: string; finishedAt: string | null; events: Array<{ type: "BOARD" | "ALIGHT" | "SKIP" | "ARRIVING" | "FINISH"; at: string }> } | null;
  }>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers: { "Content-Type": "application/json" } });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const message = Array.isArray(body?.message) ? body.message[0] : body?.message;
    throw new Error(typeof message === "string" ? message : "요청에 실패했어요.");
  }
  return body as T;
}

const clock = (value: string) =>
  new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" }).format(new Date(value));

function eventLabel(type: Ride["routes"][number]["today"] extends infer T ? (T extends { events: Array<infer E> } ? E : never) : never, direction: "PICKUP" | "DROPOFF", stopName: string) {
  switch (type.type) {
    case "BOARD":
      return "차에 탔어요";
    case "ALIGHT":
      return direction === "PICKUP" ? "학원에 도착해 내렸어요" : `${stopName}에서 내렸어요`;
    case "SKIP":
      return "오늘 타지 않았어요";
    case "ARRIVING":
      return `곧 ${stopName}에 도착해요`;
    default:
      return "운행 끝";
  }
}

/**
 * 학부모 차량 현황(로그인 없음). 승하차 카카오 알림톡의 ‘차량 현황 보기’ 버튼으로 들어온다.
 * 알림은 카톡으로 가므로 여기서 켤 것은 없다(앱 설치·알림 허용 없음).
 */
export default function RidePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const ride = useQuery({
    queryKey: ["public-ride", token],
    queryFn: () => request<Ride>(`/public/ride/${encodeURIComponent(token)}`),
    retry: false,
    // 운행 중이면 30초마다 새로
    refetchInterval: (query) => (query.state.data?.routes.some((route) => route.today && !route.today.finishedAt) ? 30_000 : false),
  });
  const data = ride.data;

  return (
    <main id="main-content" className="mx-auto min-h-screen max-w-lg px-4 pb-12 pt-8">
      {ride.isLoading ? <Skeleton className="h-64" /> : null}
      {ride.error ? <EmptyState icon={<SearchX size={22} />} title="차량 현황 링크를 찾을 수 없어요" description="학원에 새 링크를 받아 주세요." /> : null}
      {data ? (
        <>
          <p className="text-sm font-semibold text-text-secondary">{data.academy.name}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">{data.studentName} 학생 차량</h1>

          <p className="mt-2 text-sm leading-6 text-text-secondary">탔을 때, 내렸을 때, 곧 도착할 때 학원에서 카카오톡으로 알려 드려요. 따로 설정할 것은 없어요.</p>

          {/* 노선과 오늘 기록 */}
          <ul className="mt-4 space-y-2">
            {data.routes.map((route, index) => (
              <li key={`${route.name}-${index}`}>
                <Card>
                  <div className="flex items-center gap-2">
                    <Bus size={18} className="shrink-0 text-primary" />
                    <p className="min-w-0 flex-1 text-[15px] font-semibold text-text-primary">
                      {route.direction === "PICKUP" ? "등원" : "하원"} · {route.vehicleName}
                    </p>
                    {route.today && !route.today.finishedAt ? (
                      <StatusBadge tone="info">운행 중</StatusBadge>
                    ) : route.today?.finishedAt ? (
                      <StatusBadge tone="neutral">운행 끝</StatusBadge>
                    ) : route.runsToday ? (
                      <StatusBadge tone="neutral">오늘 {route.departTime} 출발</StatusBadge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm text-text-secondary">
                    {route.stopName}
                    {route.stopTime ? ` · ${route.stopTime} 예정` : ""} · {route.days.map((day) => DAY_LABEL[day]).join("·")}
                  </p>
                  {route.today && route.today.events.length > 0 ? (
                    <ol className="mt-3 space-y-1.5 border-l-2 border-primary-soft pl-3">
                      {route.today.events.map((event, i) => (
                        <li key={i} className="text-sm">
                          <span className="font-semibold tabular-nums text-text-primary">{clock(event.at)}</span>{" "}
                          <span className="text-text-secondary">{eventLabel(event, route.direction, route.stopName)}</span>
                        </li>
                      ))}
                    </ol>
                  ) : route.runsToday ? (
                    <p className="mt-2 text-sm text-text-tertiary">아직 기록이 없어요.</p>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>

          {data.academy.phone ? (
            <a href={`tel:${data.academy.phone}`} className="mt-6 flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-medium text-text-secondary hover:bg-black/5">
              <Phone size={16} /> 학원에 전화하기 {data.academy.phone}
            </a>
          ) : null}
          <p className="mt-2 text-center text-xs text-text-tertiary">차량 위치는 보내지 않아요. 인솔 선생님이 누른 승하차 기록만 보여요.</p>
        </>
      ) : null}
    </main>
  );
}
