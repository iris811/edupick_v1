"use client";

import { CalendarCheck, ClipboardList, Home, Megaphone, WalletCards } from "lucide-react";
import { TabBar, type TabItem } from "@/components/ui/TabBar";

const teacherTabs: readonly TabItem[] = [
  { href: "/studio", label: "홈", icon: Home, exact: true },
  { href: "/studio/attendance", label: "출결", icon: CalendarCheck },
  { href: "/studio/billing", label: "수납", icon: WalletCards },
  { href: "/studio/roster", label: "원생", icon: ClipboardList },
  { href: "/studio/notice", label: "공지", icon: Megaphone },
];

export function TeacherNav() {
  return <TabBar tabs={teacherTabs} label="강사 메뉴" />;
}
