import { ParentNav } from "@/components/parent/ParentNav";

/**
 * 학부모 앱 영역(/home, /discover, /calendar, /mypage) 공통 틀.
 * 1단계에서는 닫혀 있다: NEXT_PUBLIC_PARENT_APP=on 이 아니면 next.config의 redirects가 /parents로 보낸다.
 */
export default function ParentAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <main id="main-content" className="mx-auto max-w-lg pb-28">{children}</main>
      <ParentNav />
    </div>
  );
}
