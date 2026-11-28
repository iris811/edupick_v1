import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: "none" | "sm" | "md" | "lg";
}

const paddingStyles = {
  none: "",
  sm: "p-4",
  md: "p-5",
  lg: "p-6",
};

/** 흰 바탕 묶음. 카드 안에 카드를 넣지 말고, 안쪽 구획은 bg-surface-muted 상자로 나눈다 */
export function Card({ className, padding = "md", children, ...props }: CardProps) {
  return (
    <div className={cn("rounded-2xl bg-surface shadow-card", paddingStyles[padding], className)} {...props}>
      {children}
    </div>
  );
}
