"use client";

import { usePathname } from "next/navigation";
import { Calendar, Home, Search, User } from "lucide-react";
import { TabBar, type TabItem } from "@/components/ui/TabBar";

const parentTabs: readonly TabItem[] = [
  { href: "/home", label: "홈", icon: Home },
  { href: "/discover", label: "탐색", icon: Search },
  { href: "/calendar", label: "일정", icon: Calendar },
  { href: "/mypage", label: "마이", icon: User },
];

export function ParentNav() {
  const pathname = usePathname();
  // 학원 상세 화면은 자체 하단 버튼을 쓰므로 탭을 숨긴다
  if (pathname.startsWith("/discover/")) return null;
  return <TabBar tabs={parentTabs} label="학부모 메뉴" />;
}
