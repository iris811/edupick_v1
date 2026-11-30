"use client";

import { CalendarCheck, ClipboardList, Home, Megaphone, WalletCards } from "lucide-react";
import { TabBar, type TabItem } from "@/components/ui/TabBar";
import { useAuth } from "@/lib/auth";
import { canManage, useStudioAcademies } from "@/lib/studio";

const teacherTabs: readonly TabItem[] = [
  { href: "/studio", label: "홈", icon: Home, exact: true },
  { href: "/studio/attendance", label: "출결", icon: CalendarCheck },
  { href: "/studio/billing", label: "수납", icon: WalletCards },
  { href: "/studio/roster", label: "원생", icon: ClipboardList },
  { href: "/studio/notice", label: "공지", icon: Megaphone },
];

/** 강사(TEACHER)에게는 수납 탭을 숨긴다(학원 관리자·관리자만) */
export function TeacherNav() {
  const signedIn = useAuth((state) => Boolean(state.user));
  const { academy } = useStudioAcademies(signedIn);
  const tabs = academy && !canManage(academy) ? teacherTabs.filter((tab) => tab.href !== "/studio/billing") : teacherTabs;
  return <TabBar tabs={tabs} label="강사 메뉴" />;
}
