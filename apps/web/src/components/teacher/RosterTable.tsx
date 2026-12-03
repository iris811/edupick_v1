"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmSheet } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Field";
import { formatPhone, payDayLabel, type RosterStatus, type RosterStudent, studentPayDay, type StudioAcademy, won } from "@/lib/studio";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<RosterStatus, string> = { ACTIVE: "재원", PAUSED: "휴원", LEFT: "퇴원" };

type SortKey = "name" | "class" | "parent" | "fee" | "payDay" | "startDate";
type Sort = { key: SortKey; dir: "asc" | "desc" };

const kstDate = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

function sortValue(student: RosterStudent, key: SortKey, academy: StudioAcademy): string | number | null {
  switch (key) {
    case "name":
      return student.name;
    case "class":
      return student.class?.name ?? null;
    case "parent":
      return student.parentName ?? null;
    case "fee":
      return student.effectiveFee;
    case "payDay":
      return student.startDate || student.payDay ? studentPayDay(student, academy) : null;
    case "startDate":
      return student.startDate ? kstDate(student.startDate) : null;
  }
}

/** 정렬. 값이 없는 원생은 방향과 상관없이 맨 아래 */
export function sortStudents(students: RosterStudent[], sort: Sort, academy: StudioAcademy) {
  const collator = new Intl.Collator("ko");
  return [...students].sort((a, b) => {
    const x = sortValue(a, sort.key, academy);
    const y = sortValue(b, sort.key, academy);
    if (x == null && y == null) return collator.compare(a.name, b.name);
    if (x == null) return 1;
    if (y == null) return -1;
    const base = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
    return (sort.dir === "asc" ? base : -base) || collator.compare(a.name, b.name);
  });
}

export type BulkChange = { classId: string | null } | { status: RosterStatus };

/**
 * PC 원생 표: 열로 보고, 열 제목을 눌러 정렬하고, 여러 명을 골라 반·상태를 한꺼번에 바꾼다.
 * 휴대폰에서는 원래 목록을 쓴다.
 */
export function RosterTable({
  academy,
  students,
  canEdit,
  onOpen,
  onBulk,
}: {
  academy: StudioAcademy;
  students: RosterStudent[];
  canEdit: boolean;
  onOpen: (student: RosterStudent) => void;
  onBulk: (ids: string[], change: BulkChange) => Promise<void>;
}) {
  const [sort, setSort] = useState<Sort>({ key: "name", dir: "asc" });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [classTarget, setClassTarget] = useState("");
  const [confirm, setConfirm] = useState<BulkChange | null>(null);
  const [busy, setBusy] = useState(false);

  const rows = sortStudents(students, sort, academy);
  // 걸러서 안 보이게 된 원생은 고른 것에서 뺀다
  const visibleIds = new Set(rows.map((student) => student.id));
  const picked = [...selected].filter((id) => visibleIds.has(id));
  const allPicked = rows.length > 0 && picked.length === rows.length;

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const run = async (change: BulkChange) => {
    setBusy(true);
    try {
      await onBulk(picked, change);
      setSelected(new Set());
      setClassTarget("");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const header = (key: SortKey, label: string, align: "left" | "right" = "left") => {
    const active = sort.key === key;
    const Icon = active ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
    return (
      <th scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cn("px-3 py-2.5 font-medium", align === "right" && "text-right")}>
        <button
          type="button"
          onClick={() => setSort((prev) => ({ key, dir: prev.key === key && prev.dir === "asc" ? "desc" : "asc" }))}
          className={cn("inline-flex items-center gap-1 rounded-md hover:text-text-primary", active && "text-text-primary")}
        >
          {label}
          <Icon size={14} aria-hidden="true" className={active ? "" : "opacity-40"} />
        </button>
      </th>
    );
  };

  const confirmText =
    confirm && "status" in confirm
      ? {
          title: `${picked.length}명을 ${STATUS_LABEL[confirm.status]}으로 바꿀까요?`,
          description:
            confirm.status === "ACTIVE"
              ? "월 수강료 청구 대상에 다시 들어가요."
              : "휴원·퇴원 원생에게는 월 수강료 청구서를 만들지 않아요. 이미 보낸 청구서는 그대로예요.",
        }
      : null;

  return (
    <div>
      {canEdit && picked.length > 0 ? (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-2xl bg-primary-soft px-4 py-2.5 text-sm" role="region" aria-label="고른 원생 한꺼번에 바꾸기">
          <span className="font-semibold text-primary">{picked.length}명 고름</span>
          <span className="mx-1 h-5 w-px bg-primary/20" aria-hidden="true" />
          <Select className="h-9 w-44 py-0 text-sm" value={classTarget} onChange={(e) => setClassTarget(e.target.value)} aria-label="옮길 반">
            <option value="">반 고르기</option>
            {academy.classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
            <option value="NONE">반 없음</option>
          </Select>
          <Button size="sm" variant="secondary" disabled={!classTarget || busy} onClick={() => run({ classId: classTarget === "NONE" ? null : classTarget })}>
            반 바꾸기
          </Button>
          <span className="mx-1 h-5 w-px bg-primary/20" aria-hidden="true" />
          {(["ACTIVE", "PAUSED", "LEFT"] as const).map((status) => (
            <Button key={status} size="sm" variant="secondary" disabled={busy} onClick={() => setConfirm({ status })}>
              {STATUS_LABEL[status]}으로
            </Button>
          ))}
          <button type="button" className="ml-auto text-sm font-medium text-text-secondary hover:text-text-primary" onClick={() => setSelected(new Set())}>
            고르기 취소
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-2xl bg-surface shadow-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-text-secondary">
            <tr>
              {canEdit ? (
                <th scope="col" className="w-10 py-2.5 pl-4 pr-1">
                  <input
                    type="checkbox"
                    aria-label="보이는 원생 모두 고르기"
                    className="h-4 w-4 accent-primary"
                    checked={allPicked}
                    ref={(element) => {
                      if (element) element.indeterminate = picked.length > 0 && !allPicked;
                    }}
                    onChange={() => setSelected(allPicked ? new Set() : new Set(rows.map((student) => student.id)))}
                  />
                </th>
              ) : null}
              {header("name", "이름")}
              {header("class", "반")}
              {header("parent", "학부모")}
              <th scope="col" className="px-3 py-2.5 font-medium">
                연락처
              </th>
              {header("fee", "월 수강료", "right")}
              {header("payDay", "납부일")}
              {header("startDate", "수업 시작일")}
              <th scope="col" className="px-3 py-2.5 font-medium">
                메모
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((student) => {
              const checked = selected.has(student.id);
              return (
                <tr key={student.id} className={cn("cursor-pointer hover:bg-surface-muted", checked && "bg-primary-soft/50")} onClick={() => onOpen(student)}>
                  {canEdit ? (
                    <td className="py-2.5 pl-4 pr-1" onClick={(event) => event.stopPropagation()}>
                      <input type="checkbox" aria-label={`${student.name} 고르기`} className="h-4 w-4 accent-primary" checked={checked} onChange={() => toggle(student.id)} />
                    </td>
                  ) : null}
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-2">
                      <button type="button" className="font-semibold text-text-primary hover:underline" onClick={(event) => { event.stopPropagation(); onOpen(student); }}>
                        {student.name}
                      </button>
                      {student.status !== "ACTIVE" ? <StatusBadge>{STATUS_LABEL[student.status]}</StatusBadge> : null}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-text-secondary">{student.class?.name ?? <span className="text-text-tertiary">반 없음</span>}</td>
                  <td className="px-3 py-2.5 text-text-secondary">{student.parentName ?? ""}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-text-secondary">
                    <a href={`tel:${student.parentPhone}`} className="hover:text-text-primary hover:underline" onClick={(event) => event.stopPropagation()}>
                      {formatPhone(student.parentPhone)}
                    </a>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                    {student.effectiveFee == null ? <span className="font-medium text-warning">없음</span> : won(student.effectiveFee)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-text-secondary">
                    {student.startDate ? payDayLabel(studentPayDay(student, academy)) : "-"}
                    {student.payDay ? <span className="ml-1 text-xs text-text-tertiary">(따로)</span> : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-text-secondary">
                    {student.startDate ? kstDate(student.startDate) : <span className="font-medium text-warning">없음</span>}
                  </td>
                  <td className="max-w-[14rem] truncate px-3 py-2.5 text-text-tertiary" title={student.memo ?? undefined}>
                    {student.memo ?? ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmSheet
        open={Boolean(confirmText)}
        title={confirmText?.title ?? ""}
        description={confirmText?.description}
        confirmLabel="바꾸기"
        tone={confirm && "status" in confirm && confirm.status === "LEFT" ? "danger" : "primary"}
        busy={busy}
        onConfirm={() => confirm && run(confirm)}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
