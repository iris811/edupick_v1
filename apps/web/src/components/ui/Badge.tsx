import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

const toneStyles: Record<BadgeTone, string> = {
  neutral: "bg-background text-text-secondary",
  info: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

interface StatusBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

/** 상태 표시. 색만으로 구분하지 않도록 늘 글자를 함께 쓴다 */
export function StatusBadge({ className, tone = "neutral", children, ...props }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold",
        toneStyles[tone],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

/** 예전 Badge 이름(학부모 앱에서 사용). 새 코드는 StatusBadge를 쓴다 */
type BadgeVariant = "default" | "shuttle" | "verified" | "new" | "popular";
const legacyTone: Record<BadgeVariant, BadgeTone> = {
  default: "neutral",
  shuttle: "info",
  verified: "success",
  new: "warning",
  popular: "danger",
};

export function Badge({
  variant = "default",
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return <StatusBadge tone={legacyTone[variant]} {...props} />;
}
