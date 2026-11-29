"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarX2 } from "lucide-react";
import { KakaoPreview } from "@/components/teacher/KakaoPreview";
import { useMessageTemplates } from "@/lib/messaging";
import { Button } from "@/components/ui/Button";
import { ConfirmSheet, Notice, SegmentedTabs, Sheet } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { FilterChip } from "@/components/ui/FilterChip";
import { Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { type ClassChangeDay, type ClassChangeType, dateLabel, shiftDate, type StudioAcademy, todayKst } from "@/lib/studio";
import { cn } from "@/lib/utils";

const TYPES: Array<{ value: ClassChangeType; label: string }> = [
  { value: "CANCEL", label: "휴강" },
  { value: "VENUE", label: "장소 변경" },
  { value: "TIME", label: "시간 변경" },
];
/** 서버 목록을 못 받았을 때 쓰는 기본(서버 class-change.ts CLASS_CHANGE_REASONS와 같다) */
const FALLBACK_REASONS = [
  { label: "강사 사정", phrase: "부득이한 강사 개인 사정으로 인해" },
  { label: "학원 사정", phrase: "부득이한 학원 사정으로 인해" },
  { label: "시설 점검", phrase: "시설 점검으로 인해" },
  { label: "학원 행사", phrase: "학원 행사로 인해" },
  { label: "공휴일·연휴", phrase: "공휴일을 맞아" },
  { label: "기상 악화", phrase: "기상 악화로 인해" },
];
const MAKEUP_DEFAULT = "보강 일정은 확정되는 대로 따로 안내해 드리겠습니다.";
const MAKEUP_OPTIONS = ["", "이번 휴강분은 보강 없이 진행합니다.", "직접"];

/** ‘으로/로’(서버 withRo와 같은 규칙) */
function withRo(word: string) {
  const text = word.trim();
  const code = text.charCodeAt(text.length - 1) - 0xac00;
  const hangul = code >= 0 && code <= 11171;
  const batchim = hangul && code % 28 !== 0;
  const rieul = hangul && code % 28 === 8;
  return `${text}${batchim && !rieul ? "으로" : "로"}`;
}

/** 이유 → 안내문 앞말(서버 reasonPhrase와 같은 규칙) */
function reasonPhrase(reason: string, reasons: typeof FALLBACK_REASONS) {
  const preset = reasons.find((item) => item.label === reason.trim());
  if (preset) return preset.phrase;
  const text = reason.trim();
  if (!text) return "부득이한 사정으로 인해";
  if (/(인해|위해|맞아|따라)$/.test(text)) return text;
  return `부득이한 ${withRo(text)} 인해`;
}

type Result = { tone: "success" | "warning" | "danger"; text: string };

const timeLabel = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}시${m ? ` ${m}분` : ""}`;
};

/**
 * 휴강·장소 변경·시간 변경을 30초 안에 알리는 시트:
 * 무엇이 바뀌나요 → 언제 → 어느 반(그날 시간표가 있는 반이 미리 체크됨) → 이유 → 미리보기 → 보내기.
 * 미리보기는 어떤 이유를 고르든(직접 입력 포함) 항상 보여 준다.
 */
export function ClassChangeSheet({
  academy,
  open,
  initialDate,
  onClose,
  onDone,
}: {
  academy: StudioAcademy;
  open: boolean;
  initialDate?: string;
  onClose: () => void;
  onDone: (result: Result) => void;
}) {
  const queryClient = useQueryClient();
  const today = todayKst();
  const [type, setType] = useState<ClassChangeType>("CANCEL");
  const [date, setDate] = useState(initialDate ?? today);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const templates = useMessageTemplates();
  const reasons = templates.data?.classChange?.reasons ?? FALLBACK_REASONS;
  const makeupDefault = templates.data?.classChange?.makeupDefault ?? MAKEUP_DEFAULT;
  const [reason, setReason] = useState(FALLBACK_REASONS[0].label);
  const [customReason, setCustomReason] = useState("");
  const [venue, setVenue] = useState("");
  const [newStartTime, setNewStartTime] = useState("");
  // ""이면 기본 문구(따로 안내), "직접"이면 아래 입력
  const [makeup, setMakeup] = useState("");
  const [customMakeup, setCustomMakeup] = useState("");
  const [confirming, setConfirming] = useState(false);

  const day = useQuery({
    queryKey: ["studio-class-change-day", academy.id, date],
    queryFn: () => api.get<ClassChangeDay>(`/studio/academies/${academy.id}/class-changes/day`, { date }),
    enabled: open,
  });
  // 날짜가 바뀌면 그날 수업이 있는 반을 모두 체크
  useEffect(() => setSelected(null), [date]);
  const classes = day.data?.classes ?? [];
  const chosen = selected ?? new Set(classes.map((item) => item.classId));
  const chosenClasses = classes.filter((item) => chosen.has(item.classId));
  const recipients = chosenClasses.reduce((sum, item) => sum + item.activeCount, 0);
  const finalReason = reason === "직접" ? customReason.trim() : reason;
  const finalMakeup = makeup === "직접" ? customMakeup.trim() : makeup;

  // 서버 classChangeParts와 같은 값. 아직 안 적은 칸은 [ ]로 보여 준다
  const previewCode = type === "CANCEL" ? "CLASS_CANCEL" : type === "VENUE" ? "CLASS_VENUE" : "CLASS_TIME";
  const preview = useMemo(() => {
    const first = chosenClasses[0];
    const [, m, d] = date.split("-").map(Number);
    const dow = "일월화수목금토"[new Date(`${date}T12:00:00+09:00`).getUTCDay()];
    const prefix = date === today ? "오늘" : date === shiftDate(today, 1) ? "내일" : "";
    const dateText = prefix ? `${prefix}(${m}/${d}, ${dow})` : `${m}/${d}(${dow})`;
    const className = first?.name ?? "[반]";
    const when = first ? `${dateText} ${timeLabel(first.startTime)}` : dateText;
    const phrase = reason === "직접" && !finalReason ? "부득이한 [이유]로 인해" : reasonPhrase(finalReason, reasons);
    const base = { 학원명: academy.name, 사유: phrase, 반이름: className };
    if (type === "CANCEL") return { ...base, 일시: when, 보강안내: finalMakeup || (makeup === "직접" ? "[보강 안내]" : makeupDefault) };
    if (type === "VENUE") return { ...base, 일시: when, 장소: venue.trim() || "[바뀐 장소]" };
    return {
      ...base,
      날짜: dateText,
      변경시간: newStartTime ? timeLabel(newStartTime) : "[바뀐 시간]",
      기존시간: first ? timeLabel(first.startTime) : "시간표 기준",
    };
  }, [academy.name, chosenClasses, date, finalMakeup, finalReason, makeup, makeupDefault, newStartTime, reason, reasons, today, type, venue]);

  const send = useMutation({
    mutationFn: () =>
      api.post<{ results: Array<{ className: string; sent: number; failed: number; error?: string }> }>(`/studio/academies/${academy.id}/class-changes`, {
        date,
        type,
        classIds: chosenClasses.map((item) => item.classId),
        reason: finalReason,
        venue: type === "VENUE" ? venue.trim() : undefined,
        newStartTime: type === "TIME" ? newStartTime : undefined,
        makeupNote: type === "CANCEL" ? finalMakeup || undefined : undefined,
      }),
    onSuccess: (data) => {
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: ["studio-class-change-day", academy.id] });
      void queryClient.invalidateQueries({ queryKey: ["studio-attendance", academy.id] });
      void queryClient.invalidateQueries({ queryKey: ["studio-broadcasts", academy.id] });
      void queryClient.invalidateQueries({ queryKey: ["studio-class-changes", academy.id] });
      const sent = data.results.reduce((sum, item) => sum + item.sent, 0);
      const failed = data.results.reduce((sum, item) => sum + item.failed, 0);
      const skipped = data.results.filter((item) => item.error);
      const label = TYPES.find((item) => item.value === type)!.label;
      const parts = [`${data.results.length}개 반 ${label} 공지를 ${sent}명에게 보냈어요`];
      if (failed) parts.push(`${failed}명은 보내지 못했어요(공지 목록에서 다시 보내기)`);
      if (skipped.length) parts.push(`보낼 원생이 없는 반: ${skipped.map((item) => item.className).join(", ")}`);
      onDone({ tone: failed || skipped.length ? "warning" : "success", text: parts.join(" · ") });
    },
    onError: () => setConfirming(false),
  });

  const ready =
    chosenClasses.length > 0 &&
    finalReason &&
    (type !== "VENUE" || venue.trim()) &&
    (type !== "TIME" || newStartTime) &&
    (type !== "CANCEL" || makeup !== "직접" || customMakeup.trim());
  const typeLabel = TYPES.find((item) => item.value === type)!.label;

  return (
    <>
      <Sheet open={open && !confirming} onClose={onClose} title="휴강·수업 변경 알리기" description="휴강하거나 장소·시간이 바뀐 반의 학부모에게 정중한 안내문으로 바로 알려요.">
        <div className="space-y-4">
          <Field label="무엇이 바뀌나요?">
            <SegmentedTabs<ClassChangeType> ariaLabel="변경 종류" value={type} onChange={setType} items={TYPES} />
          </Field>

          <Field label="언제?">
            <div className="flex flex-wrap items-center gap-2">
              <FilterChip selected={date === today} onClick={() => setDate(today)}>오늘</FilterChip>
              <FilterChip selected={date === shiftDate(today, 1)} onClick={() => setDate(shiftDate(today, 1))}>내일</FilterChip>
              <Input type="date" aria-label="날짜 고르기" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-10 w-auto flex-1 px-3 text-sm" />
            </div>
          </Field>

          <div>
            <p className="mb-1.5 text-sm font-medium text-text-secondary">어느 반? · {dateLabel(date)}에 수업이 있는 반</p>
            {day.isLoading ? <Skeleton className="h-24" /> : null}
            {!day.isLoading && classes.length === 0 ? (
              <p className="rounded-xl bg-surface-muted px-4 py-4 text-sm text-text-secondary">이날은 시간표에 수업이 없어요. 다른 날짜를 골라 주세요.</p>
            ) : null}
            {classes.length > 0 ? (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {classes.map((item) => (
                  <li key={item.classId}>
                    <label className="flex min-h-12 items-center gap-3 px-3 py-2">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-[var(--color-primary)]"
                        checked={chosen.has(item.classId)}
                        onChange={(e) => {
                          const next = new Set(chosen);
                          if (e.target.checked) next.add(item.classId);
                          else next.delete(item.classId);
                          setSelected(next);
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] text-text-primary">
                          {item.startTime} {item.name}
                        </span>
                        {item.change ? (
                          <span className="block text-xs text-warning">
                            이미 {TYPES.find((t) => t.value === item.change!.type)?.label} 알림 · 다시 보내면 바뀐 내용으로 덮어써요
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-xs text-text-tertiary">{item.activeCount}명</span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div role="group" aria-labelledby="change-reason-label">
            <p id="change-reason-label" className="mb-1.5 text-sm font-medium text-text-secondary">이유</p>
            <div className="flex flex-wrap gap-2">
              {[...reasons.map((item) => item.label), "직접"].map((item) => (
                <FilterChip key={item} selected={reason === item} onClick={() => setReason(item)}>
                  {item === "직접" ? "직접 입력" : item}
                </FilterChip>
              ))}
            </div>
            {reason === "직접" ? (
              <>
                <Input className="mt-2" aria-label="이유 직접 입력" maxLength={30} value={customReason} onChange={(e) => setCustomReason(e.target.value)} placeholder="예: 정기 발표회 준비" />
                <p className="mt-1 text-xs text-text-tertiary">‘부득이한 ○○로 인해’로 들어가요. 아래 미리보기에서 확인해 주세요.</p>
              </>
            ) : null}
          </div>

          {type === "VENUE" ? (
            <Field label="바뀐 장소">
              <Input value={venue} maxLength={40} onChange={(e) => setVenue(e.target.value)} placeholder="예: 해오름초 실내 체육관" />
              {day.data?.recentVenues.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {day.data.recentVenues.map((item) => (
                    <FilterChip key={item} selected={venue === item} onClick={() => setVenue(item)}>
                      {item}
                    </FilterChip>
                  ))}
                </div>
              ) : null}
            </Field>
          ) : null}
          {type === "TIME" ? (
            <Field label="바뀐 시작 시간">
              <Input type="time" value={newStartTime} onChange={(e) => setNewStartTime(e.target.value)} />
            </Field>
          ) : null}
          {type === "CANCEL" ? (
            <div role="group" aria-labelledby="change-makeup-label">
              <p id="change-makeup-label" className="mb-1.5 text-sm font-medium text-text-secondary">보강 안내</p>
              <div className="space-y-2">
                {MAKEUP_OPTIONS.map((item) => (
                  <button
                    key={item || "default"}
                    type="button"
                    onClick={() => setMakeup(item)}
                    aria-pressed={makeup === item}
                    className={cn(
                      "block min-h-11 w-full rounded-xl border px-3 text-left text-sm",
                      makeup === item ? "border-primary bg-primary-soft text-text-primary" : "border-line text-text-secondary"
                    )}
                  >
                    {item === "" ? makeupDefault : item === "직접" ? "직접 입력(예: 보강은 12월 6일 토요일 같은 시간에 진행합니다.)" : item}
                  </button>
                ))}
              </div>
              {makeup === "직접" ? (
                <Input className="mt-2" aria-label="보강 안내 직접 입력" maxLength={60} value={customMakeup} onChange={(e) => setCustomMakeup(e.target.value)} placeholder="보강은 12월 6일 토요일 같은 시간에 진행합니다." />
              ) : null}
            </div>
          ) : null}

          <KakaoPreview
            code={previewCode}
            values={preview}
            caption={
              chosenClasses[0]
                ? `${chosenClasses[0].name} 학부모가 받을 카카오톡${chosenClasses.length > 1 ? " (반마다 반 이름·시간이 들어가요)" : ""}`
                : "학부모가 받을 카카오톡"
            }
          />
          {send.error instanceof Error ? <Notice tone="danger">{send.error.message}</Notice> : null}
          <Button size="lg" className="w-full" disabled={!ready || send.isPending} onClick={() => setConfirming(true)}>
            <CalendarX2 size={18} /> {chosenClasses.length}개 반 학부모에게 알리기
          </Button>
        </div>
      </Sheet>
      <ConfirmSheet
        open={open && confirming}
        title={`${chosenClasses.length}개 반 ${typeLabel} 공지를 보낼까요?`}
        description={`${chosenClasses.map((item) => item.name).join(", ")} · 재원생 ${recipients}명의 학부모에게 가요(형제는 한 번).`}
        confirmLabel="보내기"
        busy={send.isPending}
        onClose={() => setConfirming(false)}
        onConfirm={() => send.mutate()}
      />
    </>
  );
}
