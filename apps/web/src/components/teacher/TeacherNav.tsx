"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  Bus,
  CalendarCheck,
  ClipboardList,
  CreditCard,
  Home,
  LayoutGrid,
  LifeBuoy,
  Megaphone,
  UserRound,
  Users,
  UsersRound,
  WalletCards,
} from "lucide-react";
import { TabBar, type TabItem } from "@/components/ui/TabBar";
import { useAuth } from "@/lib/auth";
import { canManage, ROLE_LABEL, useStudioAcademies } from "@/lib/studio";
import { cn } from "@/lib/utils";

const teacherTabs: readonly TabItem[] = [
  { href: "/studio", label: "홈", icon: Home, exact: true },
  { href: "/studio/attendance", label: "출결", icon: CalendarCheck },
  { href: "/studio/billing", label: "수납", icon: WalletCards },
  { href: "/studio/roster", label: "원생", icon: ClipboardList },
  { href: "/studio/notice", label: "공지", icon: Megaphone },
];

/** 학원 관리자·관리자만 쓰는 화면(강사에게는 메뉴에서 숨긴다) */
const MANAGER_ONLY = new Set(["/studio/billing", "/studio/shuttle", "/studio/waitlist", "/studio/team", "/studio/plan", "/studio/classes", "/studio/academies"]);

/** PC 왼쪽 메뉴: 매일 쓰는 다섯 화면 + 휴대폰에서는 홈 ‘바로 가기’로 가던 화면 */
const sideGroups: readonly { title?: string; items: readonly TabItem[] }[] = [
  { items: teacherTabs },
  {
    title: "운영",
    items: [
      { href: "/studio/classes", label: "반 관리", icon: LayoutGrid },
      { href: "/studio/waitlist", label: "타임·대기자", icon: Users },
      { href: "/studio/shuttle", label: "차량", icon: Bus },
      { href: "/studio/team", label: "선생님", icon: UsersRound },
    ],
  },
  {
    title: "설정",
    items: [
      { href: "/studio/academies", label: "학원 정보", icon: Building2 },
      { href: "/studio/plan", label: "요금제·이용료", icon: CreditCard },
      { href: "/studio/account", label: "내 계정", icon: UserRound },
      { href: "/studio/support", label: "운영팀에 요청", icon: LifeBuoy },
    ],
  },
];

function isActive(pathname: string, tab: TabItem) {
  return tab.exact ? pathname === tab.href : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
}

/** 넓은 화면(lg 이상)에서만 보이는 왼쪽 메뉴 */
function TeacherSidebar({ allowed }: { allowed: (href: string) => boolean }) {
  const pathname = usePathname();
  const signedIn = useAuth((state) => Boolean(state.user));
  const { academy } = useStudioAcademies(signedIn);
  return (
    <nav
      aria-label="강사 메뉴"
      className="fixed inset-y-0 left-0 z-50 hidden w-60 flex-col border-r border-line bg-surface lg:flex"
    >
      <Link href="/studio" className="px-6 pb-4 pt-6">
        <span className="block text-lg font-bold tracking-tight text-text-primary">에듀픽</span>
        {academy ? (
          <span className="mt-0.5 block truncate text-sm text-text-secondary">
            {academy.name} · {ROLE_LABEL[academy.myRole]}
          </span>
        ) : null}
      </Link>
      <div className="flex-1 overflow-y-auto px-3 pb-6">
        {sideGroups.map((group, index) => {
          const items = group.items.filter((item) => allowed(item.href));
          if (!items.length) return null;
          return (
            <div key={group.title ?? index} className={index ? "mt-5" : ""}>
              {group.title ? <p className="px-3 pb-1.5 text-xs font-semibold text-text-tertiary">{group.title}</p> : null}
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active = isActive(pathname, item);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex h-10 items-center gap-3 rounded-xl px-3 text-[15px] font-medium",
                          active ? "bg-primary-soft text-primary" : "text-text-secondary hover:bg-surface-muted hover:text-text-primary"
                        )}
                      >
                        <Icon size={18} strokeWidth={active ? 2.4 : 1.9} aria-hidden="true" />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );
}

/**
 * 강사 메뉴. 휴대폰·태블릿은 아래 탭 바, PC(lg 이상)는 왼쪽 메뉴.
 * 강사(TEACHER)에게는 수납 등 학원 관리자·관리자 화면을 숨긴다.
 */
export function TeacherNav() {
  const signedIn = useAuth((state) => Boolean(state.user));
  const { academy } = useStudioAcademies(signedIn);
  const allowed = (href: string) => !(academy && !canManage(academy) && MANAGER_ONLY.has(href));
  const tabs = teacherTabs.filter((tab) => allowed(tab.href));
  return (
    <>
      <div className="lg:hidden">
        <TabBar tabs={tabs} label="강사 메뉴" />
      </div>
      <TeacherSidebar allowed={allowed} />
    </>
  );
}
