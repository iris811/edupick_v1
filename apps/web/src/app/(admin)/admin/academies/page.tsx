"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, Search } from "lucide-react";
import { AdminTitle } from "@/components/admin/AdminShell";
import { StatusBadge } from "@/components/ui/Badge";
import { type AcademyPlan, planBadge } from "@/lib/plans";
import { Notice } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Field";
import { FilterChip } from "@/components/ui/FilterChip";
import { EmptyState, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { ago, dateOnly, errorText } from "@/lib/admin";

interface AcademyRow {
  id: string;
  name: string;
  status: "ACTIVE" | "INACTIVE";
  plan: AcademyPlan;
  categories: string[];
  isTest: boolean;
  verified: boolean;
  ownerName: string | null;
  ownerEmail: string | null;
  createdAt: string;
  members: number;
  activeStudents: number;
  openRequests: number;
  failed7d: number;
  lastActiveAt: string | null;
}

/** 학원 찾기: 학원명·학원 관리자 이름/이메일·전화, 원생 이름·학부모 번호로도 */
export default function AdminAcademiesPage() {
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  // 직접 고르기 전에는: 실제 학원이 없으면(데모뿐이면) 테스트·체험 학원도 보여 준다
  const [picked, setPicked] = useState<boolean | null>(null);
  const realCount = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => api.get<{ academies: { real: number } }>("/admin/overview"),
    staleTime: 60_000,
    select: (data) => data.academies.real,
  });
  const includeTest = picked ?? realCount.data === 0;
  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);

  const list = useQuery({
    queryKey: ["admin-academies", q, includeTest],
    queryFn: () => api.get<AcademyRow[]>("/admin/academies", { q: q || undefined, includeTest: includeTest ? "true" : undefined }),
    // 실제 학원 수를 알기 전에는 기다린다(빈 목록이 잠깐 보이지 않게)
    enabled: picked !== null || realCount.data !== undefined || realCount.isError,
  });

  return (
    <>
      <AdminTitle title="학원" description="학원명, 학원 관리자 이름·이메일·전화, 원생 이름이나 학부모 번호로 찾을 수 있어요." />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-64">
          <span className="sr-only">학원 찾기</span>
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
          <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="예: 해오름, kim@, 010-1234, 김가온" className="pl-10" />
        </label>
        <FilterChip selected={includeTest} onClick={() => setPicked(!includeTest)}>
          테스트·체험 학원 포함
        </FilterChip>
      </div>
      {picked === null && realCount.data === 0 ? (
        <p className="mt-2 text-xs text-text-tertiary">아직 실제 학원이 없어서 체험(데모)·테스트 학원을 함께 보여 드려요. 실제 학원이 생기면 기본으로 빠져요.</p>
      ) : null}

      {list.error ? (
        <Notice tone="danger" className="mt-4">
          {errorText(list.error)}
        </Notice>
      ) : null}
      {list.isLoading ? <Skeleton className="mt-4 h-72" /> : null}
      {list.data && list.data.length === 0 ? (
        <EmptyState className="mt-6" icon={<Building2 size={22} />} title={q ? "찾는 학원이 없어요" : "아직 학원이 없어요"} description={q ? "다른 말로 찾아보세요." : undefined} />
      ) : null}
      {list.data && list.data.length > 0 ? (
        <>
          <p className="mt-4 text-sm text-text-secondary">{list.data.length}곳{list.data.length === 200 ? "(최대 200곳까지 보여요. 더 좁혀 찾아 주세요)" : ""}</p>
          {/* PC: 표, 휴대폰: 카드 */}
          <div className="mt-2 hidden overflow-hidden rounded-2xl bg-surface shadow-card md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-surface-muted text-xs text-text-secondary">
                <tr>
                  <th className="px-4 py-2.5 font-medium">학원</th>
                  <th className="px-4 py-2.5 font-medium">학원 관리자</th>
                  <th className="px-3 py-2.5 text-right font-medium">재원생</th>
                  <th className="px-3 py-2.5 text-right font-medium">선생님</th>
                  <th className="px-3 py-2.5 font-medium">마지막 활동</th>
                  <th className="px-3 py-2.5 font-medium">살펴볼 것</th>
                  <th className="px-4 py-2.5 font-medium">가입</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.data.map((academy) => (
                  <tr key={academy.id} className="hover:bg-surface-muted">
                    <td className="px-4 py-2.5">
                      <Link href={`/admin/academies/${academy.id}`} className="font-semibold text-text-primary hover:text-primary">
                        {academy.name}
                      </Link>
                      <span className="ml-1.5 text-xs text-text-tertiary">{academy.categories.join("·")}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="block text-text-primary">{academy.ownerName ?? "–"}</span>
                      <span className="block text-xs text-text-tertiary">{academy.ownerEmail ?? ""}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{academy.activeStudents}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{academy.members}</td>
                    <td className="px-3 py-2.5 text-text-secondary">{ago(academy.lastActiveAt)}</td>
                    <td className="px-3 py-2.5">
                      <Flags academy={academy} />
                    </td>
                    <td className="px-4 py-2.5 text-text-tertiary">{dateOnly(academy.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="mt-2 space-y-2 md:hidden">
            {list.data.map((academy) => (
              <li key={academy.id}>
                <Link href={`/admin/academies/${academy.id}`} className="block rounded-2xl bg-surface px-4 py-3 shadow-card hover:bg-surface-muted">
                  <span className="block text-[15px] font-semibold text-text-primary">{academy.name}</span>
                  <span className="block text-sm text-text-secondary">
                    {academy.ownerName ?? "–"} · 재원생 {academy.activeStudents}명 · {ago(academy.lastActiveAt)}
                  </span>
                  <span className="mt-1.5 block">
                    <Flags academy={academy} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

function Flags({ academy }: { academy: AcademyRow }) {
  return (
    <span className="flex flex-wrap gap-1">
      {!academy.verified && !academy.isTest ? <StatusBadge tone="warning">확인 전</StatusBadge> : null}
      {academy.openRequests ? <StatusBadge tone="warning">요청 {academy.openRequests}</StatusBadge> : null}
      {academy.failed7d ? <StatusBadge tone="danger">발송 실패 {academy.failed7d}</StatusBadge> : null}
      {academy.status === "INACTIVE" ? <StatusBadge>중지</StatusBadge> : null}
      {academy.isTest ? <StatusBadge tone="info">테스트</StatusBadge> : null}
      {academy.plan !== "BASIC" ? <StatusBadge tone="info">{planBadge(academy.plan)}</StatusBadge> : null}
    </span>
  );
}
