"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** 뒤로가기 링크. 없으면 버튼을 그리지 않는다 */
  backHref?: string;
  backLabel?: string;
  action?: ReactNode;
  className?: string;
}

/** 앱 화면 상단: 뒤로가기, 제목, 설명, 오른쪽 동작 */
export function PageHeader({ title, description, backHref, backLabel = "뒤로", action, className }: PageHeaderProps) {
  return (
    <header className={cn("flex items-start gap-1 pt-3", className)}>
      {backHref ? (
        <Link
          href={backHref}
          aria-label={backLabel}
          className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-primary hover:bg-black/5"
        >
          <ChevronLeft size={22} />
        </Link>
      ) : null}
      <div className={cn("min-w-0 flex-1", backHref ? "pt-2" : "pt-1")}>
        <h1 className="text-xl font-bold tracking-tight text-text-primary">{title}</h1>
        {description ? <p className="mt-1 text-sm leading-5 text-text-secondary">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0 pt-1">{action}</div> : null}
    </header>
  );
}

interface SectionProps {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** 화면 안의 구획: 제목 + 오른쪽 동작 + 내용 */
export function Section({ title, action, children, className }: SectionProps) {
  return (
    <section className={cn("mt-6", className)}>
      {title || action ? (
        <div className="mb-2.5 flex min-h-8 items-center justify-between gap-3 px-1">
          {title ? <h2 className="text-base font-semibold text-text-primary">{title}</h2> : <span />}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

interface StickyActionBarProps {
  children: ReactNode;
  /** 하단 탭 바가 있는 화면이면 true (탭 바 위에 띄운다) */
  aboveTabBar?: boolean;
}

/**
 * 화면의 할 일 하나를 아래에 고정한다. 본문이 가려지지 않도록 쓰는 화면에서 아래 여백(pb-40 등)을 둔다.
 */
export function StickyActionBar({ children, aboveTabBar = true }: StickyActionBarProps) {
  return (
    <div
      className={cn(
        "fixed inset-x-0 z-40 px-4",
        aboveTabBar ? "bottom-[calc(76px+env(safe-area-inset-bottom))]" : "bottom-0 pb-[max(12px,env(safe-area-inset-bottom))]"
      )}
    >
      <div className="mx-auto max-w-lg rounded-2xl bg-background/90 pt-2 backdrop-blur-sm">{children}</div>
    </div>
  );
}

/** 회색 자리 상자(불러오는 중) */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("skeleton h-20", className)} />;
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** 빈 목록: 무엇이 없는지 + 다음 행동 하나 */
export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("rounded-2xl bg-surface px-6 py-10 text-center shadow-card", className)}>
      {icon ? (
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-background text-text-tertiary">
          {icon}
        </div>
      ) : null}
      <p className="text-base font-semibold text-text-primary">{title}</p>
      {description ? <p className="mt-1.5 text-sm leading-6 text-text-secondary">{description}</p> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}
