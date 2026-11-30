import { AdminShell } from "@/components/admin/AdminShell";

/** 운영자 영역(/admin/*) 공통 틀 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
