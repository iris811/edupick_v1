import { TeacherNav } from "@/components/teacher/TeacherNav";

/** 강사용 영역(/studio/*) 공통 틀 */
export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <main id="main-content" className="mx-auto max-w-lg pb-28">{children}</main>
      <TeacherNav />
    </div>
  );
}
