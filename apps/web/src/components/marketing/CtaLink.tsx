import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

type CtaLinkProps = {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
};

/** 소개 페이지 버튼형 링크. 앱과 같은 버튼 토큰을 쓰고 크기만 크게(56px) */
export function CtaLink({ href, children, variant = "primary", className }: CtaLinkProps) {
  if (variant === "ghost") {
    return (
      <ButtonLink href={href} variant="ghost" size="md" className={cn("-ml-3 text-text-primary", className)}>
        {children}
      </ButtonLink>
    );
  }
  return (
    <ButtonLink href={href} variant={variant === "primary" ? "primary" : "outline"} size="lg" className={className}>
      {children}
    </ButtonLink>
  );
}
