"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Phone, Search, UserPlus, UsersRound } from "lucide-react";
import { StudioPageShell } from "@/components/teacher/StudioPageShell";
import { StatusBadge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmSheet, Notice, SegmentedTabs, Sheet } from "@/components/ui/Feedback";
import { StudentsExcelButton } from "@/components/teacher/ExcelExport";
import { type BulkChange, RosterTable } from "@/components/teacher/RosterTable";
import { PasteGrid } from "@/components/teacher/PasteGrid";
import { useIsDesktop } from "@/lib/use-media-query";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { FilterChip } from "@/components/ui/FilterChip";
import { ClassFilter } from "@/components/teacher/ClassFilter";
import { EmptyState, Skeleton, StickyActionBar } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import {
  canManage,
  currentMonth,
  formatPhone,
  monthLabel,
  parseStartDate,
  payDayLabel,
  type RosterStatus,
  type RosterStudent,
  type SeatSlot,
  studentPayDay,
  type StudioAcademy,
  todayKst,
  won,
} from "@/lib/studio";
import { planAllows } from "@/lib/plans";
import { formatPhoneInput } from "@/lib/phone";

interface CreateResult {
  created: number;
  failed: Array<{ row: number; name: string; reason: string }>;
}

interface StudentInput {
  name: string;
  parentPhone: string;
  monthlyFee?: number;
  classId?: string;
  startDate: string;
}

/** 붙여 넣은 한 줄(수업 시작일을 못 읽으면 startDate가 null) */
interface PastedRow extends Omit<StudentInput, "startDate"> {
  line: number;
  startDate: string | null;
  rawStartDate: string;
}

/** 시작일과 학원 방식으로 정해지는 납부일 안내 */
function payDayHint(academy: StudioAcademy, startDate: string) {
  if (!startDate) return "납부일과 첫 달 수강료의 기준이에요.";
  const day = studentPayDay({ payDay: null, startDate: `${startDate}T00:00:00+09:00` }, academy);
  return academy.payDayMode === "START_DAY"
    ? `납부일은 ${payDayLabel(day)}이에요(수업 시작일 기준).`
    : `첫 달은 시작일부터 계산하고, 다음 달부터 ${payDayLabel(day)}에 내요.`;
}

const statusLabel: Record<RosterStatus, string> = { ACTIVE: "재원", PAUSED: "휴원", LEFT: "퇴원" };

const toFee = (value: string) => {
  const fee = Number(value.replace(/[^\d]/g, ""));
  return fee > 0 ? fee : undefined;
};

/** 엑셀/구글시트에서 복사한 행: 이름, 학부모 휴대폰, 수업 시작일(필수), 월 수강료(선택) */
function parsePasted(text: string, classId?: string): PastedRow[] {
  const today = todayKst();
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/\t/).map((cell) => cell.trim()))
    .map((cells, index) => ({ cells, line: index + 1 }))
    .filter(({ cells }) => cells[0] && cells[1] && !/이름|원생/.test(cells[0]))
    .map(({ cells: [name, parentPhone, start = "", fee], line }) => ({
      line,
      name,
      parentPhone,
      rawStartDate: start,
      startDate: parseStartDate(start, today),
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
function AddStudentsSheet({
  academy,
  existing,
  open,
  onClose,
  onCreated,
}: {
  academy: StudioAcademy;
  existing: RosterStudent[];
  open: boolean;
  onClose: () => void;
  onCreated: (result: CreateResult) => void;
}) {
  // PC에서는 엑셀 붙여넣기가 기본(넓은 표로 미리 보고 고친다)
  const isDesktop = useIsDesktop();
  const [mode, setMode] = useState<"single" | "bulk">("single");
  useEffect(() => {
    if (open && isDesktop) setMode("bulk");
  }, [open, isDesktop]);
  const [form, setForm] = useState({ name: "", parentPhone: "", monthlyFee: "", classId: "", startDate: "" });
  const [pasted, setPasted] = useState("");
  const [bulkClassId, setBulkClassId] = useState("");
  const rows = useMemo(() => parsePasted(pasted, bulkClassId || undefined), [pasted, bulkClassId]);
  const badRows = rows.filter((row) => !row.startDate);

  const create = useMutation({
    mutationFn: (students: StudentInput[]) =>
      api.post<CreateResult>(`/studio/academies/${academy.id}/students/bulk`, { students }),
    onSuccess: (data) => {
      onCreated(data);
      if (data.failed.length === 0) {
        setForm({ name: "", parentPhone: "", monthlyFee: "", classId: form.classId, startDate: "" });
        setPasted("");
        onClose();
      }
    },
  });

  return (
    <Sheet open={open} onClose={onClose} title="원생 추가" wide={isDesktop && mode === "bulk"}>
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
              <Input inputMode="tel" placeholder="숫자만 입력 (01012345678)" value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: formatPhoneInput(e.target.value) })} />
            </Field>
            <Field label="수업 시작일" hint={payDayHint(academy, form.startDate)}>
              <Input type="date" aria-label="수업 시작일" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </Field>
            <ClassSelect academy={academy} value={form.classId} onChange={(classId) => setForm({ ...form, classId })} emptyLabel="반 없음" />
            <Field label="월 수강료" optional={Boolean(form.classId)} hint={form.classId ? "비우면 반 수강료로 청구해요." : "청구서에 이 금액이 들어가요."}>
              <Input inputMode="numeric" placeholder="예: 180000" value={form.monthlyFee} onChange={(e) => setForm({ ...form, monthlyFee: e.target.value })} />
            </Field>
            <Button
              size="lg"
              className="w-full"
              disabled={!form.name.trim() || !form.parentPhone.trim() || !form.startDate || create.isPending}
              onClick={() =>
                create.mutate([
                  {
                    name: form.name.trim(),
                    parentPhone: form.parentPhone,
                    monthlyFee: toFee(form.monthlyFee),
                    classId: form.classId || undefined,
                    startDate: form.startDate,
                  },
                ])
              }
            >
              {create.isPending ? "등록 중…" : !form.startDate && form.name.trim() ? "수업 시작일을 넣어 주세요" : "등록하기"}
            </Button>
          </>
        ) : isDesktop ? (
          <PasteGrid academy={academy} existing={existing} busy={create.isPending} onSubmit={(students) => create.mutateAsync(students)} />
        ) : (
          <>
            <p className="rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-text-secondary">
              엑셀이나 구글시트에서 <b className="text-text-primary">이름 · 학부모 휴대폰 · 수업 시작일 · 월 수강료</b> 순서의 열을 복사해 붙여넣으세요.
              수업 시작일은 꼭 넣어 주세요(납부일의 기준이에요). 월 수강료는 비워도 돼요(반 수강료로 청구).
            </p>
            <Field label="붙여넣기">
              <Textarea
                className="min-h-40 font-mono text-sm"
                placeholder={"김하린\t010-1111-2222\t2026-11-28\t180000\n이서연\t010-3333-4444\t2026.12.3"}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
              />
            </Field>
            {rows.length > 0 ? (
              <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-xl border border-line text-sm">
                {rows.map((row) => (
                  <li key={row.line} className="flex items-center gap-2 px-3 py-2">
                    <span className="min-w-0 flex-1 truncate font-medium text-text-primary">{row.name}</span>
                    {row.startDate ? (
                      <span className="shrink-0 tabular-nums text-text-secondary">
                        {Number(row.startDate.slice(5, 7))}/{Number(row.startDate.slice(8, 10))} 시작
                        {row.monthlyFee ? ` · ${won(row.monthlyFee)}` : ""}
                      </span>
                    ) : (
                      <span className="shrink-0 font-medium text-danger">{row.rawStartDate ? `시작일 ‘${row.rawStartDate}’ 확인` : "시작일 없음"}</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            {badRows.length > 0 ? (
              <Notice tone="warning">
                수업 시작일이 없거나 읽을 수 없는 줄이 {badRows.length}개 있어요({badRows.map((row) => `${row.line}행 ${row.name}`).slice(0, 3).join(", ")}
                {badRows.length > 3 ? " 외" : ""}). 2026-11-28, 2026.11.28, 11/28처럼 넣어 주세요.
              </Notice>
            ) : null}
            <ClassSelect academy={academy} value={bulkClassId} onChange={setBulkClassId} emptyLabel="반 지정 안 함" />
            <Button
              size="lg"
              className="w-full"
              disabled={rows.length === 0 || badRows.length > 0 || create.isPending}
              onClick={() => create.mutate(rows.map(({ line: _line, rawStartDate: _raw, ...row }) => ({ ...row, startDate: row.startDate! })))}
            >
              {create.isPending ? "등록 중…" : badRows.length > 0 ? "수업 시작일을 확인해 주세요" : rows.length > 0 ? `${rows.length}명 등록하기` : "명단을 붙여넣어 주세요"}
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

/** 학부모 차량 현황 링크(누르면 만들고 복사). 승하차 카톡 버튼과 같은 화면. 학부모가 카톡을 놓쳤을 때 보내 주면 된다(PLUS 요금제) */
function ShuttleLinkRow({ studentId }: { studentId: string }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  return (
    <div className="flex items-center gap-2 rounded-xl bg-surface-muted px-4 py-2.5 text-sm text-text-secondary">
      <span className="min-w-0 flex-1">차량 현황 링크(오늘 승하차)</span>
      <Button
        size="sm"
        variant="secondary"
        onClick={async () => {
          try {
            const link = await api.get<{ url: string }>(`/studio/students/${studentId}/shuttle-link`);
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

/** 학부모 페이지 링크(자녀별 공지·납부 내역·납입증명서). 결제 안내에서도 들어가지만, 직접 보내 줄 때 쓴다 */
function FamilyLinkRow({ academyId, studentId }: { academyId: string; studentId: string }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  const lastYear = new Date().getFullYear() - 1;
  return (
    <div className="space-y-2 rounded-xl bg-surface-muted px-4 py-2.5 text-sm text-text-secondary">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1">학부모 페이지(공지·납부 내역)</span>
        <Button
          size="sm"
          variant="secondary"
          onClick={async () => {
            try {
              const link = await api.get<{ url: string }>(`/studio/academies/${academyId}/students/${studentId}/family-link`);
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
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1">교육비 납입증명서(연말정산)</span>
        <a
          href={`/certificate?academy=${academyId}&student=${studentId}&year=${lastYear}`}
          target="_blank"
          rel="noopener"
          className="inline-flex h-9 items-center rounded-lg bg-surface px-3 text-sm font-medium text-text-primary shadow-card hover:bg-surface-muted"
        >
          만들기
        </a>
      </div>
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
    startDate: student.startDate ? new Date(new Date(student.startDate).getTime() + 9 * 3600_000).toISOString().slice(0, 10) : "",
    payDay: student.payDay ? String(student.payDay) : "",
  });
  const readOnly = !canManage(academy);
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
        ...(student.parentName != null ? { parentName: form.parentName.trim() } : {}),
        classId: form.classId || null,
        monthlyFee: toFee(form.monthlyFee) ?? null,
        memo: form.memo,
        status: form.status,
        startDate: form.startDate || undefined,
        payDay: form.payDay ? Number(form.payDay) : null,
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
          {readOnly ? (
            <Notice tone="info">원생 정보는 학원 관리자·관리자가 바꿀 수 있어요.</Notice>
          ) : (
            <>
              <FamilyLinkRow academyId={academy.id} studentId={student.id} />
              {planAllows(academy, "SHUTTLE") ? <ShuttleLinkRow studentId={student.id} /> : null}
            </>
          )}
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
          <fieldset disabled={readOnly} className="space-y-4">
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
            <Input inputMode="tel" value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: formatPhoneInput(e.target.value) })} />
          </Field>
          {student.parentName ? (
            <Field label="학부모 이름" optional>
              <Input value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} />
            </Field>
          ) : null}
          <ClassSelect academy={academy} value={form.classId} onChange={(classId) => setForm({ ...form, classId })} emptyLabel="반 없음" />
          <Field label="월 수강료" optional={Boolean(form.classId)} hint={form.classId ? "비우면 반 수강료로 청구해요." : undefined}>
            <Input inputMode="numeric" value={form.monthlyFee} onChange={(e) => setForm({ ...form, monthlyFee: e.target.value })} />
          </Field>
          <Field label="수업 시작일" hint={student.startDate ? undefined : "예전에 시작일 없이 등록했어요. 넣어 주세요."}>
            <Input type="date" aria-label="수업 시작일" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          </Field>
          <Field label="납부일" hint="학원 방식과 다르게 내는 원생만 바꿔 주세요.">
            <Select value={form.payDay} onChange={(e) => setForm({ ...form, payDay: e.target.value })} aria-label="납부일">
              <option value="">
                학원 방식대로 ({payDayLabel(studentPayDay({ payDay: null, startDate: form.startDate ? `${form.startDate}T00:00:00+09:00` : null }, academy))})
              </option>
              {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                <option key={day} value={String(day)}>
                  {payDayLabel(day)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="메모" optional>
            <Textarea className="min-h-20" value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} />
          </Field>
          </fieldset>
          {save.error instanceof Error ? <Notice tone="danger">{save.error.message}</Notice> : null}
          {readOnly ? null : (
            <>
              <Button size="lg" className="w-full" disabled={!form.name.trim() || !form.startDate || save.isPending} onClick={() => save.mutate()}>
                {save.isPending ? "저장 중…" : !form.startDate ? "수업 시작일을 넣어 주세요" : "저장하기"}
              </Button>
              <Button variant="ghost" className="w-full text-danger" onClick={() => setConfirmDelete(true)}>
                원생 삭제
              </Button>
            </>
          )}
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
  const [onlyMissingStart, setOnlyMissingStart] = useState(false);
  const [seatHint, setSeatHint] = useState<SeatHint | null>(null);
  const [adding, setAdding] = useState(false);
  const [fromStart, setFromStart] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("add") === "1" && canManage(academy)) setAdding(true);
    setFromStart(params.get("from") === "start");
    // 학원이 바뀔 때만(다시 불러올 때마다 시트가 다시 열리지 않게)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [academy.id]);
  const [editing, setEditing] = useState<RosterStudent | null>(null);
  const [result, setResult] = useState<CreateResult | null>(null);
  const [bulkNote, setBulkNote] = useState<{ tone: "success" | "warning"; text: string } | null>(null);
  const isDesktop = useIsDesktop();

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
    .filter((student) => !query || student.name.includes(query) || student.parentPhone.includes(query.replace(/[^\d]/g, "") || "␀") || (student.parentName ?? "").includes(query))
    .filter((student) => !onlyMissingStart || !student.startDate);
  /** PC 표에서 여러 명을 골라 반·상태를 한꺼번에 바꾼다(원생마다 같은 저장 API를 부른다) */
  const bulkChange = async (ids: string[], change: BulkChange) => {
    const targets = all.filter((student) => ids.includes(student.id));
    const failed: string[] = [];
    for (let i = 0; i < targets.length; i += 5) {
      const chunk = targets.slice(i, i + 5);
      const results = await Promise.allSettled(chunk.map((student) => api.patch(`/studio/students/${student.id}`, change)));
      results.forEach((item, index) => item.status === "rejected" && failed.push(chunk[index].name));
    }
    refresh();
    const done = targets.length - failed.length;
    const what = "status" in change ? `${statusLabel[change.status]}으로` : `${change.classId ? academy.classes.find((item) => item.id === change.classId)?.name ?? "반" : "반 없음"}으로`;
    setBulkNote(
      failed.length
        ? { tone: "warning", text: `${done}명을 ${what} 바꿨어요. ${failed.join(", ")}은(는) 바꾸지 못했어요. 다시 시도해 주세요.` }
        : { tone: "success", text: `${done}명을 ${what} 바꿨어요.` },
    );
    // 재원생이 빠지면 그 반에 빈자리가 생길 수 있다 → 대기자가 있으면 알릴지 제안(한 명씩 바꿀 때와 같게)
    if ("status" in change && change.status !== "ACTIVE") {
      const classIds = new Set(targets.filter((student) => student.status === "ACTIVE" && student.classId).map((student) => student.classId));
      if (classIds.size) {
        try {
          const slots = await api.get<SeatSlot[]>(`/studio/academies/${academy.id}/slots`);
          const slot = slots.find((item) => classIds.has(item.classId) && item.openSeats > 0 && item.waitingCount > 0 && !item.offer);
          if (slot) setSeatHint({ classId: slot.classId, label: slot.label, openSeats: slot.openSeats, waitingCount: slot.waitingCount });
        } catch {
          // 제안은 못 보여 줘도 바꾸기는 끝났다
        }
      }
    }
  };

  // 예전에 시작일 없이 등록한 재원생(납부일을 정하려면 시작일이 필요)
  const missingStart = all.filter((student) => student.status === "ACTIVE" && !student.startDate);

  return (
    <>
      {missingStart.length > 0 && canManage(academy) ? (
        <Notice tone="warning" className="mt-4">
          <b>수업 시작일이 없는 원생 {missingStart.length}명</b> · 예전에 시작일 없이 등록했어요. 납부일이 학원 기본값으로 잡히니, 원생을 눌러 시작일을 넣어 주세요.
          <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={() => { setOnlyMissingStart(!onlyMissingStart); setFilter("ACTIVE"); }}>
            {onlyMissingStart ? "모든 원생 보기" : `시작일 없는 ${missingStart.length}명만 보기`}
          </Button>
        </Notice>
      ) : null}
      {seatHint ? (
        <Notice tone="info" className="mt-4" onClose={() => setSeatHint(null)}>
          <b>{seatHint.label}에 빈자리 {seatHint.openSeats}</b> · 대기 {seatHint.waitingCount}명이 있어요.
          <ButtonLink href={`/studio/waitlist?class=${seatHint.classId}`} size="sm" className="mt-2 w-full">
            대기자에게 빈자리 알리기
          </ButtonLink>
        </Notice>
      ) : null}
      {bulkNote ? (
        <Notice tone={bulkNote.tone} className="mt-4" onClose={() => setBulkNote(null)}>
          {bulkNote.text}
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

      {all.length > 8 || (isDesktop && all.length > 0) ? (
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
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {(["ACTIVE", "PAUSED", "LEFT", "ALL"] as const).map((key) => (
          <FilterChip key={key} selected={filter === key} onClick={() => setFilter(key)}>
            {key === "ALL" ? "전체" : statusLabel[key]}
            <span className="tabular-nums opacity-70">{key === "ALL" ? all.length : counts[key] ?? 0}</span>
          </FilterChip>
        ))}
        {all.length > 0 && canManage(academy) ? (
          <span className="ml-auto">
            <StudentsExcelButton academyId={academy.id} />
          </span>
        ) : null}
      </div>

      <div className="mt-3">
        {students.isLoading ? <Skeleton className="h-48" /> : null}
        {!students.isLoading && all.length === 0 ? (
          <EmptyState
            icon={<UsersRound size={22} />}
            title={canManage(academy) ? "아직 등록된 원생이 없어요" : "담당 반 원생이 없어요"}
            description={
              canManage(academy)
                ? "이름, 학부모 휴대폰, 수업 시작일만 있으면 돼요. 쓰던 엑셀 명단을 붙여넣어도 돼요."
                : "학원 관리자가 반을 배정하고 원생을 그 반에 넣으면 여기에 보여요."
            }
            action={canManage(academy) ? <Button onClick={() => setAdding(true)}>원생 추가하기</Button> : undefined}
          />
        ) : null}
        {!students.isLoading && all.length > 0 && list.length === 0 ? (
          <p className="py-10 text-center text-sm text-text-tertiary">해당하는 원생이 없어요.</p>
        ) : null}
        {isDesktop && list.length > 0 ? (
          <RosterTable academy={academy} students={list} canEdit={canManage(academy)} onOpen={setEditing} onBulk={bulkChange} />
        ) : null}
        <ul className={isDesktop ? "hidden" : "divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card"}>
          {!isDesktop && list.map((student) => (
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
                    {student.startDate ? ` · ${payDayLabel(studentPayDay(student, academy))} 납부` : <span className="font-medium text-warning"> · 시작일 없음</span>}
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

      {all.length > 0 && canManage(academy) ? (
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
        existing={all}
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(data) => {
          setResult(data);
          refresh();
          if (fromStart) window.location.href = "/studio/start";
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
