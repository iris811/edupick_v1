"use client";

import { cn } from "@/lib/utils";
import type { ButtonHTMLAttributes } from "react";

interface FilterChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
}

/** 필터 칩. 높이 40px, 칩 사이는 8px 이상 띄운다 */
export function FilterChip({ className, selected = false, type = "button", children, ...props }: FilterChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        "inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-4 text-sm font-medium",
        selected
          ? "bg-text-primary text-white"
          : "border border-line bg-surface text-text-secondary hover:text-text-primary",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
