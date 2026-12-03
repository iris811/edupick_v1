import { TeacherNav } from "@/components/teacher/TeacherNav";

/**
 * 강사용 영역(/studio/*) 공통 틀.
 * 휴대폰: 가운데 한 줄 + 아래 탭 바. PC(lg 이상): 왼쪽 메뉴 + 넓은 본문(studio-shell로 아래 고정 버튼·알림 위치를 맞춘다).
 */
export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="studio-shell min-h-screen bg-background lg:pl-60">
      <main id="main-content" className="mx-auto max-w-lg pb-28 lg:max-w-5xl lg:px-6 lg:pb-32 lg:pt-4">{children}</main>
      <TeacherNav />
    </div>
  );
}
