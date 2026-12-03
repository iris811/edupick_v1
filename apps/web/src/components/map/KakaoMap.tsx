"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LocateFixed, MapPinOff } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * 카카오 지도(JavaScript SDK). 키는 NEXT_PUBLIC_KAKAO_JS_KEY(지도 전용, 카카오 로그인은 REST API 키를 쓴다).
 * 카카오 개발자 콘솔에서 ① 플랫폼 → Web에 사이트 도메인 등록, ② ‘카카오맵’ 사용 설정이 되어 있어야 뜬다.
 * 키가 없거나 불러오지 못하면 지도 자리에 안내만 보여 주고, 다른 기능은 그대로 쓸 수 있다.
 *
 * 위치(내 위치)는 이 휴대폰 화면에만 표시하고 서버로 보내지 않는다.
 */

const KAKAO_JS_KEY = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;

// SDK 타입은 쓰는 만큼만(공식 타입 패키지 없이)
/* eslint-disable @typescript-eslint/no-explicit-any */
type Kakao = any;
declare global {
  interface Window {
    kakao?: Kakao;
  }
}

let loader: Promise<Kakao> | null = null;

export function kakaoMapsEnabled() {
  return Boolean(KAKAO_JS_KEY);
}

/** SDK를 한 번만 불러온다(services: 장소·주소 검색) */
export function loadKakaoMaps(): Promise<Kakao> {
  if (typeof window === "undefined") return Promise.reject(new Error("server"));
  if (!KAKAO_JS_KEY) return Promise.reject(new Error("no-key"));
  if (window.kakao?.maps?.LatLng) return Promise.resolve(window.kakao);
  loader ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_JS_KEY}&autoload=false&libraries=services`;
    script.async = true;
    script.onload = () => {
      if (!window.kakao?.maps) {
        loader = null;
        reject(new Error("load-failed"));
        return;
      }
      window.kakao.maps.load(() => resolve(window.kakao));
    };
    script.onerror = () => {
      loader = null;
      script.remove();
      reject(new Error("load-failed"));
    };
    document.head.appendChild(script);
  });
  return loader;
}

export interface LatLng {
  lat: number;
  lng: number;
}

export type StopTone = "todo" | "next" | "done" | "muted";

export interface MapStop extends LatLng {
  id: string;
  /** 동그라미 안 글자(순서 번호) */
  label: string;
  name: string;
  tone?: StopTone;
}

const TONE_STYLE: Record<StopTone, { bg: string; fg: string; ring: string }> = {
  todo: { bg: "#ffffff", fg: "var(--color-primary)", ring: "var(--color-primary)" },
  next: { bg: "var(--color-primary)", fg: "#ffffff", ring: "#ffffff" },
  done: { bg: "var(--color-success)", fg: "#ffffff", ring: "#ffffff" },
  muted: { bg: "#e5e7eb", fg: "#6b7280", ring: "#ffffff" },
};

function stopMarker(stop: MapStop, onClick?: (id: string) => void) {
  const tone = TONE_STYLE[stop.tone ?? "todo"];
  const el = document.createElement("button");
  el.type = "button";
  el.setAttribute("aria-label", `${stop.label}번 ${stop.name}`);
  el.title = stop.name;
  el.textContent = stop.label;
  el.style.cssText = [
    "width:28px;height:28px;border-radius:9999px;font:700 13px/1 Pretendard,system-ui,sans-serif",
    `background:${tone.bg};color:${tone.fg};border:2px solid ${tone.ring}`,
    "box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;cursor:pointer",
    stop.tone === "next" ? "transform:scale(1.2)" : "",
  ].join(";");
  if (onClick) el.addEventListener("click", () => onClick(stop.id));
  return el;
}

function academyMarker() {
  const el = document.createElement("div");
  el.textContent = "학원";
  el.style.cssText =
    "padding:4px 8px;border-radius:9999px;background:#111827;color:#fff;font:700 12px/1 Pretendard,system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.35);white-space:nowrap";
  return el;
}

function meMarker() {
  const el = document.createElement("div");
  el.setAttribute("aria-label", "내 위치");
  el.style.cssText = "width:16px;height:16px;border-radius:9999px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.25)";
  return el;
}

function pickMarker() {
  const el = document.createElement("div");
  el.style.cssText =
    "width:22px;height:22px;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:var(--color-danger,#ef4444);border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)";
  return el;
}

/** 서울시청(학원 좌표가 없을 때) */
const FALLBACK_CENTER: LatLng = { lat: 37.5666, lng: 126.9784 };

export interface KakaoMapProps {
  /** 학원 위치(지도 가운데, 노선 시작·끝) */
  academy?: LatLng | null;
  stops?: MapStop[];
  /** 정류장을 순서대로 잇는 선. PICKUP은 마지막에 학원으로, DROPOFF는 학원에서 시작 */
  path?: "PICKUP" | "DROPOFF" | null;
  onStopClick?: (id: string) => void;
  /** 위치 고르기: 지도를 누르면 그 자리 */
  picked?: LatLng | null;
  onPick?: (point: LatLng) => void;
  /** 가운데로 옮길 곳(검색 결과를 눌렀을 때 등) */
  focus?: LatLng | null;
  /** ‘내 위치’ 버튼(이 휴대폰에만 표시) */
  locateButton?: boolean;
  className?: string;
  /** 지도를 쓸 수 없을 때 보여 줄 말 */
  fallbackText?: string;
}

export function KakaoMap({
  academy,
  stops = [],
  path = null,
  onStopClick,
  picked,
  onPick,
  focus,
  locateButton = false,
  className,
  fallbackText = "지도를 불러오지 못했어요. 다른 기능은 그대로 쓸 수 있어요.",
}: KakaoMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Kakao>(null);
  const layers = useRef<{ overlays: Kakao[]; line: Kakao | null; pick: Kakao | null; me: Kakao | null }>({ overlays: [], line: null, pick: null, me: null });
  const watchId = useRef<number | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">(kakaoMapsEnabled() ? "loading" : "failed");
  const [locating, setLocating] = useState<"off" | "on" | "denied">("off");
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const onStopClickRef = useRef(onStopClick);
  onStopClickRef.current = onStopClick;

  // 정류장 구성이 바뀔 때만 화면 범위를 다시 맞춘다(운행 중 새로 고침마다 지도가 튀지 않게)
  const fitKey = useMemo(() => stops.map((stop) => `${stop.id}:${stop.lat.toFixed(5)},${stop.lng.toFixed(5)}`).join("|") + `|${academy?.lat ?? ""}`, [stops, academy]);

  // 지도 만들기
  useEffect(() => {
    if (!kakaoMapsEnabled()) return;
    let cancelled = false;
    loadKakaoMaps()
      .then((kakao) => {
        if (cancelled || !box.current) return;
        const center = academy ?? stops[0] ?? FALLBACK_CENTER;
        map.current = new kakao.maps.Map(box.current, { center: new kakao.maps.LatLng(center.lat, center.lng), level: 6 });
        kakao.maps.event.addListener(map.current, "click", (event: Kakao) => {
          const latLng = event.latLng;
          onPickRef.current?.({ lat: latLng.getLat(), lng: latLng.getLng() });
        });
        setState("ready");
      })
      .catch(() => !cancelled && setState("failed"));
    return () => {
      cancelled = true;
      if (watchId.current !== null) navigator.geolocation?.clearWatch(watchId.current);
    };
    // 처음 한 번만 만든다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 정류장·학원·선
  useEffect(() => {
    const kakao = window.kakao;
    if (state !== "ready" || !kakao || !map.current) return;
    const current = layers.current;
    current.overlays.forEach((overlay) => overlay.setMap(null));
    current.line?.setMap(null);
    current.overlays = [];
    current.line = null;

    const position = (point: LatLng) => new kakao.maps.LatLng(point.lat, point.lng);
    if (academy) {
      current.overlays.push(new kakao.maps.CustomOverlay({ map: map.current, position: position(academy), content: academyMarker(), yAnchor: 1.4, zIndex: 2 }));
    }
    for (const stop of stops) {
      current.overlays.push(
        new kakao.maps.CustomOverlay({
          map: map.current,
          position: position(stop),
          content: stopMarker(stop, onStopClickRef.current ? (id) => onStopClickRef.current?.(id) : undefined),
          zIndex: stop.tone === "next" ? 4 : 3,
          clickable: true,
        }),
      );
    }
    if (path && stops.length) {
      const points = stops.map(position);
      if (academy) {
        if (path === "DROPOFF") points.unshift(position(academy));
        else points.push(position(academy));
      }
      if (points.length > 1) {
        current.line = new kakao.maps.Polyline({ map: map.current, path: points, strokeWeight: 4, strokeColor: "#3b82f6", strokeOpacity: 0.75, strokeStyle: "solid" });
      }
    }
  }, [state, stops, academy, path]);

  // 범위 맞추기
  useEffect(() => {
    const kakao = window.kakao;
    if (state !== "ready" || !kakao || !map.current) return;
    const points: LatLng[] = [...stops, ...(academy ? [academy] : [])];
    if (points.length === 0) return;
    if (points.length === 1) {
      map.current.setCenter(new kakao.maps.LatLng(points[0].lat, points[0].lng));
      map.current.setLevel(4);
      return;
    }
    const bounds = new kakao.maps.LatLngBounds();
    points.forEach((point) => bounds.extend(new kakao.maps.LatLng(point.lat, point.lng)));
    map.current.setBounds(bounds, 40, 40, 40, 40);
    // fitKey가 바뀔 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, fitKey]);

  // 고른 위치 표시
  useEffect(() => {
    const kakao = window.kakao;
    if (state !== "ready" || !kakao || !map.current) return;
    layers.current.pick?.setMap(null);
    layers.current.pick = picked
      ? new kakao.maps.CustomOverlay({ map: map.current, position: new kakao.maps.LatLng(picked.lat, picked.lng), content: pickMarker(), yAnchor: 1.2, zIndex: 5 })
      : null;
  }, [state, picked]);

  // 가운데로
  useEffect(() => {
    const kakao = window.kakao;
    if (state !== "ready" || !kakao || !map.current || !focus) return;
    map.current.setLevel(3);
    map.current.panTo(new kakao.maps.LatLng(focus.lat, focus.lng));
  }, [state, focus]);

  // 지도 상자 크기가 바뀌면(시트 열림 등) 다시 그린다
  useEffect(() => {
    if (state !== "ready" || !box.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => map.current?.relayout());
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [state]);

  const toggleLocate = () => {
    const kakao = window.kakao;
    if (!kakao || !map.current || !navigator.geolocation) return;
    if (watchId.current !== null) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
      layers.current.me?.setMap(null);
      layers.current.me = null;
      setLocating("off");
      return;
    }
    let first = true;
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const here = new kakao.maps.LatLng(pos.coords.latitude, pos.coords.longitude);
        if (!layers.current.me) layers.current.me = new kakao.maps.CustomOverlay({ map: map.current, position: here, content: meMarker(), zIndex: 6 });
        else layers.current.me.setPosition(here);
        if (first) {
          map.current.panTo(here);
          first = false;
        }
        setLocating("on");
      },
      () => {
        if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
        watchId.current = null;
        setLocating("denied");
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
  };

  return (
    <div className={cn("relative overflow-hidden rounded-2xl bg-surface-muted", className ?? "h-64")}>
      <div ref={box} className="absolute inset-0" />
      {state !== "ready" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-6 text-center text-sm text-text-tertiary">
          {state === "loading" ? (
            "지도를 불러오는 중…"
          ) : (
            <>
              <MapPinOff size={20} aria-hidden="true" />
              <span>{kakaoMapsEnabled() ? fallbackText : "지도 키가 설정되지 않아 지도를 보여 줄 수 없어요."}</span>
            </>
          )}
        </div>
      ) : null}
      {state === "ready" && locateButton ? (
        <button
          type="button"
          onClick={toggleLocate}
          aria-pressed={locating === "on"}
          className={cn(
            "absolute bottom-3 right-3 z-10 flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold shadow-card",
            locating === "on" ? "bg-primary text-white" : "bg-surface text-text-primary",
          )}
        >
          <LocateFixed size={16} /> {locating === "on" ? "내 위치 끄기" : locating === "denied" ? "위치 권한 필요" : "내 위치"}
        </button>
      ) : null}
    </div>
  );
}

export interface PlaceResult extends LatLng {
  name: string;
  address: string;
}

/** 장소·주소 검색(카카오 로컬, 학원 근처 우선). 지도를 못 쓰면 빈 목록 */
export async function searchPlaces(keyword: string, near?: LatLng | null): Promise<PlaceResult[]> {
  const kakao = await loadKakaoMaps().catch(() => null);
  if (!kakao || !keyword.trim()) return [];
  const places = new kakao.maps.services.Places();
  const geocoder = new kakao.maps.services.Geocoder();
  const byKeyword = new Promise<PlaceResult[]>((resolve) => {
    places.keywordSearch(
      keyword.trim(),
      (data: Array<{ place_name: string; road_address_name: string; address_name: string; x: string; y: string }>, status: string) => {
        if (status !== kakao.maps.services.Status.OK) return resolve([]);
        resolve(data.slice(0, 10).map((item) => ({ name: item.place_name, address: item.road_address_name || item.address_name, lat: Number(item.y), lng: Number(item.x) })));
      },
      near ? { location: new kakao.maps.LatLng(near.lat, near.lng), sort: kakao.maps.services.SortBy.DISTANCE } : undefined,
    );
  });
  const byAddress = new Promise<PlaceResult[]>((resolve) => {
    geocoder.addressSearch(keyword.trim(), (data: Array<{ address_name: string; road_address?: { address_name: string } | null; x: string; y: string }>, status: string) => {
      if (status !== kakao.maps.services.Status.OK) return resolve([]);
      resolve(data.slice(0, 3).map((item) => ({ name: item.road_address?.address_name || item.address_name, address: item.address_name, lat: Number(item.y), lng: Number(item.x) })));
    });
  });
  const [addresses, keywords] = await Promise.all([byAddress, byKeyword]);
  return [...addresses, ...keywords];
}

/** 좌표 → 주소(도로명 우선). 못 찾으면 null */
export async function addressOf(point: LatLng): Promise<string | null> {
  const kakao = await loadKakaoMaps().catch(() => null);
  if (!kakao) return null;
  const geocoder = new kakao.maps.services.Geocoder();
  return new Promise((resolve) => {
    geocoder.coord2Address(point.lng, point.lat, (data: Array<{ road_address?: { address_name: string } | null; address?: { address_name: string } | null }>, status: string) => {
      if (status !== kakao.maps.services.Status.OK || !data[0]) return resolve(null);
      resolve(data[0].road_address?.address_name ?? data[0].address?.address_name ?? null);
    });
  });
}
