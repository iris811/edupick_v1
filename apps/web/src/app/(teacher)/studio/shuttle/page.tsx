"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Bell, Bus, Check, ChevronRight, Copy, ExternalLink, Hand, KeyRound, Plus, Search, Smartphone, Trash2, X } from "lucide-react";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { StatusBadge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { ConfirmSheet, Notice, SegmentedTabs, Sheet } from "@/components/ui/Feedback";
import { Field, Input, Select } from "@/components/ui/Field";
import { EmptyState, Section, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { KakaoPreview } from "@/components/teacher/KakaoPreview";
import { api } from "@/lib/api";
import { type RosterStudent, type StudioAcademy } from "@/lib/studio";
import { cn } from "@/lib/utils";

type Day = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
const DAYS: Day[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const DAY_LABEL: Record<Day, string> = { MON: "월", TUE: "화", WED: "수", THU: "목", FRI: "금", SAT: "토", SUN: "일" };

interface Overview {
  notify: { board: boolean; alight: boolean; arriving: boolean; kakaoFallback: boolean };
  pushReady: boolean;
  setup: { unsubscribed: number; notGuided: number; unsubscribedNames: string[]; kakaoThisMonth: number };
  vehicles: Array<{ id: string; name: string; note: string | null; guideUrl: string }>;
  routes: Array<{
    id: string;
    vehicleId: string;
    name: string;
    direction: "PICKUP" | "DROPOFF";
    days: Day[];
    departTime: string;
    riderCount: number;
    subscribedCount: number;
    runsToday: boolean;
    stops: Array<{ id: string; order: number; name: string; time: string | null; riders: Array<{ studentId: string; name: string }> }>;
    today: { startedAt: string; finishedAt: string | null; boarded: number; alighted: number; onBoard: number } | null;
  }>;
}

interface StopDraft {
  key: string;
  name: string;
  time: string;
  studentIds: string[];
}

interface RouteDraft {
  id?: string;
  vehicleId: string;
  name: string;
  direction: "PICKUP" | "DROPOFF";
  days: Day[];
  departTime: string;
  stops: StopDraft[];
}

/** 이름 목록: 앞 몇 명 + 외 n명 */
function namesText(names: string[], max = 3) {
  return names.length > max ? `${names.slice(0, max).join(", ")} 외 ${names.length - max}명` : names.join(", ");
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : "요청에 실패했어요.");
const newKey = () => Math.random().toString(36).slice(2);

function CopyButton({ text, label = "복사" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // 복사가 막힌 브라우저
        }
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "복사했어요" : label}
    </Button>
  );
}

/**
 * 차량 알림이 어떻게 가는지 세 단계로 보여 준다.
 * GPS·위치를 쓰지 않으므로, 인솔 선생님이 누르는 것이 알림의 기준이라는 것을 분명히 한다.
 */
function HowItWorks({ pushReady }: { pushReady: boolean }) {
  const steps = [
    {
      icon: <Smartphone size={18} />,
      title: "인솔 선생님이 운행 화면을 열어요",
      body: "아래 ‘운행 링크’와 PIN을 인솔 선생님(또는 기사님) 휴대폰으로 보내 주세요. 앱 설치 없이 링크로 열려요.",
    },
    {
      icon: <Hand size={18} />,
      title: "아이가 타고 내릴 때 직접 눌러요",
      body: "아이 이름 옆 ‘탔어요’·‘내렸어요’(등원은 ‘안 탔어요’도), 정류장에 가까워지면 ‘곧 도착’을 눌러요. 누르는 순간 그 아이 학부모에게만 알림이 가요. 위치(GPS)로 자동 판단하지 않아서, 누르지 않으면 알림도 가지 않아요.",
    },
    {
      icon: <Bell size={18} />,
      title: "학부모 휴대폰에 알림이 떠요",
      body: "학부모가 ‘차량 알림 링크’를 열고 ‘알림 받기’를 한 번 켜 두면 받아요(무료 웹 푸시). 켜지 않은 학부모도 링크를 열면 지금 상태를 볼 수 있어요.",
    },
  ];
  return (
    <Section title="이렇게 작동해요">
      <ol className="space-y-3 rounded-2xl bg-surface px-4 py-4 shadow-card">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary" aria-hidden="true">
              {step.icon}
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-text-primary">
                {index + 1}. {step.title}
              </span>
              <span className="mt-0.5 block text-sm leading-6 text-text-secondary">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
      {!pushReady ? (
        <Notice tone="warning" className="mt-2">
          <b>지금은 3단계(학부모 휴대폰 알림)가 꺼져 있어요.</b> 알림 서버 키(웹 푸시 키)가 아직 설정되지 않았기 때문이에요. 1·2단계는 지금도 쓸 수 있어요: 인솔
          선생님이 누른 승하차는 기록되고, 학부모는 차량 알림 링크를 열면 현황을 볼 수 있어요. 키를 넣으면 따로 할 일 없이 바로 알림이 가기 시작해요.
        </Notice>
      ) : null}
    </Section>
  );
}

/** 인솔 교사 링크와 PIN(만들 때·새로 만들 때만 보인다) */
function GuideAccessNotice({ access, onClose }: { access: { name: string; guideUrl: string; pin: string }; onClose: () => void }) {
  return (
    <Notice tone="success" className="mt-3" onClose={onClose}>
      <b>{access.name} 인솔 선생님께 전해 주세요</b>
      <span className="mt-1 block break-all text-sm">{access.guideUrl}</span>
      <span className="mt-1 block text-lg font-bold tracking-[0.3em]">PIN {access.pin}</span>
      <span className="mt-1 block text-xs">PIN은 지금만 보여요. 잊으면 ‘링크·PIN 새로 만들기’를 눌러 주세요.</span>
      <span className="mt-2 flex gap-2">
        <CopyButton text={`${access.guideUrl}\nPIN ${access.pin}`} label="링크·PIN 복사" />
      </span>
    </Notice>
  );
}

/** 원생 고르기(정류장별) */
function StudentPicker({
  students,
  draft,
  stopKey,
  onDone,
}: {
  students: RosterStudent[];
  draft: RouteDraft;
  stopKey: string;
  onDone: (ids: string[]) => void;
}) {
  const stop = draft.stops.find((item) => item.key === stopKey)!;
  const [picked, setPicked] = useState<Set<string>>(new Set(stop.studentIds));
  const [keyword, setKeyword] = useState("");
  const taken = new Map(draft.stops.filter((item) => item.key !== stopKey).flatMap((item) => item.studentIds.map((id) => [id, item.name || "다른 정류장"] as [string, string])));
  const list = students.filter((student) => !keyword.trim() || student.name.includes(keyword.trim()) || (student.class?.name ?? "").includes(keyword.trim()));
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-tertiary" />
        <Input className="pl-10" placeholder="이름이나 반으로 찾기" value={keyword} onChange={(e) => setKeyword(e.target.value)} aria-label="원생 찾기" />
      </div>
      <ul className="max-h-[50vh] divide-y divide-line overflow-y-auto rounded-xl border border-line">
        {list.map((student) => {
          const elsewhere = taken.get(student.id);
          return (
            <li key={student.id}>
              <label className={cn("flex min-h-12 items-center gap-3 px-3", elsewhere && "opacity-50")}>
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[var(--color-primary)]"
                  disabled={Boolean(elsewhere)}
                  checked={picked.has(student.id)}
                  onChange={(e) => {
                    const next = new Set(picked);
                    if (e.target.checked) next.add(student.id);
                    else next.delete(student.id);
                    setPicked(next);
                  }}
                />
                <span className="min-w-0 flex-1 truncate text-[15px] text-text-primary">{student.name}</span>
                <span className="shrink-0 text-xs text-text-tertiary">{elsewhere ? `${elsewhere}에서 타요` : (student.class?.name ?? "반 없음")}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <Button size="lg" className="w-full" onClick={() => onDone([...picked])}>
        {picked.size}명 고르기
      </Button>
    </div>
  );
}

function RouteEditor({
  academy,
  overview,
  students,
  initial,
  onClose,
  onSaved,
}: {
  academy: StudioAcademy;
  overview: Overview;
  students: RosterStudent[];
  initial: RouteDraft;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<RouteDraft>(initial);
  const [picking, setPicking] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const nameOf = useMemo(() => new Map(students.map((student) => [student.id, student.name])), [students]);
  const set = (patch: Partial<RouteDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const setStop = (key: string, patch: Partial<StopDraft>) => set({ stops: draft.stops.map((stop) => (stop.key === key ? { ...stop, ...patch } : stop)) });
  const moveStop = (index: number, diff: number) => {
    const stops = [...draft.stops];
    const [item] = stops.splice(index, 1);
    stops.splice(index + diff, 0, item);
    set({ stops });
  };

  const save = useMutation({
    mutationFn: () => {
      const body = {
        vehicleId: draft.vehicleId,
        name: draft.name.trim(),
        direction: draft.direction,
        days: draft.days,
        departTime: draft.departTime,
        stops: draft.stops.map((stop) => ({ name: stop.name.trim(), time: stop.time || undefined, studentIds: stop.studentIds })),
      };
      return draft.id ? api.put(`/studio/bus-routes/${draft.id}`, body) : api.post(`/studio/academies/${academy.id}/bus-routes`, body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["studio-shuttle", academy.id] });
      onSaved(`${draft.name.trim()} 노선을 저장했어요.`);
    },
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/studio/bus-routes/${draft.id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["studio-shuttle", academy.id] });
      onSaved(`${draft.name} 노선을 지웠어요.`);
    },
  });

  const ready = draft.vehicleId && draft.name.trim() && draft.days.length > 0 && draft.departTime && draft.stops.length > 0 && draft.stops.every((stop) => stop.name.trim());
  const pickingStop = draft.stops.find((stop) => stop.key === picking);

  return (
    <>
      <Sheet open={!confirmDelete} onClose={picking ? () => setPicking(null) : onClose} title={pickingStop ? `${pickingStop.name || "정류장"} 타는 원생` : draft.id ? "노선 고치기" : "노선 만들기"}>
        {picking ? (
          <StudentPicker
            students={students}
            draft={draft}
            stopKey={picking}
            onDone={(ids) => {
              setStop(picking, { studentIds: ids });
              setPicking(null);
            }}
          />
        ) : (
          <div className="space-y-4">
            <SegmentedTabs<"PICKUP" | "DROPOFF">
              ariaLabel="방향"
              value={draft.direction}
              onChange={(direction) => set({ direction })}
              items={[
                { value: "PICKUP", label: "등원(학원으로)" },
                { value: "DROPOFF", label: "하원(집으로)" },
              ]}
            />
            <div className="grid grid-cols-2 gap-3">
              <Field label="노선 이름">
                <Input value={draft.name} maxLength={30} onChange={(e) => set({ name: e.target.value })} placeholder="하원 1코스" />
              </Field>
              <Field label="차량">
                <Select value={draft.vehicleId} onChange={(e) => set({ vehicleId: e.target.value })}>
                  {overview.vehicles.map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="운행 요일">
              <div className="grid grid-cols-7 gap-1">
                {DAYS.map((day) => {
                  const on = draft.days.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set({ days: on ? draft.days.filter((d) => d !== day) : DAYS.filter((d) => d === day || draft.days.includes(d)) })}
                      className={cn("h-11 rounded-xl text-sm font-semibold", on ? "bg-primary text-white" : "bg-surface-muted text-text-secondary")}
                    >
                      {DAY_LABEL[day]}
                    </button>
                  );
                })}
              </div>
            </Field>
            <Field label="출발 시각">
              <Input type="time" value={draft.departTime} onChange={(e) => set({ departTime: e.target.value })} />
            </Field>

            <div>
              <p className="mb-1.5 text-sm font-medium text-text-secondary">정류장(도는 순서대로)</p>
              <ol className="space-y-2">
                {draft.stops.map((stop, index) => (
                  <li key={stop.key} className="rounded-xl border border-line p-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">{index + 1}</span>
                      <Input aria-label={`정류장 ${index + 1} 이름`} className="h-10 flex-1 text-sm" value={stop.name} maxLength={40} onChange={(e) => setStop(stop.key, { name: e.target.value })} placeholder="해오름아파트 정문" />
                      <Input aria-label={`정류장 ${index + 1} 시각`} type="time" className="h-10 w-28 px-2 text-sm" value={stop.time} onChange={(e) => setStop(stop.key, { time: e.target.value })} />
                    </div>
                    <div className="mt-2 flex items-center gap-1">
                      <button type="button" onClick={() => setPicking(stop.key)} className="min-h-10 min-w-0 flex-1 rounded-lg px-2 text-left text-sm text-primary hover:bg-primary-soft">
                        {stop.studentIds.length ? `${stop.studentIds.map((id) => nameOf.get(id) ?? "").join(", ")} (${stop.studentIds.length}명)` : "+ 타는 원생 고르기"}
                      </button>
                      <IconButton aria-label={`정류장 ${index + 1} 위로`} disabled={index === 0} onClick={() => moveStop(index, -1)}>
                        <ArrowUp size={16} />
                      </IconButton>
                      <IconButton aria-label={`정류장 ${index + 1} 아래로`} disabled={index === draft.stops.length - 1} onClick={() => moveStop(index, 1)}>
                        <ArrowDown size={16} />
                      </IconButton>
                      <IconButton aria-label={`정류장 ${index + 1} 빼기`} onClick={() => set({ stops: draft.stops.filter((item) => item.key !== stop.key) })}>
                        <X size={16} />
                      </IconButton>
                    </div>
                  </li>
                ))}
              </ol>
              <Button variant="ghost" className="mt-2 w-full text-primary" onClick={() => set({ stops: [...draft.stops, { key: newKey(), name: "", time: "", studentIds: [] }] })}>
                <Plus size={18} /> 정류장 추가
              </Button>
            </div>

            {save.error ? <Notice tone="danger">{errorText(save.error)}</Notice> : null}
            <Button size="lg" className="w-full" disabled={!ready || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? "저장 중…" : "노선 저장"}
            </Button>
            {draft.id ? (
              <Button variant="ghost" className="w-full text-danger" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={16} /> 노선 지우기
              </Button>
            ) : null}
          </div>
        )}
      </Sheet>
      <ConfirmSheet
        open={confirmDelete}
        tone="danger"
        title={`${draft.name} 노선을 지울까요?`}
        description="정류장과 운행 기록도 함께 지워져요."
        confirmLabel="지우기"
        busy={remove.isPending}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

function ShuttleBoard({ academy }: { academy: StudioAcademy }) {
  const queryClient = useQueryClient();
  const queryKey = ["studio-shuttle", academy.id];
  const overview = useQuery({ queryKey, queryFn: () => api.get<Overview>(`/studio/academies/${academy.id}/shuttle`), refetchInterval: 30_000 });
  const roster = useQuery({ queryKey: ["studio-roster", academy.id], queryFn: () => api.get<RosterStudent[]>(`/studio/academies/${academy.id}/students`) });
  const [editing, setEditing] = useState<RouteDraft | null>(null);
  const [vehicleSheet, setVehicleSheet] = useState(false);
  const [vehicleForm, setVehicleForm] = useState({ name: "", note: "" });
  const [access, setAccess] = useState<{ name: string; guideUrl: string; pin: string } | null>(null);
  const [resetting, setResetting] = useState<Overview["vehicles"][number] | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [guideSheet, setGuideSheet] = useState<null | { resend: boolean }>(null);

  const addVehicle = useMutation({
    mutationFn: () => api.post<{ name: string; guideUrl: string; pin: string }>(`/studio/academies/${academy.id}/vehicles`, vehicleForm),
    onSuccess: (data) => {
      setAccess(data);
      setVehicleSheet(false);
      setVehicleForm({ name: "", note: "" });
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const reset = useMutation({
    mutationFn: (vehicle: Overview["vehicles"][number]) => api.post<{ guideUrl: string; pin: string }>(`/studio/vehicles/${vehicle.id}/guide-access`, {}),
    onSuccess: (data, vehicle) => {
      setAccess({ name: vehicle.name, ...data });
      setResetting(null);
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const notify = useMutation({
    mutationFn: (body: Overview["notify"]) => api.put(`/studio/academies/${academy.id}/shuttle-notify`, body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
  });
  const guide = useMutation({
    mutationFn: (resend: boolean) =>
      api.post<{ sent: string[]; failed: string[]; skipped: string[] }>(`/studio/academies/${academy.id}/shuttle/setup-guide`, { resend }),
    onSuccess: (data) => {
      setGuideSheet(null);
      const parts = [data.sent.length ? `${namesText(data.sent)} 학부모에게 알림 켜기 안내를 보냈어요.` : "보낸 안내가 없어요."];
      if (data.failed.length) parts.push(`${namesText(data.failed)}은(는) 보내지 못했어요.`);
      if (data.skipped.length) parts.push(`${namesText(data.skipped)}은(는) 학부모 번호가 없어 빠졌어요.`);
      setResult(parts.join(" "));
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  if (overview.isLoading) return <Skeleton className="mt-5 h-56" />;
  if (overview.error) return <Notice tone="danger" className="mt-5">{errorText(overview.error)}</Notice>;
  const data = overview.data!;
  const students = (roster.data ?? []).filter((student) => student.status === "ACTIVE");
  const vehicleName = new Map(data.vehicles.map((vehicle) => [vehicle.id, vehicle.name]));
  const newRoute = (): RouteDraft => ({
    vehicleId: data.vehicles[0]?.id ?? "",
    name: "",
    direction: "DROPOFF",
    days: ["MON", "TUE", "WED", "THU", "FRI"],
    departTime: "17:00",
    stops: [{ key: newKey(), name: "", time: "", studentIds: [] }],
  });

  return (
    <>
      {result ? (
        <Notice tone="success" className="mt-4" onClose={() => setResult(null)}>
          {result}
        </Notice>
      ) : null}
      {access ? <GuideAccessNotice access={access} onClose={() => setAccess(null)} /> : null}
      <HowItWorks pushReady={data.pushReady} />

      <Section title="오늘 운행">
        {data.routes.length === 0 ? (
          <EmptyState
            icon={<Bus size={22} />}
            title={data.vehicles.length ? "노선을 만들어 주세요" : "차량부터 추가해 주세요"}
            description="차량과 노선(정류장·타는 원생)을 만들면, 인솔 선생님이 휴대폰으로 승하차를 누르고 학부모에게 바로 알림이 가요. 알림은 무료예요."
            action={data.vehicles.length ? <Button onClick={() => setEditing(newRoute())}>노선 만들기</Button> : <Button onClick={() => setVehicleSheet(true)}>차량 추가</Button>}
          />
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
            {data.routes.map((route) => (
              <li key={route.id}>
                <button
                  type="button"
                  onClick={() =>
                    setEditing({
                      id: route.id,
                      vehicleId: route.vehicleId,
                      name: route.name,
                      direction: route.direction,
                      days: route.days,
                      departTime: route.departTime,
                      stops: route.stops.map((stop) => ({ key: stop.id, name: stop.name, time: stop.time ?? "", studentIds: stop.riders.map((rider) => rider.studentId) })),
                    })
                  }
                  className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-muted"
                >
                  <span className="w-12 shrink-0 text-sm font-bold tabular-nums text-text-primary">{route.departTime}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-text-primary">
                      {route.direction === "PICKUP" ? "등원" : "하원"} · {route.name}
                    </span>
                    <span className="block truncate text-sm text-text-secondary">
                      {vehicleName.get(route.vehicleId)} · {route.days.map((day) => DAY_LABEL[day]).join("·")} · 정류장 {route.stops.length}곳 · {route.riderCount}명
                    </span>
                    {route.riderCount > 0 ? (
                      <span className="block truncate text-xs text-text-tertiary">
                        {data.pushReady
                          ? `알림 켠 학부모 ${route.subscribedCount}/${route.riderCount}명`
                          : `알림 켠 학부모 ${route.subscribedCount}/${route.riderCount}명 · 알림 서버 설정 전`}
                      </span>
                    ) : null}
                  </span>
                  {route.today?.finishedAt ? (
                    <StatusBadge tone="neutral">운행 끝</StatusBadge>
                  ) : route.today ? (
                    <StatusBadge tone={route.today.onBoard ? "info" : "success"}>운행 중 · 차 안 {route.today.onBoard}명</StatusBadge>
                  ) : route.runsToday ? (
                    <StatusBadge tone="neutral">오늘 운행</StatusBadge>
                  ) : null}
                  <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {data.vehicles.length > 0 ? (
      <Section title="차량과 인솔 선생님 링크">
        <ul className="space-y-2">
          {data.vehicles.map((vehicle) => (
            <li key={vehicle.id} className="rounded-2xl bg-surface px-4 py-3 shadow-card">
              <p className="text-[15px] font-semibold text-text-primary">
                {vehicle.name}
                {vehicle.note ? <span className="ml-1.5 text-sm font-normal text-text-tertiary">{vehicle.note}</span> : null}
              </p>
              <p className="mt-0.5 break-all text-xs text-text-tertiary">{vehicle.guideUrl}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <CopyButton text={vehicle.guideUrl} label="운행 링크 복사" />
                <a
                  href={vehicle.guideUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg px-3 text-sm font-medium text-primary hover:bg-primary-soft"
                >
                  <ExternalLink size={14} /> 운행 화면 열어 보기
                </a>
                <Button size="sm" variant="ghost" onClick={() => setResetting(vehicle)}>
                  <KeyRound size={14} /> 링크·PIN 새로 만들기
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <Button variant="secondary" className="mt-2 w-full" onClick={() => setVehicleSheet(true)}>
          <Plus size={18} /> 차량 추가
        </Button>
      </Section>
      ) : null}

      {data.routes.some((route) => route.riderCount > 0) ? (
        <Section title="학부모 알림 켜기">
          <div className="rounded-2xl bg-surface px-4 py-3 shadow-card">
            {data.setup.unsubscribed === 0 ? (
              <p className="flex items-center gap-2 text-[15px] font-semibold text-success">
                <Check size={18} /> 차량 타는 원생 학부모 모두 알림을 켰어요
              </p>
            ) : (
              <>
                <p className="text-[15px] font-semibold text-text-primary">알림 안 켠 학부모 {data.setup.unsubscribed}명</p>
                <p className="mt-0.5 text-sm text-text-secondary">{namesText(data.setup.unsubscribedNames, 6)}</p>
                <p className="mt-2 text-sm leading-6 text-text-secondary">
                  카톡으로 ‘차량 알림 켜기’ 안내를 한 번 보내면, 학부모는 버튼을 누르고 ‘알림 받기’만 누르면 돼요. 한 명에 약 14원이에요.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {data.setup.notGuided > 0 ? (
                    <Button onClick={() => setGuideSheet({ resend: false })}>
                      <Bell size={16} /> 안내 보내기 {data.setup.notGuided}명
                    </Button>
                  ) : null}
                  <Button variant={data.setup.notGuided > 0 ? "ghost" : "secondary"} onClick={() => setGuideSheet({ resend: true })}>
                    {data.setup.notGuided > 0 ? `알림 안 켠 ${data.setup.unsubscribed}명 모두에게` : `한 번 더 보내기 ${data.setup.unsubscribed}명`}
                  </Button>
                </div>
              </>
            )}
            {data.setup.kakaoThisMonth > 0 ? (
              <p className="mt-2 text-xs text-text-tertiary">
                이번 달 차량 카톡 {data.setup.kakaoThisMonth}건 · 약 {Math.round(data.setup.kakaoThisMonth * 14.3).toLocaleString("ko-KR")}원(부가세 포함 추정)
              </p>
            ) : null}
          </div>
        </Section>
      ) : null}

      <Section title="학부모 알림 종류">
        <div className="rounded-2xl bg-surface px-4 py-2 shadow-card">
          {(
            [
              ["board", "탑승·안 탐", "탔을 때, 등원 차에 안 탔을 때"],
              ["alight", "하차", "정류장이나 학원에서 내렸을 때"],
              ["arriving", "곧 도착", "인솔 선생님이 ‘곧 도착’을 눌렀을 때(그 정류장 원생 학부모 모두)"],
            ] as const
          ).map(([key, label, description]) => (
            <label key={key} className="flex min-h-12 cursor-pointer items-start gap-3 py-2">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5 accent-[var(--color-primary)]"
                checked={data.notify[key]}
                onChange={(e) => notify.mutate({ ...data.notify, [key]: e.target.checked })}
              />
              <span>
                <span className="block text-[15px] font-medium text-text-primary">{label}</span>
                <span className="block text-sm text-text-secondary">{description}</span>
              </span>
            </label>
          ))}
        </div>
        <label className="mt-2 flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl bg-surface px-4 py-3 shadow-card">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 accent-[var(--color-primary)]"
            checked={data.notify.kakaoFallback}
            disabled={!data.notify.arriving}
            onChange={(e) => notify.mutate({ ...data.notify, kakaoFallback: e.target.checked })}
          />
          <span>
            <span className="block text-[15px] font-medium text-text-primary">알림 안 켠 학부모에게 ‘곧 도착’은 카톡으로</span>
            <span className="block text-sm leading-6 text-text-secondary">
              웹 푸시를 받지 못하는 학부모에게만 ‘곧 도착’ 1건을 알림톡으로 보내요. 한 건에 약 14원이고, 같은 정류장은 운행마다 한 번만 보내요. 문자로 대신 보내지는 않아요.
            </span>
            {!data.notify.arriving ? <span className="mt-1 block text-xs text-text-tertiary">위 ‘곧 도착’을 켜야 쓸 수 있어요.</span> : null}
          </span>
        </label>
        <p className="mt-2 px-1 text-xs leading-5 text-text-tertiary">
          모든 알림은 인솔 선생님이 운행 화면에서 버튼을 누를 때 가요. 학부모는 원생 정보의 ‘차량 알림 링크’나 수강료 결제 안내 화면에서 알림을 켤 수 있어요. 웹 푸시는 비용이 들지 않고, 위치는 보내지 않아요.
        </p>
      </Section>

      {data.vehicles.length > 0 ? (
        <>
          <div className="h-24" aria-hidden="true" />
          <StickyActionBar>
            <Button size="lg" className="w-full" onClick={() => setEditing(newRoute())}>
              <Plus size={18} /> 노선 만들기
            </Button>
          </StickyActionBar>
        </>
      ) : null}

      <Sheet open={vehicleSheet} onClose={() => setVehicleSheet(false)} title="차량 추가" description="추가하면 인솔 선생님용 운행 링크와 4자리 PIN이 생겨요.">
        <div className="space-y-4">
          <Field label="차량 이름">
            <Input value={vehicleForm.name} maxLength={20} onChange={(e) => setVehicleForm({ ...vehicleForm, name: e.target.value })} placeholder="1호차" />
          </Field>
          <Field label="메모" optional>
            <Input value={vehicleForm.note} maxLength={60} onChange={(e) => setVehicleForm({ ...vehicleForm, note: e.target.value })} placeholder="스타렉스 · 기사 김기사" />
          </Field>
          {addVehicle.error ? <Notice tone="danger">{errorText(addVehicle.error)}</Notice> : null}
          <Button size="lg" className="w-full" disabled={!vehicleForm.name.trim() || addVehicle.isPending} onClick={() => addVehicle.mutate()}>
            차량 추가
          </Button>
        </div>
      </Sheet>
      <Sheet
        open={guideSheet !== null}
        onClose={() => setGuideSheet(null)}
        title={
          guideSheet?.resend
            ? `알림 안 켠 학부모 ${data.setup.unsubscribed}명에게 안내를 보낼까요?`
            : `안내를 받은 적 없는 학부모 ${data.setup.notGuided}명에게 보낼까요?`
        }
        description={`약 ${Math.round((guideSheet?.resend ? data.setup.unsubscribed : data.setup.notGuided) * 14.3).toLocaleString("ko-KR")}원이 들어요(한 명에 약 14원).`}
      >
        <KakaoPreview
          code="SHUTTLE_SETUP"
          caption="학부모가 받을 메시지"
          values={{ 학원명: academy.name, 원생명: data.setup.unsubscribedNames[0] ?? "원생" }}
        />
        {guide.error ? (
          <Notice tone="danger" className="mt-3">
            {errorText(guide.error)}
          </Notice>
        ) : null}
        <div className="mt-4 flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setGuideSheet(null)}>
            닫기
          </Button>
          <Button className="flex-[1.4]" disabled={guide.isPending} onClick={() => guideSheet && guide.mutate(guideSheet.resend)}>
            {guide.isPending ? "보내는 중…" : `${guideSheet?.resend ? data.setup.unsubscribed : data.setup.notGuided}명에게 보내기`}
          </Button>
        </div>
      </Sheet>
      <ConfirmSheet
        open={resetting !== null}
        title={`${resetting?.name ?? ""} 링크·PIN을 새로 만들까요?`}
        description="예전 링크와 PIN으로는 운행 화면에 들어올 수 없어요. 새 링크·PIN을 인솔 선생님께 다시 전해 주세요."
        confirmLabel="새로 만들기"
        busy={reset.isPending}
        onClose={() => setResetting(null)}
        onConfirm={() => resetting && reset.mutate(resetting)}
      />
      {editing ? (
        <RouteEditor
          key={editing.id ?? "new"}
          academy={academy}
          overview={data}
          students={students}
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null);
            setResult(text);
          }}
        />
      ) : null}
    </>
  );
}

export default function StudioShuttlePage() {
  return (
    <StudioPageShell title="차량" managerOnly description="인솔 선생님이 승하차를 누르면 학부모에게 바로 알림이 가요(무료)." backHref="/studio">
      {(academy) => <ShuttleBoard key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}
