import type { Metadata } from "next";

/**
 * 학부모 안내는 지금 메뉴에서 숨겨 둔다(2026-12-04). 학부모 계정·닫힌 학부모 앱 주소가 여기로 오므로 페이지는 남기고, 검색에만 안 잡히게 한다.
 */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function ParentsGuideLayout({ children }: { children: React.ReactNode }) {
  return children;
}
