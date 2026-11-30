"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminTitle } from "@/components/admin/AdminShell";
import { AuditList, type AuditRow } from "@/components/admin/AuditList";
import { Notice } from "@/components/ui/Feedback";
import { FilterChip } from "@/components/ui/FilterChip";
import { Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { errorText } from "@/lib/admin";

/** 운영자가 한 일: 수정(전·후·이유), 요청 처리, 오류 표시. ‘열람 포함’을 켜면 학원 상세를 연 기록까지 */
export default function AdminAuditPage() {
  const [views, setViews] = useState(false);
  const audit = useQuery({ queryKey: ["admin-audit", views], queryFn: () => api.get<AuditRow[]>("/admin/audit", { views: views ? "true" : undefined }) });
  return (
    <>
      <AdminTitle title="작업 기록" description="운영자가 고친 내용은 지우거나 바꿀 수 없게 남아요(최근 300건)." />
      <div className="mt-4">
        <FilterChip selected={views} onClick={() => setViews(!views)}>
          학원 열람 기록 포함
        </FilterChip>
      </div>
      {audit.error ? (
        <Notice tone="danger" className="mt-4">
          {errorText(audit.error)}
        </Notice>
      ) : null}
      {audit.isLoading ? <Skeleton className="mt-4 h-64" /> : null}
      {audit.data ? <AuditList rows={audit.data} empty="아직 기록이 없어요." showAcademy /> : null}
    </>
  );
}
