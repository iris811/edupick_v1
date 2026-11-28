"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardPaste, Plus, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StudioPageShell } from "@/components/studio/StudioPageShell";
import { api } from "@/lib/api";
import {
  formatPhone,
  type RosterStatus,
  type RosterStudent,
  type StudioAcademy,
  won,
} from "@/lib/studio";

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
}

const statusLabel: Record<RosterStatus, string> = { ACTIVE: "재원", PAUSED: "휴원", LEFT: "퇴원" };
const statusStyle: Record<RosterStatus, string> = {
  ACTIVE: "bg-emerald-50 text-secondary",
  PAUSED: "bg-amber-50 text-accent",
  LEFT: "bg-slate-100 text-slate-500",
};

const inputClass =
  "w-full rounded-[14px] border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary";

/** 엑셀/구글시트에서 복사한 행: 이름, 연락처, 학부모명(선택), 수강료(선택) */
function parsePasted(text: string, classId?: string): StudentInput[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/\t|,/).map((cell) => cell.trim()))
    .filter((cells) => cells[0] && cells[1] && !/이름|원생/.test(cells[0]))
    .map(([name, parentPhone, parentName, fee]) => {
      const monthlyFee = fee ? Number(fee.replace(/[^\d]/g, "")) : undefined;
      return {
        name,
        parentPhone,
        parentName: parentName || undefined,
        monthlyFee: monthlyFee && monthlyFee > 0 ? monthlyFee : undefined,
        classId,
      };
    });
}

function RosterBoard({ academy }: { academy: StudioAcademy }) {
  const queryClient = useQueryClient();
  const queryKey = ["studio-students", academy.id];
  const students = useQuery({
    queryKey,
    queryFn: () => api.get<RosterStudent[]>(`/studio/academies/${academy.id}/students`),
  });

  const [mode, setMode] = useState<"single" | "bulk" | null>(null);
  const [form, setForm] = useState({ name: "", parentPhone: "", parentName: "", monthlyFee: "", classId: "" });
  const [pasted, setPasted] = useState("");
  const [bulkClassId, setBulkClassId] = useState("");
  const [result, setResult] = useState<CreateResult | null>(null);
  const [filter, setFilter] = useState<RosterStatus | "ALL">("ACTIVE");

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
  };

  const create = useMutation({
    mutationFn: (rows: StudentInput[]) =>
      api.post<CreateResult>(`/studio/academies/${academy.id}/students/bulk`, { students: rows }),
    onSuccess: (data) => {
      setResult(data);
      if (data.created > 0) {
        setForm({ name: "", parentPhone: "", parentName: "", monthlyFee: "", classId: form.classId });
        setPasted("");
      }
      invalidate();
    },
  });

  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: RosterStatus }) =>
      api.patch(`/studio/students/${id}`, { status }),
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete<{ result: "deleted" | "archived" }>(`/studio/students/${id}`),
    onSuccess: invalidate,
  });

  const parsedRows = useMemo(() => parsePasted(pasted, bulkClassId || undefined), [pasted, bulkClassId]);
  const list = (students.data ?? []).filter((student) => filter === "ALL" || student.status === filter);
  const counts = (students.data ?? []).reduce<Record<string, number>>((acc, student) => {
    acc[student.status] = (acc[student.status] ?? 0) + 1;
    return acc;
  }, {});

  const submitSingle = () => {
    const fee = Number(form.monthlyFee.replace(/[^\d]/g, ""));
    create.mutate([
      {
        name: form.name.trim(),
        parentPhone: form.parentPhone,
        parentName: form.parentName.trim() || undefined,
        monthlyFee: fee > 0 ? fee : undefined,
        classId: form.classId || undefined,
      },
    ]);
  };

  return (
    <>
      <div className="mt-4 flex gap-2">
        <Button size="sm" className="gap-1.5" onClick={() => { setMode(mode === "single" ? null : "single"); setResult(null); }}>
          <Plus size={14} /> 원생 추가
        </Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => { setMode(mode === "bulk" ? null : "bulk"); setResult(null); }}>
          <ClipboardPaste size={14} /> 엑셀 붙여넣기
        </Button>
      </div>

      {mode === "single" ? (
        <Card className="mt-3 space-y-2.5 p-5">
          <input className={inputClass} placeholder="원생 이름 *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className={inputClass} placeholder="학부모 휴대폰 * (010-0000-0000)" inputMode="tel" value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} />
          <input className={inputClass} placeholder="학부모 이름 (선택)" value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} />
          {academy.classes.length > 0 ? (
            <select className={inputClass} value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
              <option value="">반 선택 안 함</option>
              {academy.classes.map((item) => (
                <option key={item.id} value={item.id}>{item.name} · {won(item.monthlyFee)}</option>
              ))}
            </select>
          ) : null}
          <input
            className={inputClass}
            placeholder={form.classId ? "월 수강료 (비우면 반 수강료)" : "월 수강료 (예: 200000)"}
            inputMode="numeric"
            value={form.monthlyFee}
            onChange={(e) => setForm({ ...form, monthlyFee: e.target.value })}
          />
          <Button className="w-full" disabled={!form.name.trim() || !form.parentPhone.trim() || create.isPending} onClick={submitSingle}>
            {create.isPending ? "등록 중..." : "등록"}
          </Button>
        </Card>
      ) : null}

      {mode === "bulk" ? (
        <Card className="mt-3 space-y-2.5 p-5">
          <p className="text-xs leading-5 text-text-secondary">
            엑셀이나 구글시트에서 <b>이름 · 학부모 연락처 · 학부모 이름 · 월 수강료</b> 순서의 열을 복사해 붙여넣으세요.
            학부모 이름과 수강료는 비워도 됩니다.
          </p>
          <textarea
            className={`${inputClass} h-36 font-mono text-xs`}
            placeholder={"김하린\t010-1111-2222\t김지은\t180000\n이서연\t010-3333-4444"}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
          />
          {academy.classes.length > 0 ? (
            <select className={inputClass} value={bulkClassId} onChange={(e) => setBulkClassId(e.target.value)}>
              <option value="">반 지정 안 함</option>
              {academy.classes.map((item) => (
                <option key={item.id} value={item.id}>모두 {item.name}(으)로 등록</option>
              ))}
            </select>
          ) : null}
          <Button className="w-full" disabled={parsedRows.length === 0 || create.isPending} onClick={() => create.mutate(parsedRows)}>
            {create.isPending ? "등록 중..." : `${parsedRows.length}명 등록`}
          </Button>
        </Card>
      ) : null}

      {result ? (
        <div className="mt-3 rounded-[18px] bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {result.created}명을 등록했습니다.
          {result.failed.length > 0 ? (
            <ul className="mt-2 space-y-0.5 text-xs text-rose-500">
              {result.failed.map((item) => (
                <li key={`${item.row}-${item.name}`}>{item.row}행 {item.name}: {item.reason}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {create.error instanceof Error ? (
        <p className="mt-3 rounded-[18px] bg-rose-50 px-4 py-3 text-sm text-rose-500">{create.error.message}</p>
      ) : null}

      <div className="mt-5 flex gap-1.5 text-xs">
        {(["ACTIVE", "PAUSED", "LEFT", "ALL"] as const).map((key) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`rounded-full px-3 py-1.5 font-medium ${filter === key ? "bg-text-primary text-white" : "bg-white/80 text-text-secondary"}`}
          >
            {key === "ALL" ? `전체 ${students.data?.length ?? 0}` : `${statusLabel[key]} ${counts[key] ?? 0}`}
          </button>
        ))}
      </div>

      <div className="mt-3 space-y-2">
        {students.isLoading ? <div className="soft-card h-24 animate-pulse rounded-[20px]" /> : null}
        {!students.isLoading && list.length === 0 ? (
          <Card className="py-10 text-center text-sm text-text-secondary">
            {filter === "ACTIVE" ? "아직 등록된 원생이 없습니다. 원생을 추가해 주세요." : "해당하는 원생이 없습니다."}
          </Card>
        ) : null}
        {list.map((student) => (
          <Card key={student.id} padding="sm" className="px-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-primary">
                <UserRound size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-sm font-semibold text-text-primary">{student.name}</p>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusStyle[student.status]}`}>
                    {statusLabel[student.status]}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-text-secondary">
                  {student.parentName ? `${student.parentName} · ` : ""}
                  <a href={`tel:${student.parentPhone}`}>{formatPhone(student.parentPhone)}</a>
                </p>
                <p className="mt-0.5 text-[11px] text-text-secondary">
                  {student.class?.name ?? "반 미지정"} · 월 {won(student.effectiveFee)}
                  {student.effectiveFee == null ? <span className="text-accent"> (수강료 미설정)</span> : null}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <select
                  value={student.status}
                  onChange={(e) => update.mutate({ id: student.id, status: e.target.value as RosterStatus })}
                  className="rounded-full bg-white px-2 py-1 text-[11px]"
                  aria-label={`${student.name} 상태`}
                >
                  <option value="ACTIVE">재원</option>
                  <option value="PAUSED">휴원</option>
                  <option value="LEFT">퇴원</option>
                </select>
                <button
                  className="p-1 text-slate-400 hover:text-rose-500"
                  aria-label={`${student.name} 삭제`}
                  onClick={() => {
                    if (window.confirm(`${student.name} 원생을 삭제할까요? 청구 이력이 있으면 퇴원 처리됩니다.`)) {
                      remove.mutate(student.id);
                    }
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}

export default function StudioRosterPage() {
  return (
    <StudioPageShell title="원생 명단" description="학부모 가입 없이 연락처만으로 원생을 관리합니다.">
      {(academy) => <RosterBoard key={academy.id} academy={academy} />}
    </StudioPageShell>
  );
}
