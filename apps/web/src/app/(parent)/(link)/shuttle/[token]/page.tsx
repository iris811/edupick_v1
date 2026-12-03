"use client";

import { use, useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BellRing, Bus, ChevronLeft, Flag, Lock } from "lucide-react";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmSheet, Notice } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { EmptyState, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { KakaoMap, type MapStop } from "@/components/map/KakaoMap";
import { cn } from "@/lib/utils";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";

type EventType = "BOARD" | "ALIGHT" | "SKIP" | "ARRIVING" | "FINISH";
interface BusEvent {
  id: string;
  type: EventType;
  studentId: string | null;
  stopId: string | null;
  at: string;
  /** 학부모에게 간 카톡 수 */
  notified: number;
}
interface GuideRoute {
  id: string;
  name: string;
  direction: "PICKUP" | "DROPOFF";
  departTime: string;
  run: { id: string; startedAt: string; finishedAt: string | null; events: BusEvent[] } | null;
  stops: Array<{
    id: string;
    name: string;
    time: string | null;
    lat: number | null;
    lng: number | null;
    riders: Array<{ studentId: string; name: string; skipReason: string | null }>;
  }>;
}
interface GuideToday {
  date: string;
  vehicle: { name: string };
  academy: { name: string; lat: number | null; lng: number | null };
  routes: GuideRoute[];
}

const clock = (value: string) => new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" }).format(new Date(value));
const sessionKey = (token: string) => `edupick.shuttle.${token}`;

/** 원생 한 명의 마지막 승하차 기록 */
function lastOf(events: BusEvent[], studentId: string) {
  return [...events].reverse().find((event) => event.studentId === studentId && event.type !== "ARRIVING") ?? null;
}

/** 정류장 처리 끝: 등원은 모두 탔거나 안 탔음, 하원은 모두 내림(휴강·휴원 제외). 원생이 없으면 ‘곧 도착’을 눌렀을 때 */
function stopDone(stop: GuideRoute["stops"][number], events: BusEvent[], pickup: boolean) {
  const riders = stop.riders.filter((rider) => !rider.skipReason);
  if (riders.length === 0) return events.some((event) => event.type === "ARRIVING" && event.stopId === stop.id);
  return riders.every((rider) => {
    const state = lastOf(events, rider.studentId)?.type;
    return pickup ? state === "BOARD" || state === "SKIP" : state === "ALIGHT";
  });
}

/**
 * 인솔 교사 운행 화면(링크 + PIN, 강사 계정 없음). 한 손으로 누르기 쉽게 큰 버튼.
 * 정류장마다 탔어요·안 탔어요(등원) / 탔어요·내렸어요(하원), 곧 도착 알리기, 운행 끝(안 내린 아이 확인).
 * 누를 때마다 그 아이 학부모에게 카톡이 간다. 화면 아래에 노선 지도(정류장 순서, 다음 정류장, 내 위치)를 둔다.
 */
export default function GuidePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const queryClient = useQueryClient();
  const [session, setSession] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [routeId, setRouteId] = useState<string | null>(null);
  const [confirmFinish, setConfirmFinish] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(sessionKey(token)) ?? "null") as { session: string; exp: number } | null;
      if (saved && saved.exp > Date.now()) setSession(saved.session);
    } catch {
      // 저장소를 못 쓰면 PIN을 다시 넣는다
    }
  }, [token]);

  const call = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const res = await fetch(`${BASE_URL}/public/shuttle/${encodeURIComponent(token)}${path}`, {
        ...init,
        headers: { "Content-Type": "application/json", ...(session ? { "x-shuttle-session": session } : {}) },
      });
      const body = await res.json().catch(() => null);
      if (res.status === 401 && path !== "/session") {
        setSession(null);
        try {
          window.localStorage.removeItem(sessionKey(token));
        } catch {
          // 무시
        }
      }
      if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "요청에 실패했어요.");
      return body as T;
    },
    [session, token],
  );

  const login = useMutation({
    mutationFn: () => call<{ session: string }>("/session", { method: "POST", body: JSON.stringify({ pin }) }),
    onSuccess: (data) => {
      setSession(data.session);
      try {
        window.localStorage.setItem(sessionKey(token), JSON.stringify({ session: data.session, exp: Date.now() + 15 * 3600_000 }));
      } catch {
        // 무시
      }
    },
  });

  const queryKey = ["guide-today", token, session];
  const today = useQuery({ queryKey, queryFn: () => call<GuideToday>("/today"), enabled: Boolean(session), refetchInterval: 20_000 });
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const onError = (e: unknown) => setError(e instanceof Error ? e.message : "요청에 실패했어요.");

  const start = useMutation({ mutationFn: (id: string) => call(`/routes/${id}/start`, { method: "POST" }), onSuccess: refresh, onError });
  const record = useMutation({
    mutationFn: ({ runId, body }: { runId: string; body: { type: EventType; studentId?: string; stopId?: string } }) =>
      call(`/runs/${runId}/events`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: refresh,
    onError,
  });
  const undo = useMutation({ mutationFn: ({ runId, eventId }: { runId: string; eventId: string }) => call(`/runs/${runId}/events/${eventId}`, { method: "DELETE" }), onSuccess: refresh, onError });
  const finish = useMutation({
    mutationFn: ({ runId, alightAll, force }: { runId: string; alightAll?: boolean; force?: boolean }) =>
      call<{ finished: boolean; onBoard: string[] }>(`/runs/${runId}/finish`, { method: "POST", body: JSON.stringify({ alightAll, force }) }),
    onSuccess: (data) => {
      if (data.finished) setConfirmFinish(null);
      else setConfirmFinish(data.onBoard);
      refresh();
    },
    onError,
  });
  const busy = record.isPending || undo.isPending || start.isPending || finish.isPending;

  // PIN
  if (!session) {
    return (
      <main id="main-content" className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-5">
        <Lock size={28} className="mx-auto text-primary" />
        <h1 className="mt-3 text-center text-xl font-bold text-text-primary">차량 운행</h1>
        <p className="mt-1 text-center text-sm text-text-secondary">학원에서 받은 4자리 PIN을 넣어 주세요.</p>
        <Field label="PIN" className="mt-6">
          <Input inputMode="numeric" autoComplete="one-time-code" maxLength={4} className="text-center text-2xl tracking-[0.5em]" value={pin} onChange={(e) => setPin(e.target.value.replace(/[^\d]/g, ""))} />
        </Field>
        {login.error instanceof Error ? (
          <Notice tone="danger" className="mt-3">
            {login.error.message}
          </Notice>
        ) : null}
        <Button size="lg" className="mt-4 w-full" disabled={pin.length !== 4 || login.isPending} onClick={() => login.mutate()}>
          {login.isPending ? "확인하는 중…" : "시작하기"}
        </Button>
      </main>
    );
  }

  const data = today.data;
  const route = data?.routes.find((item) => item.id === routeId) ?? null;

  // 오늘 노선 고르기
  if (!route) {
    return (
      <main id="main-content" className="mx-auto min-h-screen max-w-lg px-4 pb-12 pt-6">
        {today.isLoading ? <Skeleton className="h-48" /> : null}
        {data ? (
          <>
            <p className="text-sm font-semibold text-text-secondary">{data.academy.name}</p>
            <h1 className="mt-1 text-2xl font-bold text-text-primary">{data.vehicle.name} · 오늘 운행</h1>
            {data.routes.length === 0 ? (
              <EmptyState className="mt-6" icon={<Bus size={22} />} title="오늘 운행할 노선이 없어요" description="요일이 맞는 노선이 없어요. 학원에 확인해 주세요." />
            ) : (
              <ul className="mt-5 space-y-2">
                {data.routes.map((item) => {
                  const riders = item.stops.reduce((sum, stop) => sum + stop.riders.filter((rider) => !rider.skipReason).length, 0);
                  return (
                    <li key={item.id}>
                      <button type="button" onClick={() => setRouteId(item.id)} className="flex min-h-20 w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-left shadow-card hover:bg-surface-muted">
                        <span className="text-lg font-bold tabular-nums text-text-primary">{item.departTime}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-semibold text-text-primary">
                            {item.direction === "PICKUP" ? "등원" : "하원"} · {item.name}
                          </span>
                          <span className="block text-sm text-text-secondary">
                            정류장 {item.stops.length}곳 · {riders}명
                          </span>
                        </span>
                        {item.run?.finishedAt ? <StatusBadge tone="neutral">운행 끝</StatusBadge> : item.run ? <StatusBadge tone="info">운행 중</StatusBadge> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : null}
      </main>
    );
  }

  const run = route.run;
  const events = run?.events ?? [];
  const pickup = route.direction === "PICKUP";
  const onBoardCount = route.stops.flatMap((stop) => stop.riders).filter((rider) => lastOf(events, rider.studentId)?.type === "BOARD").length;
  const doneIds = new Set(run ? route.stops.filter((stop) => stopDone(stop, events, pickup)).map((stop) => stop.id) : []);
  const nextStopId = run && !run.finishedAt ? (route.stops.find((stop) => !doneIds.has(stop.id))?.id ?? null) : null;
  const mapStops: MapStop[] = route.stops.flatMap((stop, index) =>
    stop.lat !== null && stop.lng !== null
      ? [{ id: stop.id, label: String(index + 1), name: stop.name, lat: stop.lat, lng: stop.lng, tone: stop.id === nextStopId ? "next" : doneIds.has(stop.id) ? "done" : "todo" }]
      : [],
  );
  const academyPoint = data?.academy.lat != null && data.academy.lng != null ? { lat: data.academy.lat, lng: data.academy.lng } : null;

  return (
    <main id="main-content" className="mx-auto min-h-screen max-w-lg px-4 pb-36 pt-4">
      <button type="button" onClick={() => setRouteId(null)} className="flex min-h-11 items-center gap-1 text-sm font-medium text-text-secondary">
        <ChevronLeft size={18} /> 오늘 노선
      </button>
      <h1 className="text-xl font-bold text-text-primary">
        {pickup ? "등원" : "하원"} · {route.name} <span className="text-base font-medium text-text-secondary">{route.departTime}</span>
      </h1>
      <p className="mt-1 text-sm text-text-secondary">
        {run ? (run.finishedAt ? `운행 끝 · ${clock(run.finishedAt)}` : `운행 중 · 차 안 ${onBoardCount}명`) : "운행을 시작하고 누르면 학부모에게 카톡이 가요."}
      </p>
      {error ? (
        <Notice tone="danger" className="mt-3" onClose={() => setError(null)}>
          {error}
        </Notice>
      ) : null}

      <ol className="mt-4 space-y-3">
        {route.stops.map((stop, index) => {
          const arriving = events.find((event) => event.type === "ARRIVING" && event.stopId === stop.id);
          return (
            <li key={stop.id} id={`stop-${stop.id}`} className={cn("scroll-mt-4 rounded-2xl bg-surface p-4 shadow-card", stop.id === nextStopId && "ring-2 ring-primary")}>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">{index + 1}</span>
                <p className="min-w-0 flex-1 text-[15px] font-semibold text-text-primary">
                  {stop.name}
                  {stop.time ? <span className="ml-1.5 text-sm font-normal text-text-tertiary">{stop.time}</span> : null}
                </p>
                {run && !run.finishedAt ? (
                  arriving ? (
                    <span className="text-xs text-text-tertiary">곧 도착 알림 {clock(arriving.at)}</span>
                  ) : (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => record.mutate({ runId: run.id, body: { type: "ARRIVING", stopId: stop.id } })}>
                      <BellRing size={14} /> 곧 도착
                    </Button>
                  )
                ) : null}
              </div>
              <ul className="mt-3 space-y-2">
                {stop.riders.map((rider) => {
                  const last = lastOf(events, rider.studentId);
                  const state = last?.type ?? null;
                  const actions: Array<{ type: EventType; label: string; on: string }> = pickup
                    ? [
                        { type: "BOARD", label: "탔어요", on: "bg-success text-white" },
                        { type: "SKIP", label: "안 탔어요", on: "bg-warning text-white" },
                      ]
                    : [
                        { type: "BOARD", label: "탔어요", on: "bg-primary text-white" },
                        { type: "ALIGHT", label: "내렸어요", on: "bg-success text-white" },
                      ];
                  return (
                    <li key={rider.studentId} className="flex items-center gap-2">
                      <span className={cn("min-w-0 flex-1 text-base font-semibold", rider.skipReason ? "text-text-tertiary line-through" : "text-text-primary")}>{rider.name}</span>
                      {rider.skipReason ? (
                        <StatusBadge tone="neutral">{rider.skipReason}</StatusBadge>
                      ) : !run || run.finishedAt ? (
                        state ? <StatusBadge tone={state === "SKIP" ? "warning" : "success"}>{state === "BOARD" ? "탐" : state === "ALIGHT" ? "내림" : "안 탐"}</StatusBadge> : null
                      ) : (
                        <span className="flex shrink-0 gap-1.5">
                          {actions.map((action) => {
                            const selected = state === action.type;
                            return (
                              <button
                                key={action.type}
                                type="button"
                                aria-label={`${rider.name} ${action.label}`}
                                aria-pressed={selected}
                                disabled={busy}
                                onClick={() =>
                                  selected && last
                                    ? undo.mutate({ runId: run.id, eventId: last.id })
                                    : record.mutate({ runId: run.id, body: { type: action.type, studentId: rider.studentId } })
                                }
                                className={cn("h-12 min-w-[4.5rem] rounded-xl px-3 text-sm font-bold", selected ? action.on : "bg-background text-text-secondary")}
                              >
                                {action.label}
                              </button>
                            );
                          })}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ol>
      {run && !run.finishedAt ? (
        <p className="mt-3 px-1 text-xs text-text-tertiary">잘못 눌렀으면 같은 버튼을 한 번 더 누르면 되돌려져요. 이미 간 카톡은 되돌릴 수 없고, 다시 눌러도 두 번 가지 않아요.</p>
      ) : null}

      {mapStops.length > 0 ? (
        <section className="mt-5" aria-label="노선 지도">
          <h2 className="mb-2 px-1 text-sm font-semibold text-text-secondary">
            노선 지도{nextStopId ? ` · 다음 ${route.stops.findIndex((stop) => stop.id === nextStopId) + 1}번 ${route.stops.find((stop) => stop.id === nextStopId)?.name ?? ""}` : ""}
          </h2>
          <KakaoMap
            className="h-72"
            academy={academyPoint}
            stops={mapStops}
            path={route.direction}
            locateButton
            onStopClick={(id) => document.getElementById(`stop-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
          />
          <p className="mt-1.5 px-1 text-xs leading-5 text-text-tertiary">
            번호를 누르면 그 정류장으로 가요. 초록은 끝난 정류장, 파랑은 다음 정류장이에요. ‘내 위치’는 이 휴대폰 화면에만 보이고 학원·학부모에게 보내지 않아요.
          </p>
        </section>
      ) : null}

      <StickyActionBar aboveTabBar={false}>
        {!run ? (
          <Button size="lg" className="w-full" disabled={busy} onClick={() => start.mutate(route.id)}>
            <Bus size={18} /> 운행 시작
          </Button>
        ) : !run.finishedAt ? (
          <Button size="lg" variant={pickup ? "primary" : "secondary"} className="w-full" disabled={busy} onClick={() => finish.mutate({ runId: run.id, alightAll: pickup })}>
            <Flag size={18} /> {pickup ? `학원 도착 · 모두 내림(${onBoardCount}명)` : "운행 끝"}
          </Button>
        ) : (
          <Button size="lg" variant="secondary" className="w-full" onClick={() => setRouteId(null)}>
            오늘 노선으로
          </Button>
        )}
      </StickyActionBar>

      <ConfirmSheet
        open={confirmFinish !== null}
        tone="danger"
        title="내리지 않은 아이가 있어요"
        description={
          <>
            <span className="flex items-center gap-1.5 font-semibold text-danger">
              <AlertTriangle size={16} /> {confirmFinish?.join(", ")}
            </span>
            <span className="mt-2 block">차 안을 다시 확인해 주세요. 내렸다면 ‘내렸어요’를 눌러 주세요. 그래도 운행을 끝낼까요?</span>
            <span className="mt-2 block text-xs text-text-tertiary">이 경고는 보조 수단이에요. 하차 확인 의무(운전자·보호자)를 대신하지 않아요.</span>
          </>
        }
        confirmLabel="확인했어요, 운행 끝"
        busy={finish.isPending}
        onClose={() => setConfirmFinish(null)}
        onConfirm={() => run && finish.mutate({ runId: run.id, force: true })}
      />
    </main>
  );
}
