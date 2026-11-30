"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, BellRing, Check, ChevronRight, ClipboardList, Copy, Link2, Plus, UserPlus, Users } from "lucide-react";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { FixPhoneField } from "@/components/teacher/FixPhoneField";
import { KakaoPreview } from "@/components/teacher/KakaoPreview";
import { SlotTimetable } from "@/components/teacher/SlotTimetable";
import { JoinLinkSheet } from "@/components/teacher/JoinLinkSheet";
import { StatusBadge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmSheet, Notice, SegmentedTabs, Sheet } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { EmptyState, Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import {
  type AcceptedWaitlistEntry,
  deadlineLabel,
  formatPhone,
  type JoinSettings,
  type SeatOfferMode,
  type SeatOfferProgressState,
  type SeatSlot,
  type StudioAcademy,
  todayKst,
  type WaitlistEntry,
  won,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import { formatPhoneInput } from "@/lib/phone";

type Result = { tone: "success" | "warning" | "danger"; text: string } | null;
const errorText = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

function lastOfferText(entry: WaitlistEntry) {
  const last = entry.lastOffer;
  if (!last) return null;
  if (last.sendError) return { tone: "danger" as const, text: `안내 실패 · ${last.sendError}` };
  if (last.response === "ACCEPT") return { tone: "success" as const, text: "수락" };
  if (last.response === "DECLINE") return { tone: "neutral" as const, text: "지난 안내 거절" };
  if (last.response === "LATE") return { tone: "neutral" as const, text: "마감 뒤 신청" };
  if (last.offer.status === "OPEN") {
    if (last.offer.mode === "SEQUENTIAL") {
      if (!last.sentAt) return { tone: "neutral" as const, text: "차례 기다림" };
      if (last.expiresAt && new Date(last.expiresAt) <= new Date()) return { tone: "neutral" as const, text: "응답 없음 · 다음 순번으로" };
      return { tone: "info" as const, text: `지금 차례 · ${last.expiresAt ? deadlineLabel(last.expiresAt) : ""}까지` };
    }
    return { tone: "info" as const, text: "응답 기다리는 중" };
  }
  return { tone: "neutral" as const, text: "지난 안내 무응답" };
}

const PROGRESS_LABEL: Record<SeatOfferProgressState, string> = {
  ACCEPT: "수락",
  DECLINE: "거절",
  LATE: "마감 뒤 신청",
  FAILED: "안내 실패",
  QUEUED: "차례 기다림",
  NO_RESPONSE: "응답 없음",
  WAITING_REPLY: "응답 기다리는 중",
};

/** 지금 차례인 사람에게 보낸 링크 복사(카카오톡 대화방 등에 직접 붙여 넣기) */
function CopyLinkButton({ token, name }: { token: string; name: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`${name} 안내 링크 복사`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(`${window.location.origin}/w/${token}`);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // 복사가 막힌 브라우저는 그대로 둔다
        }
      }}
      className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-primary-soft"
    >
      {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "복사했어요" : "링크 복사"}
    </button>
  );
}

/** 수락한 대기자를 원생으로 등록 */
function EnrollSheet({ entry, academyId, academyName, onClose, onDone }: { entry: AcceptedWaitlistEntry | null; academyId: string; academyName: string; onClose: () => void; onDone: (r: Result) => void }) {
  const queryClient = useQueryClient();
  const [startDate, setStartDate] = useState(todayKst());
  const [fee, setFee] = useState("");
  const enroll = useMutation({
    mutationFn: () =>
      api.post<{ cancelledOthers: number; confirmSent: boolean; confirmError: string | null }>(`/studio/waitlist/${entry!.id}/enroll`, {
        startDate,
        monthlyFee: fee.trim() ? Number(fee.replace(/[^\d]/g, "")) : undefined,
      }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["studio-slots", academyId] });
      void queryClient.invalidateQueries({ queryKey: ["studio-waitlist"] });
      void queryClient.invalidateQueries({ queryKey: ["studio-waitlist-accepted", academyId] });
      void queryClient.invalidateQueries({ queryKey: ["studio-roster"] });
      void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      const parts = [`${entry!.childName} 학생을 원생으로 등록했어요`];
      parts.push(data.confirmSent ? "확정 안내를 보냈어요" : `확정 안내를 보내지 못했어요(${data.confirmError ?? "알 수 없는 이유"})`);
      if (data.cancelledOthers) parts.push(`다른 타임 대기 ${data.cancelledOthers}건은 정리했어요`);
      onDone({ tone: data.confirmSent ? "success" : "warning", text: parts.join(" · ") });
    },
  });

  return (
    <Sheet open={entry !== null} onClose={onClose} title={entry ? `${entry.childName} 학생 원생으로 등록` : ""} description={entry?.slot}>
      {entry ? (
        <div className="space-y-4">
          <Field label="수업 시작일" hint="납부일과 첫 달 수강료의 기준이에요.">
            <Input type="date" aria-label="수업 시작일" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="월 수강료" optional hint={`비우면 반 수강료 ${won(entry.class.monthlyFee)}`}>
            <Input inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder={String(entry.class.monthlyFee)} />
          </Field>
          <KakaoPreview
            code="ENROLL_CONFIRM"
            values={{
              학원명: academyName,
              원생명: entry.childName,
              타임: entry.slot,
              첫수업: startDate ? `${Number(startDate.slice(5, 7))}월 ${Number(startDate.slice(8, 10))}일` : "학원에서 따로 안내드려요",
            }}
            caption={`${entry.parentName ?? "학부모"} ${formatPhone(entry.parentPhone)}에게 가는 카카오톡`}
          />
          {enroll.error ? <Notice tone="danger">{errorText(enroll.error, "등록하지 못했어요.")}</Notice> : null}
          <Button size="lg" className="w-full" disabled={enroll.isPending || !startDate} onClick={() => enroll.mutate()}>
            {enroll.isPending ? "등록하는 중…" : !startDate ? "수업 시작일을 넣어 주세요" : "등록하고 확정 안내 보내기"}
          </Button>
        </div>
      ) : null}
    </Sheet>
  );
}

function AddEntryForm({ academyId, classId, onDone }: { academyId: string; classId: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ childName: "", parentName: "", parentPhone: "", note: "" });
  const add = useMutation({
    mutationFn: () =>
      api.post(`/studio/academies/${academyId}/waitlist`, {
        classId,
        childName: form.childName.trim(),
        parentName: form.parentName.trim() || undefined,
        parentPhone: form.parentPhone.trim(),
        note: form.note.trim() || undefined,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["studio-waitlist", classId] });
      void queryClient.invalidateQueries({ queryKey: ["studio-slots", academyId] });
      onDone();
    },
  });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="아이 이름">
          <Input value={form.childName} onChange={(e) => setForm({ ...form, childName: e.target.value })} placeholder="김하린" />
        </Field>
        <Field label="학부모 이름" optional>
          <Input value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} placeholder="김지은" />
        </Field>
      </div>
      <Field label="학부모 휴대폰">
        <Input inputMode="tel" value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: formatPhoneInput(e.target.value) })} placeholder="숫자만 입력 (01012345678)" />
      </Field>
      <Field label="메모" optional>
        <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="예: 화요일만 가능" />
      </Field>
      {add.error ? <Notice tone="danger">{errorText(add.error, "추가하지 못했어요.")}</Notice> : null}
      <Button size="lg" className="w-full" disabled={!form.childName.trim() || !form.parentPhone.trim() || add.isPending} onClick={() => add.mutate()}>
        {add.isPending ? "추가하는 중…" : "대기자로 추가하기"}
      </Button>
    </div>
  );
}

const HOUR_OPTIONS: Record<SeatOfferMode, Array<{ value: string; label: string }>> = {
  SIMULTANEOUS: [
    { value: "2", label: "2시간" },
    { value: "6", label: "6시간" },
    { value: "24", label: "하루" },
  ],
  SEQUENTIAL: [
    { value: "1", label: "1시간" },
    { value: "2", label: "2시간" },
    { value: "6", label: "6시간" },
  ],
};

function OfferForm({ academy, slot, waiting, onDone }: { academy: StudioAcademy; slot: SeatSlot; waiting: WaitlistEntry[]; onDone: (r: Result) => void }) {
  const queryClient = useQueryClient();
  // 기본값은 이 학원이 마지막으로 쓴 방식·시간
  const [mode, setMode] = useState<SeatOfferMode>(academy.seatOfferMode ?? "SIMULTANEOUS");
  const fitHours = (m: SeatOfferMode, value: string) => (HOUR_OPTIONS[m].some((option) => option.value === value) ? value : m === "SEQUENTIAL" ? "2" : "6");
  const [hours, setHours] = useState(fitHours(academy.seatOfferMode ?? "SIMULTANEOUS", String(academy.seatOfferHours ?? 6)));
  const [seats, setSeats] = useState(String(slot.openSeats));
  const [limit, setLimit] = useState("ALL");
  const targets = limit === "ALL" ? waiting : waiting.slice(0, Number(limit));
  const sequential = mode === "SEQUENTIAL";
  const offer = useMutation({
    mutationFn: () =>
      api.post<{
        mode: SeatOfferMode;
        sent: number;
        failed: Array<{ name: string; reason: string }>;
        expiresAt: string | null;
        current?: string | null;
        queued?: number;
        scheduledAt?: string | null;
      }>(`/studio/classes/${slot.classId}/seat-offers`, {
        seats: Number(seats),
        mode,
        expiresInHours: Number(hours),
        entryIds: limit === "ALL" ? undefined : targets.map((entry) => entry.id),
      }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["studio-slots", academy.id] });
      void queryClient.invalidateQueries({ queryKey: ["studio-waitlist", slot.classId] });
      void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      const parts =
        data.mode === "SEQUENTIAL"
          ? data.current
            ? [`1번 ${data.current} 학부모에게 먼저 알렸어요 · ${data.expiresAt ? deadlineLabel(data.expiresAt) : ""}까지 답이 없으면 다음 순번으로 넘어가요`]
            : data.scheduledAt
              ? [`밤 시간이라 ${deadlineLabel(data.scheduledAt)}에 1번부터 보낼게요`]
              : ["안내할 대기자에게 보내지 못했어요"]
          : [`대기자 ${data.sent}명에게 빈자리를 알렸어요 · ${data.expiresAt ? deadlineLabel(data.expiresAt) : ""} 마감`];
      if (data.failed.length) parts.push(`보내지 못함: ${data.failed.map((item) => `${item.name}(${item.reason})`).join(", ")}`);
      onDone({ tone: data.failed.length ? "warning" : "success", text: parts.join(" · ") });
    },
  });

  const limitOptions = ["ALL", ...[1, 2, 3, 5, 10].filter((n) => n < waiting.length).map(String)];
  return (
    <div className="space-y-4">
      <Field label="안내 방식">
        <SegmentedTabs<SeatOfferMode>
          ariaLabel="안내 방식"
          value={mode}
          onChange={(value) => {
            setMode(value);
            setHours(fitHours(value, hours));
          }}
          items={[
            { value: "SIMULTANEOUS", label: "동시에 · 선착순" },
            { value: "SEQUENTIAL", label: "순번대로 한 명씩" },
          ]}
        />
      </Field>
      <p className="-mt-2 text-sm leading-6 text-text-secondary">
        {sequential
          ? "1번에게 먼저 보내고, 거절하거나 응답 시간이 지나면 다음 순번에게 자동으로 보내요. 밤 10시~아침 8시에는 쉬고 아침에 이어서 보내요."
          : "대기자 모두에게 한 번에 보내고, 먼저 ‘등록할게요’를 누른 분께 자리를 드려요."}
      </p>
      {slot.openSeats > 1 ? (
        <Field label="안내할 자리">
          <SegmentedTabs<string>
            ariaLabel="안내할 자리"
            value={seats}
            onChange={setSeats}
            items={Array.from({ length: Math.min(slot.openSeats, 4) }, (_, i) => ({ value: String(i + 1), label: `${i + 1}자리` }))}
          />
        </Field>
      ) : null}
      {limitOptions.length > 1 ? (
        <Field label="보낼 대기자">
          <SegmentedTabs<string>
            ariaLabel="보낼 대기자"
            value={limit}
            onChange={setLimit}
            items={limitOptions.map((value) => ({ value, label: value === "ALL" ? `전체 ${waiting.length}명` : `앞 ${value}명` }))}
          />
        </Field>
      ) : null}
      <Field label={sequential ? "한 사람당 응답 시간" : "응답 마감"}>
        <SegmentedTabs<string> ariaLabel={sequential ? "한 사람당 응답 시간" : "응답 마감"} value={hours} onChange={setHours} items={HOUR_OPTIONS[mode]} />
      </Field>
      {sequential && targets.length > 0 ? (
        <p className="text-sm text-text-secondary">
          보내는 순서: {targets.slice(0, 5).map((entry, index) => `${index + 1}번 ${entry.childName}`).join(" → ")}
          {targets.length > 5 ? ` → … ${targets.length}번` : ""}
        </p>
      ) : null}
      {targets[0] ? (
        <KakaoPreview
          code={sequential ? "SEAT_OFFER_TURN" : "SEAT_OFFER"}
          values={{
            학원명: academy.name,
            원생명: targets[0].childName,
            타임: slot.label,
            마감: deadlineLabel(new Date(Date.now() + Number(hours) * 3600_000).toISOString()),
          }}
          caption={`예: ${targets[0].childName} 학부모가 받을 카카오톡`}
        />
      ) : null}
      <p className="text-sm text-text-secondary">
        {sequential
          ? `자리가 ${seats === "1" ? "1자리" : `${seats}자리`} 찰 때까지 순서대로 안내해요. 거절하거나 응답이 없던 분도 대기 순번은 그대로예요.`
          : `먼저 ‘등록할게요’를 누른 ${seats === "1" ? "한 분" : `${seats}분`}께 자리가 가요. 거절하거나 늦은 분은 순번이 그대로예요.`}
      </p>
      {offer.error ? <Notice tone="danger">{errorText(offer.error, "보내지 못했어요.")}</Notice> : null}
      <Button size="lg" className="w-full" disabled={offer.isPending || targets.length === 0} onClick={() => offer.mutate()}>
        {offer.isPending ? "보내는 중…" : sequential ? `1번 ${targets[0]?.childName ?? ""}부터 순서대로 알리기` : `대기자 ${targets.length}명에게 알리기`}
      </Button>
    </div>
  );
}

function SlotSheet({ academy, slot, onClose, onResult }: { academy: StudioAcademy; slot: SeatSlot | null; onClose: () => void; onResult: (r: Result) => void }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"detail" | "add" | "offer">("detail");
  const [removing, setRemoving] = useState<WaitlistEntry | null>(null);
  const [fixedNote, setFixedNote] = useState<string | null>(null);
  const entries = useQuery({
    queryKey: ["studio-waitlist", slot?.classId],
    queryFn: () => api.get<WaitlistEntry[]>(`/studio/classes/${slot!.classId}/waitlist`),
    enabled: slot !== null,
  });
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["studio-waitlist", slot?.classId] });
    void queryClient.invalidateQueries({ queryKey: ["studio-slots", academy.id] });
  };
  const remove = useMutation({
    mutationFn: (id: string) => api.patch(`/studio/waitlist/${id}`, { status: "CANCELLED" }),
    onSuccess: () => {
      setRemoving(null);
      invalidate();
    },
  });
  const close = useMutation({
    mutationFn: (offerId: string) => api.post(`/studio/seat-offers/${offerId}/close`, {}),
    onSuccess: invalidate,
  });
  const move = useMutation({
    mutationFn: ({ id, direction }: { id: string; direction: "up" | "down" }) => api.post(`/studio/waitlist/${id}/move`, { direction }),
    onSuccess: invalidate,
  });

  const waiting = (entries.data ?? []).filter((entry) => entry.status === "WAITING");
  const accepted = (entries.data ?? []).filter((entry) => entry.status === "ACCEPTED");
  const handleClose = () => {
    setMode("detail");
    onClose();
  };

  const title = mode === "add" ? "대기자 추가" : mode === "offer" ? "빈자리 알리기" : slot?.label ?? "";
  return (
    <>
      <Sheet open={slot !== null} onClose={handleClose} title={title} description={mode === "detail" && slot ? `재원 ${slot.activeCount}/${slot.capacity}명` : slot?.label}>
        {slot && mode === "add" ? <AddEntryForm academyId={academy.id} classId={slot.classId} onDone={() => setMode("detail")} /> : null}
        {slot && mode === "offer" ? (
          <OfferForm
            academy={academy}
            slot={slot}
            waiting={waiting}
            onDone={(r) => {
              onResult(r);
              handleClose();
            }}
          />
        ) : null}
        {slot && mode === "detail" ? (
          <div className="space-y-4">
            {slot.offer ? (
              <Notice tone="info">
                {slot.offer.mode === "SEQUENTIAL" ? (
                  <>
                    <b>빈자리 {slot.offer.seats}자리 순번대로 안내 중</b>
                    {slot.offer.current
                      ? ` · 지금 ${slot.offer.current.childName} 차례${slot.offer.current.expiresAt ? ` (${deadlineLabel(slot.offer.current.expiresAt)}까지)` : ""}`
                      : " · 밤 시간이라 아침 8시에 다음 순번으로 보내요"}
                    <ol className="mt-2 space-y-0.5 text-xs">
                      {slot.offer.progress.map((item, index) => (
                        <li key={`${item.childName}-${index}`} className={cn(item.state === "WAITING_REPLY" && "font-semibold text-text-primary")}>
                          {index + 1}번 {item.childName} · {PROGRESS_LABEL[item.state]}
                        </li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <>
                    <b>빈자리 {slot.offer.seats}자리 안내 중</b> · {slot.offer.recipients}명에게 보냄
                    {slot.offer.expiresAt ? ` · ${deadlineLabel(slot.offer.expiresAt)} 마감` : ""}
                  </>
                )}
                {slot.offer.remaining < slot.offer.seats ? ` · ${slot.offer.seats - slot.offer.remaining}명 수락` : ""}
                <Button variant="secondary" size="sm" className="mt-2 w-full" disabled={close.isPending} onClick={() => close.mutate(slot.offer!.id)}>
                  안내 마감하기
                </Button>
              </Notice>
            ) : slot.openSeats > 0 && waiting.length > 0 ? (
              <Button size="lg" className="w-full" onClick={() => setMode("offer")}>
                <BellRing size={18} /> 빈자리 {slot.openSeats}자리 대기자에게 알리기
              </Button>
            ) : slot.openSeats > 0 ? (
              <Notice tone="info">빈자리가 {slot.openSeats}자리 있어요. 대기자를 추가하면 바로 알릴 수 있어요.</Notice>
            ) : null}
            {fixedNote ? (
              <Notice tone="success" onClose={() => setFixedNote(null)}>
                {fixedNote}
              </Notice>
            ) : null}
            {accepted.length > 0 ? (
              <Notice tone="success">수락 {accepted.length}명 · 화면 위 ‘수락한 대기자’에서 원생으로 등록해 주세요.</Notice>
            ) : null}

            {entries.isLoading ? <Skeleton className="h-24" /> : null}
            {waiting.length === 0 && !entries.isLoading ? (
              <p className="rounded-xl bg-surface-muted px-4 py-5 text-center text-sm text-text-secondary">대기자가 없어요.</p>
            ) : (
              <ol className="divide-y divide-line rounded-xl border border-line">
                {waiting.map((entry, index) => {
                  const last = lastOfferText(entry);
                  const myTurn =
                    entry.lastOffer?.offer.status === "OPEN" &&
                    entry.lastOffer.sentAt &&
                    !entry.lastOffer.response &&
                    (!entry.lastOffer.expiresAt || new Date(entry.lastOffer.expiresAt) > new Date());
                  return (
                    <li key={entry.id} className="flex items-center gap-3 px-3 py-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">{entry.position}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[15px] font-semibold text-text-primary">{entry.childName}</span>
                          {entry.isNew ? <StatusBadge tone="info">새 신청</StatusBadge> : null}
                          {last ? <StatusBadge tone={last.tone}>{last.text}</StatusBadge> : null}
                        </span>
                        {entry.source === "PUBLIC" ? (
                          <span className="block text-xs text-text-tertiary">
                            링크 신청 · {entry.kakaoVerified ? "카카오 확인" : "카카오 미확인"}
                            {entry.birthYear ? ` · ${entry.birthYear}년생` : ""}
                          </span>
                        ) : null}
                        {entry.lastOffer?.sendError ? (
                          <span className="block text-sm text-text-secondary">
                            <FixPhoneField
                              name={`${entry.childName} 학부모`}
                              phone={entry.parentPhone}
                              save={(phone) => api.patch(`/studio/waitlist/${entry.id}`, { parentPhone: phone })}
                              onSaved={(message) => {
                                setFixedNote(`${message}. 다음 빈자리 안내부터 새 번호로 가요.`);
                                invalidate();
                              }}
                            />
                          </span>
                        ) : (
                          <span className="block truncate text-sm text-text-secondary">
                            {entry.parentName ? `${entry.parentName} · ` : ""}
                            {formatPhone(entry.parentPhone)}
                            {entry.note ? ` · ${entry.note}` : ""}
                          </span>
                        )}
                        {myTurn && entry.lastOffer ? <CopyLinkButton token={entry.lastOffer.token} name={entry.childName} /> : null}
                      </span>
                      <span className="flex shrink-0 flex-col">
                        <button
                          type="button"
                          aria-label={`${entry.childName} 순서 위로`}
                          disabled={index === 0 || move.isPending}
                          onClick={() => move.mutate({ id: entry.id, direction: "up" })}
                          className="flex h-8 w-9 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-muted disabled:opacity-30"
                        >
                          <ArrowUp size={16} />
                        </button>
                        <button
                          type="button"
                          aria-label={`${entry.childName} 순서 아래로`}
                          disabled={index === waiting.length - 1 || move.isPending}
                          onClick={() => move.mutate({ id: entry.id, direction: "down" })}
                          className="flex h-8 w-9 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-muted disabled:opacity-30"
                        >
                          <ArrowDown size={16} />
                        </button>
                      </span>
                      <Button variant="ghost" size="sm" aria-label={`${entry.childName} 대기에서 빼기`} onClick={() => setRemoving(entry)}>
                        빼기
                      </Button>
                    </li>
                  );
                })}
              </ol>
            )}
            <Button variant="secondary" className="w-full" onClick={() => setMode("add")}>
              <Plus size={18} /> 대기자 추가
            </Button>
          </div>
        ) : null}
      </Sheet>
      <ConfirmSheet
        open={removing !== null}
        title={removing ? `${removing.childName} 학생을 대기에서 뺄까요?` : ""}
        description="뺀 뒤에는 빈자리 안내를 받지 않아요."
        confirmLabel="대기에서 빼기"
        tone="danger"
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id)}
        onClose={() => setRemoving(null)}
      />
    </>
  );
}

type View = "LIST" | "TABLE";

function WaitlistBoard({ academy }: { academy: StudioAcademy }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<View>("TABLE");
  // 원생 화면에서 ‘빈자리 알리기’로 들어오면 그 타임을 바로 연다
  useEffect(() => {
    const classId = new URLSearchParams(window.location.search).get("class");
    if (classId) setSelected(classId);
    try {
      const saved = window.localStorage.getItem("waitlist-view");
      if (saved === "LIST" || saved === "TABLE") setView(saved);
    } catch {
      // 저장소를 못 쓰면 기본값
    }
  }, []);
  const changeView = (next: View) => {
    setView(next);
    try {
      window.localStorage.setItem("waitlist-view", next);
    } catch {
      // 무시
    }
  };
  const [enrolling, setEnrolling] = useState<AcceptedWaitlistEntry | null>(null);
  const [result, setResult] = useState<Result>(null);
  const slots = useQuery({
    queryKey: ["studio-slots", academy.id],
    queryFn: () => api.get<SeatSlot[]>(`/studio/academies/${academy.id}/slots`),
  });
  const [joinOpen, setJoinOpen] = useState(false);
  const join = useQuery({
    queryKey: ["studio-join-settings", academy.id],
    queryFn: () => api.get<JoinSettings>(`/studio/academies/${academy.id}/join-settings`),
  });
  const accepted = useQuery({
    queryKey: ["studio-waitlist-accepted", academy.id],
    queryFn: () => api.get<AcceptedWaitlistEntry[]>(`/studio/academies/${academy.id}/waitlist/accepted`),
  });

  if (slots.isLoading) return <Skeleton className="mt-5 h-56" />;
  if (slots.error) return <Notice tone="danger" className="mt-5">{errorText(slots.error, "불러오지 못했어요.")}</Notice>;
  const list = slots.data ?? [];
  const slot = list.find((item) => item.classId === selected) ?? null;
  const totalNew = list.reduce((sum, item) => sum + (item.newApplications ?? 0), 0);

  if (list.length === 0) {
    return (
      <EmptyState
        className="mt-5"
        icon={<ClipboardList size={22} />}
        title="먼저 타임(반)을 만들어 주세요"
        description="요일·시간과 정원을 넣어 반을 만들면, 타임마다 대기자를 받고 빈자리를 알릴 수 있어요."
        action={<ButtonLink href="/studio/classes">반 만들기</ButtonLink>}
      />
    );
  }

  return (
    <>
      {result ? (
        <Notice tone={result.tone} className="mt-4" onClose={() => setResult(null)}>
          {result.text}
        </Notice>
      ) : null}

      {(accepted.data ?? []).length > 0 ? (
        <Section title="수락한 대기자">
          <ul className="space-y-2">
            {accepted.data!.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-3 shadow-card">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
                  <UserPlus size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-text-primary">{entry.childName}</span>
                  <span className="block truncate text-sm text-text-secondary">{entry.slot}</span>
                </span>
                <Button size="sm" onClick={() => setEnrolling(entry)}>
                  원생으로 등록
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <button
        type="button"
        onClick={() => setJoinOpen(true)}
        className="mt-4 flex min-h-16 w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-left shadow-card hover:bg-surface-muted"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <Link2 size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-text-primary">대기 신청 링크·QR</span>
          <span className="block text-sm text-text-secondary">
            {join.data?.enabled
              ? `신청 받는 중${totalNew > 0 ? ` · 새 신청 ${totalNew}건` : ""}`
              : "학부모가 링크·QR로 직접 대기를 신청하게 해요"}
          </span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
      </button>
      <JoinLinkSheet academy={academy} open={joinOpen} onClose={() => setJoinOpen(false)} />

      <Section title="타임별 정원과 대기">
        <SegmentedTabs<View>
          ariaLabel="보기 방식"
          value={view}
          onChange={changeView}
          items={[
            { value: "TABLE", label: "타임표" },
            { value: "LIST", label: "목록" },
          ]}
        />
        <div className="mt-3">
        {view === "TABLE" ? <SlotTimetable slots={list} onSelect={setSelected} /> : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          {list.map((item) => {
            const full = item.activeCount + item.acceptedPending >= item.capacity;
            return (
              <li key={item.classId}>
                <button type="button" onClick={() => setSelected(item.classId)} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-muted">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-text-primary">{item.label}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className={cn("text-sm tabular-nums", full ? "text-text-secondary" : "font-semibold text-text-primary")}>
                        {item.activeCount}/{item.capacity}명
                      </span>
                      {item.offer ? (
                        <StatusBadge tone="info">
                          {item.offer.mode === "SEQUENTIAL"
                            ? `순번 안내 중${item.offer.current ? ` · ${item.offer.current.childName} 차례` : ""}`
                            : `안내 중${item.offer.expiresAt ? ` · ${deadlineLabel(item.offer.expiresAt)} 마감` : ""}`}
                        </StatusBadge>
                      ) : item.openSeats > 0 ? (
                        <StatusBadge tone="success">빈자리 {item.openSeats}</StatusBadge>
                      ) : null}
                      {item.waitingCount > 0 ? <StatusBadge tone="neutral">대기 {item.waitingCount}</StatusBadge> : null}
                      {item.newApplications > 0 ? <StatusBadge tone="info">새 신청 {item.newApplications}</StatusBadge> : null}
                      {item.acceptedPending > 0 ? <StatusBadge tone="warning">수락 {item.acceptedPending}</StatusBadge> : null}
                    </span>
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
                </button>
              </li>
            );
          })}
        </ul>
        )}
        </div>
        <p className="mt-2 flex items-center gap-1.5 px-1 text-xs text-text-tertiary">
          <Users size={14} /> 정원은 반 관리에서 바꿀 수 있어요. 원생이 휴원·퇴원하면 빈자리로 보여요.
        </p>
      </Section>

      <SlotSheet key={selected ?? "none"} academy={academy} slot={slot} onClose={() => setSelected(null)} onResult={setResult} />
      <EnrollSheet
        key={enrolling?.id ?? "none"}
        entry={enrolling}
        academyId={academy.id}
        academyName={academy.name}
        onClose={() => setEnrolling(null)}
        onDone={(r) => {
          setEnrolling(null);
          setResult(r);
        }}
      />
    </>
  );
}

export default function StudioWaitlistPage() {
  return (
    <StudioPageShell title="타임·대기자" managerOnly description="빈자리가 생기면 대기자에게 한 번에(선착순) 또는 순번대로 한 명씩 알려요." backHref="/studio">
      {(academy) => <WaitlistBoard key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}
