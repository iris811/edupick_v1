"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CalendarCheck, CalendarX2, CheckCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { ConfirmSheet, Notice } from "@/components/ui/Feedback";
import { ClassFilter, type ClassFilterOption } from "@/components/teacher/ClassFilter";
import { KakaoPreview } from "@/components/teacher/KakaoPreview";
import { EmptyState, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import {
  type AttendanceDay,
  type AttendanceStatus,
  type ClassChangeDay,
  dateLabel,
  shiftDate,
  type StudioAcademy,
  todayKst,
} from "@/lib/studio";
import { cn } from "@/lib/utils";

const OPTIONS: Array<{ value: AttendanceStatus; label: string; on: string }> = [
  { value: "PRESENT", label: "출석", on: "bg-success text-white" },
  { value: "LATE", label: "지각", on: "bg-warning text-white" },
  { value: "ABSENT", label: "결석", on: "bg-danger text-white" },
];

function AttendanceBoard({ academy }: { academy: StudioAcademy }) {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(todayKst());
  const [classId, setClassId] = useState<string>("ALL");
  const [confirmNotify, setConfirmNotify] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "warning" | "danger"; text: string } | null>(null);
  const queryKey = ["studio-attendance", academy.id, date];

  const day = useQuery({
    queryKey,
    queryFn: () => api.get<AttendanceDay>(`/studio/academies/${academy.id}/attendance`, { date }),
  });

  const save = useMutation({
    mutationFn: (records: Array<{ studentId: string; status: AttendanceStatus | null }>) =>
      api.put<AttendanceDay>(`/studio/academies/${academy.id}/attendance`, { date, records }),
    onSuccess: (data) => queryClient.setQueryData(queryKey, data),
    onError: (error) => setResult({ tone: "danger", text: error instanceof Error ? error.message : "저장하지 못했어요." }),
  });

  const notify = useMutation({
    mutationFn: (studentIds: string[]) =>
      api.post<{ sent: number; failed: Array<{ name: string; reason: string }>; skipped: Array<{ name: string }> }>(
        `/studio/academies/${academy.id}/attendance/notify-absence`,
        { date, studentIds }
      ),
    onSuccess: (data) => {
      const parts = [`결석 알림을 ${data.sent}명에게 보냈어요`];
      if (data.failed.length) parts.push(`보내지 못함: ${data.failed.map((item) => `${item.name}(${item.reason})`).join(", ")}`);
      setResult({ tone: data.failed.length ? "warning" : "success", text: parts.join(" · ") });
      setConfirmNotify(false);
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      setConfirmNotify(false);
      setResult({ tone: "danger", text: error instanceof Error ? error.message : "보내지 못했어요." });
    },
  });

  // 반 고르기: 이날 수업이 있는 반을 시간순으로 위에, 나머지는 아래에
  const meeting = useQuery({
    queryKey: ["studio-class-change-day", academy.id, date],
    queryFn: () => api.get<ClassChangeDay>(`/studio/academies/${academy.id}/class-changes/day`, { date }),
  });
  const allRows = day.data?.rows ?? [];
  const countOf = (id: string) => allRows.filter((row) => (id === "NONE" ? !row.student.classId : row.student.classId === id)).length;
  const meetingIds = new Map((meeting.data?.classes ?? []).map((item) => [item.classId, item.startTime]));
  const classOptions: ClassFilterOption[] = [
    { value: "ALL", label: "전체", count: allRows.length },
    ...[...academy.classes]
      .sort((a, b) => {
        const ta = meetingIds.get(a.id);
        const tb = meetingIds.get(b.id);
        if (ta && tb) return ta.localeCompare(tb);
        if (ta) return -1;
        if (tb) return 1;
        // 나머지는 학원이 만든 순서 그대로
        return academy.classes.indexOf(a) - academy.classes.indexOf(b);
      })
      .map((item) => ({
        value: item.id,
        label: item.name,
        count: countOf(item.id),
        hint: meetingIds.get(item.id) ? `${meetingIds.get(item.id)} 수업` : undefined,
        highlight: meetingIds.has(item.id),
      })),
    ...(countOf("NONE") > 0 ? [{ value: "NONE", label: "반 없음", count: countOf("NONE") }] : []),
  ];
  const rows = (day.data?.rows ?? []).filter((row) => classId === "ALL" || (classId === "NONE" ? !row.student.classId : row.student.classId === classId));
  const unchecked = rows.filter((row) => !row.status && !row.cancelled);
  const absentToNotify = rows.filter((row) => row.status === "ABSENT" && !row.notifiedAt && !row.cancelled);
  const cancelledClassNames = [
    ...new Set((day.data?.rows ?? []).filter((row) => row.cancelled).map((row) => row.student.class?.name ?? "")),
  ].filter(Boolean);
  const summary = day.data?.summary;
  const isToday = date === todayKst();

  const setStatus = (studentId: string, current: AttendanceStatus | null, next: AttendanceStatus) =>
    save.mutate([{ studentId, status: current === next ? null : next }]);

  return (
    <>
      {/* PC: 왼쪽에 날짜·요약·반 고르기(따라 내려옴), 오른쪽에 원생 목록(두 줄) */}
      <div className="lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className="lg:sticky lg:top-4">
      <div className="mt-4 flex items-center justify-between">
        <IconButton aria-label="이전 날" onClick={() => { setDate(shiftDate(date, -1)); setResult(null); }}>
          <ChevronLeft size={20} />
        </IconButton>
        <div className="text-center">
          <p className="text-base font-bold text-text-primary">{dateLabel(date)}</p>
          {!isToday ? (
            <button type="button" className="min-h-8 text-xs font-medium text-primary" onClick={() => setDate(todayKst())}>
              오늘로
            </button>
          ) : (
            <p className="text-xs text-text-tertiary">오늘</p>
          )}
        </div>
        <IconButton aria-label="다음 날" onClick={() => { setDate(shiftDate(date, 1)); setResult(null); }}>
          <ChevronRight size={20} />
        </IconButton>
      </div>

      {summary ? (
        <div className="mt-2 grid grid-cols-4 gap-2 text-center lg:grid-cols-2">
          {[
            ["출석", summary.present, "text-success"],
            ["지각", summary.late, "text-warning"],
            ["결석", summary.absent, "text-danger"],
            ["미체크", summary.unchecked, "text-text-tertiary"],
          ].map(([label, value, color]) => (
            <div key={label as string} className="rounded-xl bg-surface py-2 shadow-card">
              <p className={cn("text-lg font-bold tabular-nums", color as string)}>{value as number}</p>
              <p className="text-xs text-text-secondary">{label as string}</p>
            </div>
          ))}
        </div>
      ) : null}

      {cancelledClassNames.length > 0 ? (
        <Notice tone="info" className="mt-3 py-2">
          휴강: {cancelledClassNames.join(", ")} · 출결 체크와 결석 알림에서 빠져요
        </Notice>
      ) : null}
      <div className="mt-2 flex justify-end lg:justify-start">
        <ButtonLink href={`/studio/notice?change=1&date=${date}`} variant="ghost" size="sm" className="text-primary">
          <CalendarX2 size={16} /> 이날 휴강·수업 변경 알리기
        </ButtonLink>
      </div>

      {academy.classes.length > 0 ? <ClassFilter className="mt-2" value={classId} onChange={setClassId} options={classOptions} title="출결 볼 반 고르기" /> : null}

      </div>
      <div className="lg:pt-1">
      {result ? (
        <Notice tone={result.tone} className="mt-3" onClose={() => setResult(null)}>
          {result.text}
        </Notice>
      ) : null}

      <div className="mt-3">
        {day.isLoading ? <Skeleton className="h-48" /> : null}
        {!day.isLoading && (day.data?.rows.length ?? 0) === 0 ? (
          <EmptyState
            icon={<CalendarCheck size={22} />}
            title="출결을 체크할 원생이 없어요"
            description="원생을 등록하면 날짜별로 출석·지각·결석을 체크할 수 있어요."
            action={<ButtonLink href="/studio/roster">원생 등록하기</ButtonLink>}
          />
        ) : null}
        {rows.length > 0 ? (
          <>
            {unchecked.length > 0 ? (
              <div className="mb-2 flex justify-end">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={save.isPending}
                  onClick={() => save.mutate(unchecked.map((row) => ({ studentId: row.student.id, status: "PRESENT" as const })))}
                >
                  <CheckCheck size={16} /> 미체크 {unchecked.length}명 모두 출석
                </Button>
              </div>
            ) : null}
            {/* 넓은 화면은 두 줄. 원생 수가 홀수여도 마지막 원생은 왼쪽 칸 한 칸만 쓴다(오른쪽은 비움) */}
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card xl:grid xl:grid-cols-2 xl:divide-y-0">
              {rows.map((row) => (
                <li
                  key={row.student.id}
                  className="flex items-center gap-2 px-4 py-3 xl:border-b xl:border-line xl:odd:border-r xl:last:border-b-0 xl:[&:nth-last-child(2):nth-child(odd)]:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-text-primary">{row.student.name}</p>
                    <p className="truncate text-xs text-text-tertiary">
                      {row.student.class?.name ?? "반 없음"}
                      {row.status === "ABSENT" ? (row.notifiedAt ? " · 결석 알림 보냄" : " · 알림 안 보냄") : ""}
                    </p>
                  </div>
                  {row.cancelled ? (
                    <span className="shrink-0 rounded-lg bg-background px-3 py-2 text-sm font-semibold text-text-tertiary">휴강</span>
                  ) : (
                  <div role="group" aria-label={`${row.student.name} 출결`} className="flex shrink-0 gap-1 rounded-xl bg-background p-1">
                    {OPTIONS.map((option) => {
                      const selected = row.status === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={selected}
                          aria-label={`${row.student.name} ${option.label}`}
                          disabled={save.isPending}
                          onClick={() => setStatus(row.student.id, row.status, option.value)}
                          className={cn(
                            "h-10 min-w-12 rounded-lg px-2 text-sm font-semibold",
                            selected ? option.on : "text-text-secondary hover:bg-surface"
                          )}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-2 px-1 text-xs text-text-tertiary">한 번 더 누르면 체크가 풀려요. 저장은 누를 때마다 바로 돼요.</p>
          </>
        ) : null}
      </div>

      </div>
      </div>

      {absentToNotify.length > 0 ? (
        <>
          <div className="h-24" aria-hidden="true" />
          <StickyActionBar>
            <Button size="lg" className="w-full" disabled={notify.isPending} onClick={() => setConfirmNotify(true)}>
              <BellRing size={18} /> 결석 {absentToNotify.length}명 학부모에게 알리기
            </Button>
          </StickyActionBar>
        </>
      ) : null}

      <ConfirmSheet
        open={confirmNotify}
        title={`결석 ${absentToNotify.length}명의 학부모에게 알릴까요?`}
        description={
          <>
            {absentToNotify.map((row) => row.student.name).join(", ")} 학생의 학부모에게 결석 안내를 보내요.
            {absentToNotify[0] ? (
              <KakaoPreview
                className="mt-3"
                code="ABSENCE"
                values={{ 학원명: academy.name, 원생명: absentToNotify[0].student.name, 날짜: dateLabel(date).split(" (")[0] }}
                caption={`예: ${absentToNotify[0].student.name} 학부모가 받을 카카오톡`}
              />
            ) : null}
          </>
        }
        confirmLabel="보내기"
        busy={notify.isPending}
        onClose={() => setConfirmNotify(false)}
        onConfirm={() => notify.mutate(absentToNotify.map((row) => row.student.id))}
      />
    </>
  );
}

export default function StudioAttendancePage() {
  return (
    <StudioPageShell title="출결" description="출석·지각·결석을 체크하고, 결석은 학부모에게 알려요.">
      {(academy) => <AttendanceBoard key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}

