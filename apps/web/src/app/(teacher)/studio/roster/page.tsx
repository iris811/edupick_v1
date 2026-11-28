"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Phone, Search, UserPlus, UsersRound } from "lucide-react";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { StatusBadge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmSheet, Notice, SegmentedTabs, Sheet } from "@/components/ui/Feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { FilterChip } from "@/components/ui/FilterChip";
import { ClassFilter } from "@/components/teacher/ClassFilter";
import { EmptyState, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { currentMonth, formatPhone, monthLabel, type RosterStatus, type RosterStudent, type SeatSlot, type StudioAcademy, won } from "@/lib/studio";

interface CreateResult {
  created: number;
  failed: Array<{ row: number; name: string; reason: string }>;
}

interface StudentInput {
  name: string;
  parentPhone: string;
  parentName?: string;
  monthlyFee?: number;
  classId?: string;
  startDate?: string;
}

const START_DATE_HINT = "이번 달 중간에 시작했다면 넣어 주세요. 첫 달 수강료를 남은 날만큼 계산해요.";

const statusLabel: Record<RosterStatus, string> = { ACTIVE: "재원", PAUSED: "휴원", LEFT: "퇴원" };

const toFee = (value: string) => {
  const fee = Number(value.replace(/[^\d]/g, ""));
  return fee > 0 ? fee : undefined;
};

/** 엑셀/구글시트에서 복사한 행: 이름, 연락처, 학부모명(선택), 수강료(선택) */
function parsePasted(text: string, classId?: string): StudentInput[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/\t|,/).map((cell) => cell.trim()))
    .filter((cells) => cells[0] && cells[1] && !/이름|원생/.test(cells[0]))
    .map(([name, parentPhone, parentName, fee]) => ({
      name,
      parentPhone,
      parentName: parentName || undefined,
      monthlyFee: fee ? toFee(fee) : undefined,
      classId,
    }));
}

function ClassSelect({ academy, value, onChange, emptyLabel }: { academy: StudioAcademy; value: string; onChange: (v: string) => void; emptyLabel: string }) {
  if (academy.classes.length === 0) return null;
  return (
    <Field label="반" optional>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{emptyLabel}</option>
        {academy.classes.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name} · {won(item.monthlyFee)}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** 원생 추가 시트: 한 명씩 / 엑셀 붙여넣기 */
function AddStudentsSheet({ academy, open, onClose, onCreated }: { academy: StudioAcademy; open: boolean; onClose: () => void; onCreated: (result: CreateResult) => void }) {
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [form, setForm] = useState({ name: "", parentPhone: "", parentName: "", monthlyFee: "", classId: "", startDate: "" });
  const [pasted, setPasted] = useState("");
  const [bulkClassId, setBulkClassId] = useState("");
  const rows = useMemo(() => parsePasted(pasted, bulkClassId || undefined), [pasted, bulkClassId]);

  const create = useMutation({
    mutationFn: (students: StudentInput[]) =>
      api.post<CreateResult>(`/studio/academies/${academy.id}/students/bulk`, { students }),
    onSuccess: (data) => {
      onCreated(data);
      if (data.failed.length === 0) {
        setForm({ name: "", parentPhone: "", parentName: "", monthlyFee: "", classId: form.classId, startDate: "" });
        setPasted("");
        onClose();
      }
    },
  });

  return (
    <Sheet open={open} onClose={onClose} title="원생 추가">
      <SegmentedTabs
        ariaLabel="추가 방법"
        value={mode}
        onChange={setMode}
        items={[
          { value: "single", label: "한 명씩" },
          { value: "bulk", label: "엑셀 붙여넣기" },
        ]}
      />
      <div className="mt-5 space-y-4">
        {mode === "single" ? (
          <>
            <Field label="원생 이름">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="학부모 휴대폰" hint="수강료 안내와 공지가 이 번호로 가요.">
              <Input inputMode="tel" placeholder="010-0000-0000" value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} />
            </Field>
            <Field label="학부모 이름" optional>
              <Input value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} />
            </Field>
            <ClassSelect academy={academy} value={form.classId} onChange={(classId) => setForm({ ...form, classId })} emptyLabel="반 없음" />
            <Field label="월 수강료" optional={Boolean(form.classId)} hint={form.classId ? "비우면 반 수강료로 청구해요." : "청구서에 이 금액이 들어가요."}>
              <Input inputMode="numeric" placeholder="예: 180000" value={form.monthlyFee} onChange={(e) => setForm({ ...form, monthlyFee: e.target.value })} />
            </Field>
            <Field label="수업 시작일" optional hint={START_DATE_HINT}>
              <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </Field>
            <Button
              size="lg"
              className="w-full"
              disabled={!form.name.trim() || !form.parentPhone.trim() || create.isPending}
              onClick={() =>
                create.mutate([
                  {
                    name: form.name.trim(),
                    parentPhone: form.parentPhone,
                    parentName: form.parentName.trim() || undefined,
                    monthlyFee: toFee(form.monthlyFee),
                    classId: form.classId || undefined,
                    startDate: form.startDate || undefined,
                  },
                ])
              }
            >
              {create.isPending ? "등록 중…" : "등록하기"}
            </Button>
          </>
        ) : (
          <>
            <p className="rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-text-secondary">
              엑셀이나 구글시트에서 <b className="text-text-primary">이름 · 학부모 휴대폰 · 학부모 이름 · 월 수강료</b> 순서의 열을 복사해 붙여넣으세요. 학부모 이름과 수강료는 비워도 돼요.
            </p>
            <Field label="붙여넣기">
              <Textarea
                className="min-h-40 font-mono text-sm"
                placeholder={"김하린\t010-1111-2222\t김지은\t180000\n이서연\t010-3333-4444"}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
              />
            </Field>
            <ClassSelect academy={academy} value={bulkClassId} onChange={setBulkClassId} emptyLabel="반 지정 안 함" />
            <Button size="lg" className="w-full" disabled={rows.length === 0 || create.isPending} onClick={() => create.mutate(rows)}>
              {create.isPending ? "등록 중…" : rows.length > 0 ? `${rows.length}명 등록하기` : "명단을 붙여넣어 주세요"}
            </Button>
          </>
        )}
        {create.error instanceof Error ? <Notice tone="danger">{create.error.message}</Notice> : null}
      </div>
    </Sheet>
  );
}

/** 원생 정보 수정 시트: 정보, 상태, 삭제 */
type SeatHint = { classId: string; label: string; openSeats: number; waitingCount: number };

/** 학부모 차량 알림 링크(누르면 만들고 복사). 차량을 타는 원생의 학부모에게 카카오톡 대화방 등으로 보내면 된다 */
function ShuttleLinkRow({ studentId }: { studentId: string }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  return (
    <div className="flex items-center gap-2 rounded-xl bg-surface-muted px-4 py-2.5 text-sm text-text-secondary">
      <span className="min-w-0 flex-1">
        차량 알림 링크{subscribed === null ? "" : subscribed ? " · 학부모가 알림 받는 중" : " · 아직 알림 안 켬"}
      </span>
      <Button
        size="sm"
        variant="secondary"
        onClick={async () => {
          try {
            const link = await api.get<{ url: string; subscribed: boolean }>(`/studio/students/${studentId}/shuttle-link`);
            setSubscribed(link.subscribed);
            await navigator.clipboard.writeText(link.url);
            setState("copied");
          } catch {
            setState("error");
          }
        }}
      >
        {state === "copied" ? "복사했어요" : state === "error" ? "다시 시도" : "링크 복사"}
      </Button>
    </div>
  );
}

function EditStudentSheet({
  academy,
  student,
  onClose,
  onChanged,
  onSeatOpened,
}: {
  academy: StudioAcademy;
  student: RosterStudent;
  onClose: () => void;
  onChanged: () => void;
  onSeatOpened: (hint: SeatHint) => void;
}) {
  const [form, setForm] = useState({
    name: student.name,
    parentPhone: formatPhone(student.parentPhone),
    parentName: student.parentName ?? "",
    classId: student.classId ?? "",
    monthlyFee: student.monthlyFee ? String(student.monthlyFee) : "",
    memo: student.memo ?? "",
    status: student.status,
    startDate: student.startDate ? student.startDate.slice(0, 10) : "",
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const month = currentMonth();
  const attendance = useQuery({
    queryKey: ["studio-student-attendance", student.id, month],
    queryFn: () =>
      api.get<{ present: number; late: number; absent: number; absentDates: string[]; cancelledDates: string[] }>(`/studio/students/${student.id}/attendance`, { month }),
  });

  const save = useMutation({
    mutationFn: () =>
      api.patch(`/studio/students/${student.id}`, {
        name: form.name.trim(),
        parentPhone: form.parentPhone,
        parentName: form.parentName.trim(),
        classId: form.classId || null,
        monthlyFee: toFee(form.monthlyFee) ?? null,
        memo: form.memo,
        status: form.status,
        startDate: form.startDate || null,
      }),
    onSuccess: async () => {
      onChanged();
      onClose();
      // 재원생이 휴원·퇴원하면 그 타임에 빈자리가 생긴다 → 대기자가 있으면 바로 알릴지 제안
      if (student.status === "ACTIVE" && form.status !== "ACTIVE" && student.classId) {
        try {
          const slots = await api.get<SeatSlot[]>(`/studio/academies/${academy.id}/slots`);
          const slot = slots.find((item) => item.classId === student.classId);
          if (slot && slot.openSeats > 0 && slot.waitingCount > 0 && !slot.offer) {
            onSeatOpened({ classId: slot.classId, label: slot.label, openSeats: slot.openSeats, waitingCount: slot.waitingCount });
          }
        } catch {
          // 제안은 못 보여 줘도 저장은 끝났다
        }
      }
    },
  });
  const remove = useMutation({
    mutationFn: () => api.delete<{ result: "deleted" | "archived" }>(`/studio/students/${student.id}`),
    onSuccess: () => {
      onChanged();
      onClose();
    },
  });

  return (
    <>
      <Sheet open onClose={onClose} title={`${student.name} 정보`}>
        <div className="space-y-4">
          <ShuttleLinkRow studentId={student.id} />
          {attendance.data ? (
            <div className="rounded-xl bg-surface-muted px-4 py-3 text-sm text-text-secondary">
              {monthLabel(month)} 출결 · 출석 <b className="text-success">{attendance.data.present}</b> · 지각{" "}
              <b className="text-warning">{attendance.data.late}</b> · 결석 <b className="text-danger">{attendance.data.absent}</b>
              {attendance.data.absentDates.length ? (
                <span className="mt-0.5 block text-xs text-text-tertiary">
                  결석한 날: {attendance.data.absentDates.map((date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`).join(", ")}
                </span>
              ) : null}
              {attendance.data.cancelledDates?.length ? (
                <span className="mt-0.5 block text-xs text-text-tertiary">
                  반 휴강 {attendance.data.cancelledDates.length}회: {attendance.data.cancelledDates.map((date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`).join(", ")}
                </span>
              ) : null}
            </div>
          ) : null}
          <Field label="상태">
            <SegmentedTabs<RosterStatus>
              ariaLabel="원생 상태"
              value={form.status}
              onChange={(status) => setForm({ ...form, status })}
              items={[
                { value: "ACTIVE", label: "재원" },
                { value: "PAUSED", label: "휴원" },
                { value: "LEFT", label: "퇴원" },
              ]}
            />
          </Field>
          <Field label="원생 이름">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="학부모 휴대폰">
            <Input inputMode="tel" value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} />
          </Field>
          <Field label="학부모 이름" optional>
            <Input value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} />
          </Field>
          <ClassSelect academy={academy} value={form.classId} onChange={(classId) => setForm({ ...form, classId })} emptyLabel="반 없음" />
          <Field label="월 수강료" optional={Boolean(form.classId)} hint={form.classId ? "비우면 반 수강료로 청구해요." : undefined}>
            <Input inputMode="numeric" value={form.monthlyFee} onChange={(e) => setForm({ ...form, monthlyFee: e.target.value })} />
          </Field>
          <Field label="수업 시작일" optional hint={START_DATE_HINT}>
            <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          </Field>
          <Field label="메모" optional>
            <Textarea className="min-h-20" value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} />
          </Field>
          {save.error instanceof Error ? <Notice tone="danger">{save.error.message}</Notice> : null}
          <Button size="lg" className="w-full" disabled={!form.name.trim() || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "저장 중…" : "저장하기"}
          </Button>
          <Button variant="ghost" className="w-full text-danger" onClick={() => setConfirmDelete(true)}>
            원생 삭제
          </Button>
        </div>
      </Sheet>
      <ConfirmSheet
        open={confirmDelete}
        tone="danger"
        title={`${student.name} 원생을 삭제할까요?`}
        description="청구 이력이 있으면 지우지 않고 ‘퇴원’으로 바꿔 기록을 남겨요."
        confirmLabel="삭제"
        busy={remove.isPending}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

function RosterBoard({ academy }: { academy: StudioAcademy }) {
  const queryClient = useQueryClient();
  const queryKey = ["studio-students", academy.id];
  const students = useQuery({
    queryKey,
    queryFn: () => api.get<RosterStudent[]>(`/studio/academies/${academy.id}/students`),
  });

  const [filter, setFilter] = useState<RosterStatus | "ALL">("ACTIVE");
  const [keyword, setKeyword] = useState("");
  const [classFilter, setClassFilter] = useState("ALL");
  const [seatHint, setSeatHint] = useState<SeatHint | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<RosterStudent | null>(null);
  const [result, setResult] = useState<CreateResult | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
    void queryClient.invalidateQueries({ queryKey: ["studio-invoices", academy.id] });
  };

  const all = students.data ?? [];
  const counts = all.reduce<Record<string, number>>((acc, student) => {
    acc[student.status] = (acc[student.status] ?? 0) + 1;
    return acc;
  }, {});
  const query = keyword.trim();
  const byStatus = all.filter((student) => filter === "ALL" || student.status === filter);
  const list = byStatus
    .filter((student) => classFilter === "ALL" || (classFilter === "NONE" ? !student.classId : student.classId === classFilter))
    .filter((student) => !query || student.name.includes(query) || student.parentPhone.includes(query.replace(/[^\d]/g, "") || "␀") || (student.parentName ?? "").includes(query));

  return (
    <>
      {seatHint ? (
        <Notice tone="info" className="mt-4" onClose={() => setSeatHint(null)}>
          <b>{seatHint.label}에 빈자리 {seatHint.openSeats}</b> · 대기 {seatHint.waitingCount}명이 있어요.
          <ButtonLink href={`/studio/waitlist?class=${seatHint.classId}`} size="sm" className="mt-2 w-full">
            대기자에게 빈자리 알리기
          </ButtonLink>
        </Notice>
      ) : null}
      {result ? (
        <Notice tone={result.failed.length ? "warning" : "success"} className="mt-4" onClose={() => setResult(null)}>
          {result.created}명을 등록했어요.
          {result.failed.length > 0 ? (
            <ul className="mt-1 space-y-0.5">
              {result.failed.map((item) => (
                <li key={`${item.row}-${item.name}`}>
                  {item.row}행 {item.name}: {item.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </Notice>
      ) : null}

      {all.length > 8 ? (
        <div className="relative mt-4">
          <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
          <Input className="pl-11" placeholder="이름이나 휴대폰 번호로 찾기" value={keyword} onChange={(e) => setKeyword(e.target.value)} aria-label="원생 찾기" />
        </div>
      ) : null}

      {academy.classes.length > 0 ? (
        <ClassFilter
          className="mt-3"
          value={classFilter}
          onChange={setClassFilter}
          title="원생 볼 반 고르기"
          options={[
            { value: "ALL", label: "전체", count: byStatus.length },
            ...academy.classes.map((item) => ({ value: item.id, label: item.name, count: byStatus.filter((s) => s.classId === item.id).length })),
            ...(byStatus.some((s) => !s.classId) ? [{ value: "NONE", label: "반 없음", count: byStatus.filter((s) => !s.classId).length }] : []),
          ]}
        />
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {(["ACTIVE", "PAUSED", "LEFT", "ALL"] as const).map((key) => (
          <FilterChip key={key} selected={filter === key} onClick={() => setFilter(key)}>
            {key === "ALL" ? "전체" : statusLabel[key]}
            <span className="tabular-nums opacity-70">{key === "ALL" ? all.length : counts[key] ?? 0}</span>
          </FilterChip>
        ))}
      </div>

      <div className="mt-3">
        {students.isLoading ? <Skeleton className="h-48" /> : null}
        {!students.isLoading && all.length === 0 ? (
          <EmptyState
            icon={<UsersRound size={22} />}
            title="아직 등록된 원생이 없어요"
            description="이름과 학부모 휴대폰만 있으면 돼요. 쓰던 엑셀 명단을 붙여넣어도 돼요."
            action={<Button onClick={() => setAdding(true)}>원생 추가하기</Button>}
          />
        ) : null}
        {!students.isLoading && all.length > 0 && list.length === 0 ? (
          <p className="py-10 text-center text-sm text-text-tertiary">해당하는 원생이 없어요.</p>
        ) : null}
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
          {list.map((student) => (
            <li key={student.id} className="flex items-center">
              <button
                type="button"
                onClick={() => setEditing(student)}
                className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-surface-muted"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[15px] font-semibold text-text-primary">{student.name}</span>
                    {student.status !== "ACTIVE" ? <StatusBadge>{statusLabel[student.status]}</StatusBadge> : null}
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-text-secondary">
                    {student.class?.name ?? "반 없음"} ·{" "}
                    {student.effectiveFee == null ? <span className="font-medium text-warning">수강료 없음</span> : `월 ${won(student.effectiveFee)}`}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-text-tertiary">
                    {student.parentName ? `${student.parentName} · ` : ""}
                    {formatPhone(student.parentPhone)}
                  </span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-text-tertiary" />
              </button>
              <a
                href={`tel:${student.parentPhone}`}
                aria-label={`${student.name} 학부모에게 전화`}
                className="mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-black/5"
              >
                <Phone size={18} />
              </a>
            </li>
          ))}
        </ul>
      </div>

      {all.length > 0 ? (
        <>
          <div className="h-24" aria-hidden="true" />
          <StickyActionBar>
            <Button size="lg" className="w-full" onClick={() => setAdding(true)}>
              <UserPlus size={18} /> 원생 추가
            </Button>
          </StickyActionBar>
        </>
      ) : null}

      <AddStudentsSheet
        academy={academy}
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(data) => {
          setResult(data);
          refresh();
        }}
      />
      {editing ? (
        <EditStudentSheet
          key={editing.id}
          academy={academy}
          student={editing}
          onClose={() => setEditing(null)}
          onChanged={refresh}
          onSeatOpened={setSeatHint}
        />
      ) : null}
    </>
  );
}

export default function StudioRosterPage() {
  return (
    <StudioPageShell title="원생" description="학부모는 가입하지 않아도 돼요. 휴대폰 번호로 안내가 가요.">
      {(academy) => <RosterBoard key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}
