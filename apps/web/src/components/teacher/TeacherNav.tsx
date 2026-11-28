"use client";

import { ClipboardList, Home, Megaphone, UserRound, WalletCards } from "lucide-react";
import { TabBar, type TabItem } from "@/components/ui/TabBar";

const teacherTabs: readonly TabItem[] = [
  { href: "/studio", label: "홈", icon: Home, exact: true },
  { href: "/studio/roster", label: "원생", icon: ClipboardList },
  { href: "/studio/billing", label: "수납", icon: WalletCards },
  { href: "/studio/notice", label: "공지", icon: Megaphone },
  { href: "/studio/account", label: "계정", icon: UserRound },
];

export function TeacherNav() {
  return <TabBar tabs={teacherTabs} label="강사 메뉴" />;
}
