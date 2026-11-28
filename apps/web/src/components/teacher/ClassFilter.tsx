"use client";

import { useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { StatusBadge } from "@/components/ui/Badge";
import { Sheet } from "@/components/ui/Feedback";
import { cn } from "@/lib/utils";

export interface ClassFilterOption {
  /** 'ALL' = 전체, 'NONE' = 반 없음, 그 밖에는 반 id */
  value: string;
  label: string;
  count: number;
  /** 예: ‘오늘 수업’, ‘16:00’ */
  hint?: string;
  highlight?: boolean;
}

/**
 * 반 고르기. 반 수는 학원마다 늘어나므로 가로 스크롤 칩 대신
 * ‘버튼 한 개 + 아래에서 올라오는 목록(바텀 시트)’으로 고른다(개발 원칙: 개수가 정해지지 않은 선택지).
 * 고른 반은 버튼에 이름과 인원으로 보이고, ×로 바로 ‘전체’로 돌아간다.
 */
export function ClassFilter({
  value,
  options,
  onChange,
  title = "반 고르기",
  className,
}: {
  value: string;
  options: ClassFilterOption[];
  onChange: (value: string) => void;
  title?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value) ?? options[0];
  const filtered = value !== "ALL";

  return (
    <>
      <div className={cn("flex items-center gap-2", className)}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className={cn(
            "flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border px-3.5 text-left text-[15px]",
            filtered ? "border-primary bg-primary-soft text-text-primary" : "border-line bg-surface text-text-primary"
          )}
        >
          <span className="shrink-0 text-sm text-text-secondary">반</span>
          <span className="min-w-0 flex-1 truncate font-semibold">{current?.label ?? "전체"}</span>
          <span className="shrink-0 text-sm tabular-nums text-text-secondary">{current?.count ?? 0}명</span>
          <ChevronDown size={18} className="shrink-0 text-text-tertiary" />
        </button>
        {filtered ? (
          <button
            type="button"
            aria-label="반 선택 풀기"
            onClick={() => onChange("ALL")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-text-secondary hover:text-text-primary"
          >
            <X size={18} />
          </button>
        ) : null}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <ul className="-mx-1 max-h-[60vh] overflow-y-auto">
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <li key={option.value}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  aria-pressed={selected}
                  className={cn(
                    "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left",
                    selected ? "bg-primary-soft" : "hover:bg-surface-muted"
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[15px]", selected ? "font-semibold text-text-primary" : "text-text-primary")}>
                      {option.label}
                    </span>
                    {option.hint ? <span className="block text-xs text-text-tertiary">{option.hint}</span> : null}
                  </span>
                  {option.highlight ? <StatusBadge tone="info">오늘 수업</StatusBadge> : null}
                  <span className="shrink-0 text-sm tabular-nums text-text-secondary">{option.count}명</span>
                  <span className="flex w-5 shrink-0 justify-center text-primary">{selected ? <Check size={18} /> : null}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}
