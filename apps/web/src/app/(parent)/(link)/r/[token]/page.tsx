"use client";

import { use, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, Bus, Copy, ExternalLink, Phone, SearchX, Share } from "lucide-react";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Feedback";
import { EmptyState, Skeleton } from "@/components/ui/Layout";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";
const DAY_LABEL: Record<string, string> = { MON: "월", TUE: "화", WED: "수", THU: "목", FRI: "금", SAT: "토", SUN: "일" };

interface Ride {
  academy: { name: string; phone: string | null };
  studentName: string;
  pushPublicKey: string | null;
  subscribedDevices: number;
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

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((char) => char.charCodeAt(0)));
}

type PushState = "checking" | "unsupported" | "ios-install" | "in-app" | "off" | "on" | "denied";

/** 카카오톡·네이버·인스타그램 등 앱 안 브라우저. 여기서는 웹 푸시를 켤 수 없어 크롬·사파리로 다시 열어야 한다 */
function inAppBrowser(ua: string): "kakao" | "other" | null {
  if (/KAKAOTALK/i.test(ua)) return "kakao";
  if (/NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.test(ua)) return "other";
  return null;
}

/**
 * 학부모 차량 알림(로그인 없음): 오늘 승하차 현황과 이 휴대폰으로 알림 받기(웹 푸시, 무료).
 * iPhone은 ‘홈 화면에 추가’한 뒤 그 아이콘으로 열어야 알림을 받을 수 있다.
 */
export default function RidePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const queryClient = useQueryClient();
  const queryKey = ["public-ride", token];
  const ride = useQuery({
    queryKey,
    queryFn: () => request<Ride>(`/public/ride/${encodeURIComponent(token)}`),
    retry: false,
    // 운행 중이면 30초마다 새로
    refetchInterval: (query) => (query.state.data?.routes.some((route) => route.today && !route.today.finishedAt) ? 30_000 : false),
  });
  const [push, setPush] = useState<PushState>("checking");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(null);
  const [inApp, setInApp] = useState<"kakao" | "other" | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const app = inAppBrowser(navigator.userAgent);
    if (app) {
      setInApp(app);
      return setPush("in-app");
    }
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!supported) return setPush(ios && !standalone ? "ios-install" : "unsupported");
    if (Notification.permission === "denied") return setPush("denied");
    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => setPush(subscription ? "on" : "off"))
      .catch(() => setPush("unsupported"));
  }, []);

  const data = ride.data;

  const turnOn = async () => {
    if (!data?.pushPublicKey) return;
    setBusy(true);
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPush(permission === "denied" ? "denied" : "off");
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(data.pushPublicKey) }));
      const { endpoint, keys } = subscription.toJSON();
      await request(`/public/ride/${encodeURIComponent(token)}/subscribe`, { method: "POST", body: JSON.stringify({ endpoint, keys }) });
      setPush("on");
      setMessage({ tone: "success", text: "이 휴대폰으로 차량 알림을 받아요." });
      void queryClient.invalidateQueries({ queryKey });
    } catch (error) {
      setMessage({ tone: "danger", text: error instanceof Error ? error.message : "알림을 켜지 못했어요." });
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/sw.js");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await request(`/public/ride/${encodeURIComponent(token)}/unsubscribe`, { method: "POST", body: JSON.stringify({ endpoint: subscription.endpoint }) });
        await subscription.unsubscribe();
      }
      setPush("off");
      setMessage({ tone: "info", text: "이 휴대폰의 차량 알림을 껐어요." });
    } catch (error) {
      setMessage({ tone: "danger", text: error instanceof Error ? error.message : "알림을 끄지 못했어요. 잠시 뒤 다시 눌러 주세요." });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    try {
      const result = await request<{ sent: number }>(`/public/ride/${encodeURIComponent(token)}/test`, { method: "POST" });
      setMessage(result.sent ? { tone: "success", text: "시험 알림을 보냈어요. 휴대폰 알림을 확인해 주세요." } : { tone: "danger", text: "알림을 보내지 못했어요. 알림을 다시 켜 주세요." });
    } catch (error) {
      setMessage({ tone: "danger", text: error instanceof Error ? error.message : "보내지 못했어요." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main id="main-content" className="mx-auto min-h-screen max-w-lg px-4 pb-12 pt-8">
      {ride.isLoading ? <Skeleton className="h-64" /> : null}
      {ride.error ? <EmptyState icon={<SearchX size={22} />} title="차량 알림 링크를 찾을 수 없어요" description="학원에 새 링크를 받아 주세요." /> : null}
      {data ? (
        <>
          <p className="text-sm font-semibold text-text-secondary">{data.academy.name}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">{data.studentName} 학생 차량</h1>

          {/* 알림 받기 */}
          <Card className="mt-5">
            {!data.pushPublicKey ? (
              <p className="text-sm text-text-secondary">지금은 알림을 보낼 수 없어요. 이 화면에서 승하차를 확인할 수 있어요.</p>
            ) : push === "on" ? (
              <>
                <p className="flex items-center gap-2 text-base font-semibold text-success">
                  <Bell size={18} /> 이 휴대폰으로 알림을 받는 중
                </p>
                <p className="mt-1 text-sm leading-6 text-text-secondary">탔을 때, 내렸을 때, 곧 도착할 때 알려 드려요.</p>
                <div className="mt-3 flex gap-2">
                  <Button variant="secondary" className="flex-1" disabled={busy} onClick={test}>
                    알림 시험
                  </Button>
                  <Button variant="ghost" className="flex-1" disabled={busy} onClick={turnOff}>
                    <BellOff size={16} /> 알림 끄기
                  </Button>
                </div>
              </>
            ) : push === "in-app" ? (
              <>
                <p className="text-base font-semibold text-text-primary">알림을 켜려면 크롬이나 사파리로 열어 주세요</p>
                <p className="mt-1 text-sm leading-6 text-text-secondary">
                  {inApp === "kakao" ? "카카오톡" : "이 앱"} 안에서 열린 화면에서는 알림을 켤 수 없어요. 아래 버튼으로 다시 연 다음 ‘알림 받기’를 눌러 주세요.
                </p>
                {inApp === "kakao" ? (
                  <a
                    href={`kakaotalk://web/openExternal?url=${encodeURIComponent(typeof window === "undefined" ? "" : window.location.href)}`}
                    className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-base font-semibold text-white"
                  >
                    <ExternalLink size={18} /> 크롬·사파리로 열기
                  </a>
                ) : (
                  <Button
                    size="lg"
                    className="mt-3 w-full"
                    onClick={() => {
                      void navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true));
                    }}
                  >
                    <Copy size={18} /> {copied ? "복사했어요. 크롬·사파리 주소창에 붙여 넣어 주세요" : "링크 복사"}
                  </Button>
                )}
                <p className="mt-2 text-xs text-text-tertiary">iPhone은 사파리로 연 뒤 ‘홈 화면에 추가’를 먼저 하면 돼요. 이 화면에서도 승하차는 볼 수 있어요.</p>
              </>
            ) : push === "ios-install" ? (
              <>
                <p className="text-base font-semibold text-text-primary">iPhone은 홈 화면에 추가하면 알림을 받을 수 있어요</p>
                <ol className="mt-2 space-y-1.5 text-sm leading-6 text-text-secondary">
                  <li>
                    ① 사파리 아래 <Share size={14} className="inline align-[-2px]" /> 공유 버튼을 눌러요
                  </li>
                  <li>② ‘홈 화면에 추가’를 눌러요</li>
                  <li>③ 홈 화면의 ‘차량 알림’ 아이콘으로 열고 ‘알림 받기’를 눌러요</li>
                </ol>
                <p className="mt-2 text-xs text-text-tertiary">iOS 16.4 이상에서 돼요. 추가하지 않아도 이 화면에서 승하차를 볼 수 있어요.</p>
              </>
            ) : push === "denied" ? (
              <p className="text-sm leading-6 text-text-secondary">알림이 막혀 있어요. 휴대폰 설정 → 브라우저(또는 차량 알림 앱) → 알림에서 허용해 주세요.</p>
            ) : push === "unsupported" ? (
              <p className="text-sm leading-6 text-text-secondary">이 브라우저는 알림을 받을 수 없어요. 크롬이나 사파리로 열어 주세요. 이 화면에서 승하차는 볼 수 있어요.</p>
            ) : (
              <>
                <p className="text-base font-semibold text-text-primary">차량 알림 받기(무료)</p>
                <p className="mt-1 text-sm leading-6 text-text-secondary">탔을 때, 내렸을 때, 곧 도착할 때 이 휴대폰으로 바로 알려 드려요.</p>
                <Button size="lg" className="mt-3 w-full" disabled={busy || push === "checking"} onClick={turnOn}>
                  <Bell size={18} /> 알림 받기
                </Button>
              </>
            )}
            {message ? (
              <Notice tone={message.tone} className="mt-3">
                {message.text}
              </Notice>
            ) : null}
          </Card>

          {/* 노선과 오늘 기록 */}
          <ul className="mt-3 space-y-2">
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
          <p className="mt-2 text-center text-xs text-text-tertiary">위치는 보내지 않아요. 인솔 선생님이 누른 승하차 기록만 보여요.</p>
        </>
      ) : null}
    </main>
  );
}
