"use client";

import { useMemo, useState } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Feedback";
import { Select, Textarea } from "@/components/ui/Field";
import { formatPhoneInput } from "@/lib/phone";
import { emptyRow, type ImportField, type ImportRow, parseImport, toStudentInput, validateImport } from "@/lib/roster-import";
import { parseStartDate, type RosterStudent, type StudioAcademy, todayKst, won } from "@/lib/studio";
import { cn } from "@/lib/utils";

export interface BulkResult {
  created: number;
  failed: Array<{ row: number; name: string; reason: string }>;
}

const FIELDS: Array<{ field: ImportField; label: string; placeholder: string; className: string }> = [
  { field: "name", label: "이름", placeholder: "김하린", className: "w-36" },
  { field: "phone", label: "학부모 휴대폰", placeholder: "010-1234-5678", className: "w-44" },
  { field: "start", label: "수업 시작일", placeholder: "2026-11-28", className: "w-40" },
  { field: "fee", label: "월 수강료", placeholder: "비우면 반 수강료", className: "w-36" },
];

/**
 * PC 원생 추가 ‘엑셀 붙여넣기’: 붙여 넣으면 넓은 표로 보여 주고, 잘못된 칸은 빨갛게 표시해 그 자리에서 고친다.
 * 등록을 누르면 서버가 받지 않은 줄만 이유와 함께 표에 남는다.
 */
export function PasteGrid({
  academy,
  existing,
  busy,
  onSubmit,
}: {
  academy: StudioAcademy;
  existing: RosterStudent[];
  busy: boolean;
  onSubmit: (students: ReturnType<typeof toStudentInput>[]) => Promise<BulkResult>;
}) {
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [pasted, setPasted] = useState("");
  const [allClass, setAllClass] = useState("");
  const errors = useMemo(() => validateImport(rows, existing), [rows, existing]);
  const badCount = errors.size;

  const update = (key: string, patch: Partial<ImportRow>) =>
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch, serverError: undefined } : row)));

  const submit = async () => {
    const sent = rows;
    const result = await onSubmit(sent.map(toStudentInput));
    // 서버가 받지 않은 줄만 남긴다(행 번호는 보낸 순서 1부터)
    const failedRows = result.failed.map((item) => ({ ...sent[item.row - 1], serverError: item.reason })).filter((row) => row.key);
    setRows(failedRows);
    if (!failedRows.length) setPasted("");
  };

  if (rows.length === 0) {
    return (
      <div className="space-y-4">
        <p className="rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-text-secondary">
          엑셀이나 구글시트에서 <b className="text-text-primary">이름 · 학부모 휴대폰 · 수업 시작일 · 월 수강료 · 반 이름</b> 순서의 열을 복사해 붙여넣으세요. 월 수강료와 반
          이름은 비워도 돼요. 붙여 넣으면 표로 보여 드리고, 잘못된 칸은 그 자리에서 고칠 수 있어요.
        </p>
        <Textarea
          aria-label="붙여넣기"
          className="min-h-48 font-mono text-sm"
          placeholder={"김하린\t010-1111-2222\t2026-11-28\t180000\t초급반\n이서연\t010-3333-4444\t2026.12.3"}
          value={pasted}
          onChange={(e) => {
            setPasted(e.target.value);
            const parsed = parseImport(e.target.value, academy.classes, allClass);
            if (parsed.length) setRows(parsed);
          }}
        />
        <Button variant="secondary" size="sm" onClick={() => setRows([emptyRow(1, allClass)])}>
          <Plus size={16} /> 붙여넣지 않고 직접 쓰기
        </Button>
      </div>
    );
  }

  const today = todayKst();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-text-primary">{rows.length}명</span>
        {badCount ? <span className="font-medium text-danger">고칠 줄 {badCount}개</span> : <span className="text-success">모두 등록할 수 있어요</span>}
        {academy.classes.length ? (
          <label className="ml-auto flex items-center gap-2 text-text-secondary">
            모든 줄 반
            <Select
              className="h-9 w-40 py-0 text-sm"
              aria-label="모든 줄 반"
              value={allClass}
              onChange={(e) => {
                setAllClass(e.target.value);
                setRows((prev) => prev.map((row) => ({ ...row, classId: e.target.value })));
              }}
            >
              <option value="">반 없음</option>
              {academy.classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </label>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          className={academy.classes.length ? "" : "ml-auto"}
          onClick={() => {
            setRows([]);
            setPasted("");
          }}
        >
          <RotateCcw size={14} /> 다시 붙여넣기
        </Button>
      </div>

      <div className="max-h-[55vh] overflow-auto rounded-xl border border-line">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 z-10 bg-surface-muted text-text-secondary">
            <tr>
              <th scope="col" className="w-12 px-2 py-2 text-center font-medium">
                행
              </th>
              {FIELDS.map((item) => (
                <th key={item.field} scope="col" className="px-2 py-2 font-medium">
                  {item.label}
                </th>
              ))}
              {academy.classes.length ? (
                <th scope="col" className="px-2 py-2 font-medium">
                  반
                </th>
              ) : null}
              <th scope="col" className="w-10 px-2 py-2">
                <span className="sr-only">빼기</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => {
              const e = errors.get(row.key) ?? {};
              const start = parseStartDate(row.start, today);
              const fee = row.fee.trim() ? Number(row.fee.replace(/[,\s원]/g, "")) : null;
              const hint: Record<ImportField, string | null> = {
                name: null,
                phone: null,
                start: start && start !== row.start ? `→ ${start}` : null,
                fee: fee && fee > 0 && !e.fee ? won(fee) : !row.fee.trim() ? (row.classId ? "반 수강료" : "없음(청구에서 빠짐)") : null,
              };
              return (
                <tr key={row.key} className={cn((Object.keys(e).length || row.serverError) && "bg-danger-soft/30")}>
                  <td className="px-2 py-1.5 text-center align-top text-xs tabular-nums text-text-tertiary">
                    <span className="inline-block pt-2.5">{row.line}</span>
                  </td>
                  {FIELDS.map((item) => {
                    const message = e[item.field];
                    return (
                      <td key={item.field} className="px-1.5 py-1.5 align-top">
                        <input
                          aria-label={`${row.line}행 ${item.label}`}
                          aria-invalid={message ? true : undefined}
                          value={row[item.field]}
                          placeholder={item.placeholder}
                          inputMode={item.field === "phone" ? "tel" : item.field === "fee" ? "numeric" : undefined}
                          onChange={(event) => update(row.key, { [item.field]: item.field === "phone" ? formatPhoneInput(event.target.value) : event.target.value })}
                          className={cn(
                            "h-9 rounded-lg border bg-surface px-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20",
                            item.className,
                            message ? "border-danger text-danger" : "border-line text-text-primary"
                          )}
                        />
                        {message ? (
                          <p className="mt-0.5 text-xs text-danger">{message}</p>
                        ) : hint[item.field] ? (
                          <p className="mt-0.5 text-xs text-text-tertiary">{hint[item.field]}</p>
                        ) : null}
                      </td>
                    );
                  })}
                  {academy.classes.length ? (
                    <td className="px-1.5 py-1.5 align-top">
                      <Select className="h-9 w-36 py-0 text-sm" aria-label={`${row.line}행 반`} value={row.classId} onChange={(event) => update(row.key, { classId: event.target.value })}>
                        <option value="">반 없음</option>
                        {academy.classes.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </Select>
                      {row.serverError ? <p className="mt-0.5 text-xs text-danger">{row.serverError}</p> : null}
                    </td>
                  ) : null}
                  <td className="px-1 py-1.5 align-top">
                    <IconButton aria-label={`${row.line}행 빼기`} onClick={() => setRows((prev) => prev.filter((item) => item.key !== row.key))}>
                      <Trash2 size={16} />
                    </IconButton>
                    {!academy.classes.length && row.serverError ? <p className="text-xs text-danger">{row.serverError}</p> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setRows((prev) => [...prev, emptyRow(Math.max(0, ...prev.map((row) => row.line)) + 1, allClass)])}>
          <Plus size={16} /> 줄 더하기
        </Button>
        {rows.some((row) => row.serverError) ? (
          <Notice tone="warning" className="flex-1 py-2">
            표에 남은 줄은 등록되지 않았어요. 고치거나 빼고 다시 등록해 주세요.
          </Notice>
        ) : null}
      </div>

      <Button size="lg" className="w-full" disabled={busy || badCount > 0} onClick={() => void submit().catch(() => undefined)}>
        {busy ? "등록 중…" : badCount > 0 ? `빨간 칸 ${badCount}줄을 고치거나 빼 주세요` : `${rows.length}명 등록하기`}
      </Button>
    </div>
  );
}
