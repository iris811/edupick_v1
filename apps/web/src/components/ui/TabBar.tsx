"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TabItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** true면 주소가 정확히 같을 때만 활성 표시 (예: 홈 탭) */
  exact?: boolean;
}

/** 화면 하단 고정 탭 바(높이 64px + 안전 영역). 영역별 내비게이션(TeacherNav, ParentNav)이 탭 목록만 넘겨 쓴다 */
export function TabBar({ tabs, label }: { tabs: readonly TabItem[]; label: string }) {
  const pathname = usePathname();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm"
      aria-label={label}
    >
      <div className="mx-auto flex h-16 max-w-lg items-stretch">
        {tabs.map((tab) => {
          const isActive = tab.exact
            ? pathname === tab.href
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const Icon = tab.icon;

          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex flex-1 flex-col items-center justify-center gap-1 text-xs font-medium",
                isActive ? "text-text-primary" : "text-text-tertiary hover:text-text-secondary"
              )}
            >
              <Icon size={22} strokeWidth={isActive ? 2.4 : 1.8} aria-hidden="true" />
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
