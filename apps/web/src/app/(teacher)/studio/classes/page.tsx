"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronRight, ClipboardList, Plus, X } from "lucide-react";
import { LoginRequiredCard } from "@/components/auth/LoginRequiredCard";
import { SwitchToTeacherCard } from "@/components/teacher/SwitchToTeacherCard";
import { type BadgeTone, StatusBadge } from "@/components/ui/Badge";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { Notice, SegmentedTabs, Sheet } from "@/components/ui/Feedback";
import { Field, Input, Select } from "@/components/ui/Field";
import { FilterChip } from "@/components/ui/FilterChip";
import { EmptyState, PageHeader, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { isOperatorRole } from "@/lib/role-ui";
import { useProtectedPage } from "@/lib/use-protected-page";

interface OwnedAcademy {
  id: string;
  name: string;
}

type Day = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
type ClassStatus = "OPEN" | "FULL" | "CLOSED";

interface MyClassItem {
  id: string;
  academyId: string;
  name: string;
  subject: string;
  ageGroup: string | null;
  monthlyFee: number;
  maxStudents: number;
  currentStudents: number;
  status: ClassStatus;
  academy: { id: string; name: string };
  schedules: Array<{ id: string; dayOfWeek: Day; startTime: string; endTime: string }>;
}

interface ScheduleForm {
  dayOfWeek: Day;
  startTime: string;
  endTime: string;
}

interface ClassFormState {
  academyId: string;
  name: string;
  subject: string;
  ageGroup: string;
  maxStudents: string;
  monthlyFee: string;
  status: ClassStatus;
  schedules: ScheduleForm[];
}

const days: Day[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const dayLabel: Record<Day, string> = { MON: "월", TUE: "화", WED: "수", THU: "목", FRI: "금", SAT: "토", SUN: "일" };
const statusMeta: Record<ClassStatus, { label: string; tone: BadgeTone }> = {
  OPEN: { label: "모집 중", tone: "success" },
  FULL: { label: "정원 마감", tone: "warning" },
  CLOSED: { label: "운영 종료", tone: "neutral" },
};

const newSchedule = (): ScheduleForm => ({ dayOfWeek: "MON", startTime: "15:00", endTime: "16:00" });
const emptyForm = (academyId: string): ClassFormState => ({
  academyId,
  name: "",
  subject: "",
  ageGroup: "",
  maxStudents: "12",
  monthlyFee: "",
  status: "OPEN",
  schedules: [newSchedule()],
});

const toForm = (item: MyClassItem): ClassFormState => ({
  academyId: item.academyId,
  name: item.name,
  subject: item.subject,
  ageGroup: item.ageGroup ?? "",
  maxStudents: String(item.maxStudents),
  monthlyFee: String(item.monthlyFee),
  status: item.status,
  schedules: item.schedules.length
    ? item.schedules.map(({ dayOfWeek, startTime, endTime }) => ({ dayOfWeek, startTime, endTime }))
    : [newSchedule()],
});

const formatSchedule = (schedules: MyClassItem["schedules"]) =>
  schedules.length === 0
    ? "시간표 없음"
    : schedules.map((s) => `${dayLabel[s.dayOfWeek]} ${s.startTime}~${s.endTime}`).join(", ");

const toNumber = (value: string) => Number(value.replace(/[^\d]/g, ""));

function ClassForm({
  academies,
  editing,
  onDone,
}: {
  academies: OwnedAcademy[];
  editing: MyClassItem | null;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ClassFormState>(editing ? toForm(editing) : emptyForm(academies[0]?.id ?? ""));
  const set = (patch: Partial<ClassFormState>) => setForm((current) => ({ ...current, ...patch }));
  const setSchedule = (index: number, patch: Partial<ScheduleForm>) =>
    set({ schedules: form.schedules.map((s, i) => (i === index ? { ...s, ...patch } : s)) });

  const canSubmit =
    form.academyId &&
    form.name.trim() &&
    form.subject.trim() &&
    toNumber(form.maxStudents) > 0 &&
    toNumber(form.monthlyFee) > 0 &&
    form.schedules.some((s) => s.startTime && s.endTime);

  const submit = useMutation({
    mutationFn: () => {
      const payload = {
        name: form.name.trim(),
        subject: form.subject.trim(),
        ageGroup: form.ageGroup.trim() || undefined,
        maxStudents: toNumber(form.maxStudents),
        monthlyFee: toNumber(form.monthlyFee),
        schedules: form.schedules.filter((s) => s.startTime && s.endTime),
      };
      return editing
        ? api.patch<MyClassItem>(`/classes/${editing.id}`, { ...payload, status: form.status })
        : api.post<MyClassItem>("/classes", { academyId: form.academyId, ...payload });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["my-classes"] });
      void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      onDone();
    },
  });

  return (
    <div className="space-y-4">
      {!editing && academies.length > 1 ? (
        <Field label="학원">
          <Select value={form.academyId} onChange={(e) => set({ academyId: e.target.value })}>
            {academies.map((academy) => (
              <option key={academy.id} value={academy.id}>
                {academy.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {editing ? (
        <Field label="운영 상태">
          <SegmentedTabs<ClassStatus>
            ariaLabel="운영 상태"
            value={form.status}
            onChange={(status) => set({ status })}
            items={(["OPEN", "FULL", "CLOSED"] as const).map((value) => ({ value, label: statusMeta[value].label }))}
          />
        </Field>
      ) : null}
      <Field label="반 이름">
        <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="예: 초등 피아노 기초반" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="과목">
          <Input value={form.subject} onChange={(e) => set({ subject: e.target.value })} placeholder="피아노" />
        </Field>
        <Field label="대상" optional>
          <Input value={form.ageGroup} onChange={(e) => set({ ageGroup: e.target.value })} placeholder="초등 3~4학년" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="월 수강료">
          <Input inputMode="numeric" value={form.monthlyFee} onChange={(e) => set({ monthlyFee: e.target.value })} placeholder="180000" />
        </Field>
        <Field label="정원" hint="한 타임 최대 인원. 대기자 빈자리 계산에 써요.">
          <Input inputMode="numeric" value={form.maxStudents} onChange={(e) => set({ maxStudents: e.target.value })} />
        </Field>
      </div>

      <div>
        <p className="mb-1.5 text-sm font-medium text-text-secondary">시간표</p>
        <div className="space-y-2">
          {form.schedules.map((schedule, index) => (
            <div key={index} className="rounded-xl bg-surface-muted p-3">
              <div className="flex items-center gap-2">
                <Select
                  aria-label="요일"
                  value={schedule.dayOfWeek}
                  onChange={(e) => setSchedule(index, { dayOfWeek: e.target.value as Day })}
                >
                  {days.map((day) => (
                    <option key={day} value={day}>
                      {dayLabel[day]}요일
                    </option>
                  ))}
                </Select>
                {form.schedules.length > 1 ? (
                  <IconButton
                    aria-label={`시간표 ${index + 1} 삭제`}
                    onClick={() => set({ schedules: form.schedules.filter((_, i) => i !== index) })}
                  >
                    <X size={18} />
                  </IconButton>
                ) : null}
              </div>
              <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <Input type="time" aria-label="시작 시간" value={schedule.startTime} onChange={(e) => setSchedule(index, { startTime: e.target.value })} className="px-3" />
                <span className="text-text-tertiary">~</span>
                <Input type="time" aria-label="끝 시간" value={schedule.endTime} onChange={(e) => setSchedule(index, { endTime: e.target.value })} className="px-3" />
              </div>
            </div>
          ))}
        </div>
        <Button variant="ghost" className="mt-2 w-full text-primary" onClick={() => set({ schedules: [...form.schedules, newSchedule()] })}>
          <Plus size={18} /> 시간 추가
        </Button>
      </div>

      {submit.error instanceof Error ? <Notice tone="danger">{submit.error.message}</Notice> : null}
      <Button size="lg" className="w-full" disabled={!canSubmit || submit.isPending} onClick={() => submit.mutate()}>
        {submit.isPending ? "저장 중…" : editing ? "저장하기" : "반 만들기"}
      </Button>
    </div>
  );
}

export default function StudioClassesPage() {
  const { mounted, canUseProtectedApi } = useProtectedPage();
  const user = useAuth((state) => state.user);
  const isOperator = isOperatorRole(user?.role);
  const enabled = canUseProtectedApi && isOperator;
  const [academyFilter, setAcademyFilter] = useState("ALL");
  const [editing, setEditing] = useState<MyClassItem | "new" | null>(null);

  const academies = useQuery({
    queryKey: ["my-academies"],
    queryFn: () => api.get<OwnedAcademy[]>("/academies/mine"),
    enabled,
  });
  const classes = useQuery({
    queryKey: ["my-classes", academyFilter],
    queryFn: () => api.get<MyClassItem[]>("/classes/mine", { academyId: academyFilter === "ALL" ? undefined : academyFilter }),
    enabled,
  });
  const academyList = academies.data ?? [];
  const classList = classes.data ?? [];

  let body;
  if (!mounted || (enabled && (academies.isLoading || classes.isLoading))) {
    body = <Skeleton className="mt-5 h-48" />;
  } else if (!canUseProtectedApi) {
    body = <LoginRequiredCard />;
  } else if (!isOperator) {
    body = <SwitchToTeacherCard />;
  } else if (academyList.length === 0) {
    body = (
      <EmptyState
        className="mt-5"
        icon={<Building2 size={22} />}
        title="먼저 학원을 등록해 주세요"
        action={<ButtonLink href="/studio/academies">학원 등록하기</ButtonLink>}
      />
    );
  } else {
    body = (
      <>
        {academyList.length > 1 ? (
          <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
            <FilterChip selected={academyFilter === "ALL"} onClick={() => setAcademyFilter("ALL")}>
              전체
            </FilterChip>
            {academyList.map((academy) => (
              <FilterChip key={academy.id} selected={academyFilter === academy.id} onClick={() => setAcademyFilter(academy.id)}>
                {academy.name}
              </FilterChip>
            ))}
          </div>
        ) : null}

        {classList.length === 0 ? (
          <EmptyState
            className="mt-5"
            icon={<ClipboardList size={22} />}
            title="아직 만든 반이 없어요"
            description="반은 없어도 돼요. 반을 만들면 원생을 반별로 묶고, 반 수강료로 청구할 수 있어요."
            action={<Button onClick={() => setEditing("new")}>반 만들기</Button>}
          />
        ) : (
          <ul className="mt-4 divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
            {classList.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setEditing(item)}
                  className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-muted"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[15px] font-semibold text-text-primary">{item.name}</span>
                      <StatusBadge tone={statusMeta[item.status].tone}>{statusMeta[item.status].label}</StatusBadge>
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-text-secondary">
                      {item.subject}
                      {item.ageGroup ? ` · ${item.ageGroup}` : ""} · 월 {item.monthlyFee.toLocaleString("ko-KR")}원
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-text-tertiary">
                      {formatSchedule(item.schedules)}
                      {academyList.length > 1 ? ` · ${item.academy.name}` : ""}
                    </span>
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen px-4 pb-8">
      <PageHeader
        title="반 관리"
        description="반을 만들면 원생을 반별로 묶고 반 수강료로 청구할 수 있어요."
        backHref="/studio/account"
        backLabel="계정으로"
      />
      {body}

      {enabled && academyList.length > 0 && classList.length > 0 ? (
        <>
          <div className="h-24" aria-hidden="true" />
          <StickyActionBar>
            <Button size="lg" className="w-full" onClick={() => setEditing("new")}>
              <Plus size={18} /> 반 만들기
            </Button>
          </StickyActionBar>
        </>
      ) : null}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "새 반 만들기" : "반 정보 고치기"}>
        {editing ? (
          <ClassForm
            key={editing === "new" ? "new" : editing.id}
            academies={academyList}
            editing={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </div>
  );
}
