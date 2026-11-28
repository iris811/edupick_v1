"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  CalendarClock,
  ChevronRight,
  ClipboardList,
  Megaphone,
  UsersRound,
  WalletCards,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/Card";
import { LoginRequiredCard } from "@/components/auth/LoginRequiredCard";
import { useProtectedPage } from "@/lib/use-protected-page";
import { getRoleLabel, isOperatorRole } from "@/lib/role-ui";
import { api } from "@/lib/api";
import { currentMonth, type InvoiceBoard, monthLabel, useStudioAcademies, won } from "@/lib/studio";

const operatorQuickActions = [
  {
    href: "/studio/roster",
    title: "원생 명단",
    description: "학부모 가입 없이 연락처만으로 원생을 등록합니다. 엑셀 붙여넣기 지원.",
    icon: UsersRound,
  },
  {
    href: "/studio/billing",
    title: "월 수납",
    description: "청구서를 보내고, 입금을 확인하고, 미납은 바로 독촉합니다.",
    icon: WalletCards,
  },
  {
    href: "/studio/notice",
    title: "공지 보내기",
    description: "수업 변경이나 준비물 공지를 학부모 휴대폰으로 바로 보냅니다.",
    icon: Megaphone,
  },
  {
    href: "/studio/academies",
    title: "학원 관리",
    description: "학원 정보와 연락처를 관리합니다.",
    icon: Building2,
  },
  {
    href: "/studio/classes",
    title: "반 관리",
    description: "시간표, 정원, 수강료와 반 운영 상태를 관리합니다.",
    icon: ClipboardList,
  },
  {
    href: "/calendar",
    title: "운영 일정",
    description: "반 일정과 수업 시간을 주간/월간으로 검토합니다.",
    icon: CalendarClock,
  },
] as const;

export default function StudioPage() {
  const { mounted, canUseProtectedApi } = useProtectedPage();
  const user = useAuth((state) => state.user);

  const enabled = canUseProtectedApi && isOperatorRole(user?.role);
  const { academy } = useStudioAcademies(enabled);
  const month = currentMonth();
  const boardQuery = useQuery({
    queryKey: ["studio-invoices", academy?.id, month],
    queryFn: () => api.get<InvoiceBoard>(`/studio/academies/${academy!.id}/invoices`, { month }),
    enabled: enabled && Boolean(academy),
  });

  if (!mounted) {
    return (
      <div className="px-4 py-8">
        <div className="soft-card h-56 animate-pulse rounded-[34px]" />
      </div>
    );
  }

  if (!canUseProtectedApi) {
    return (
      <div className="px-4 py-8">
        <LoginRequiredCard description="운영 화면은 로그인 후 이용할 수 있습니다." />
      </div>
    );
  }

  if (!isOperatorRole(user?.role)) {
    return (
      <div className="px-4 py-8">
        <Card className="py-12 text-center">
          <h1 className="display-font text-xl font-bold tracking-[-0.04em] text-text-primary sm:text-2xl">
            운영 모드 전용 화면입니다
          </h1>
          <p className="mt-2 text-sm leading-7 text-text-secondary">
            설정에서 `강사 View`로 전환하면 이 화면을 사용할 수 있습니다.
          </p>
          <Link
            href="/mypage/settings"
            className="mt-6 inline-flex rounded-full bg-[linear-gradient(135deg,#84b9ff_0%,#69a8ff_100%)] px-5 py-3 text-sm font-semibold text-white shadow-[0_16px_30px_rgba(106,168,255,0.28)]"
          >
            설정으로 이동
          </Link>
        </Card>
      </div>
    );
  }

  const summary = boardQuery.data?.summary;

  return (
    <div className="min-h-screen px-4 pb-8 pt-5">
      <div className="soft-panel rounded-[30px] px-5 py-5">
        <span className="rounded-full bg-blue-50 px-3 py-1 text-[11px] font-semibold text-primary">
          {getRoleLabel(user?.role)} 모드
        </span>
        <h1 className="display-font mt-3 text-2xl font-bold tracking-[-0.05em] text-text-primary">
          {academy?.name ?? "강사 스튜디오"}
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-7 text-text-secondary">
          {academy
            ? `${monthLabel(month)} 수납 현황입니다.`
            : "학원을 등록하면 원생 명단, 월 수납, 공지 발송을 시작할 수 있습니다."}
        </p>

        <div className="mt-5 grid grid-cols-3 gap-2">
          <Card className="bg-[linear-gradient(180deg,#ffffff_0%,#f8fbff_100%)] text-center" padding="sm">
            <p className="text-xl font-bold text-primary sm:text-2xl">{academy?.activeStudentCount ?? 0}</p>
            <p className="mt-0.5 text-[11px] text-text-secondary">재원생</p>
          </Card>
          <Card className="bg-[linear-gradient(180deg,#ffffff_0%,#f7fff9_100%)] text-center" padding="sm">
            <p className="text-xl font-bold text-secondary sm:text-2xl">
              {summary?.paidCount ?? 0}
              <span className="text-xs text-text-secondary">/{summary?.count ?? 0}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-text-secondary">이번 달 완납</p>
          </Card>
          <Card className="bg-[linear-gradient(180deg,#ffffff_0%,#fffaf3_100%)] text-center" padding="sm">
            <p className="text-sm font-bold leading-8 text-accent">{won(summary?.outstandingAmount ?? 0)}</p>
            <p className="mt-0.5 text-[11px] text-text-secondary">미수금</p>
          </Card>
        </div>
        {summary && summary.reportedCount > 0 ? (
          <Link href="/studio/billing" className="mt-3 block rounded-[18px] bg-amber-50 px-4 py-3 text-xs font-medium text-accent">
            학부모 입금 알림 {summary.reportedCount}건 — 통장 확인 후 입금 확인을 눌러주세요 →
          </Link>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3">
        {operatorQuickActions.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href}>
              <Card className="rounded-[28px] bg-[linear-gradient(180deg,#ffffff_0%,#fafbfd_100%)] p-5">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-12 w-12 items-center justify-center rounded-[18px] bg-blue-50 text-primary">
                      <Icon size={20} />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-text-primary">{item.title}</p>
                      <p className="mt-1 text-xs leading-6 text-text-secondary">{item.description}</p>
                    </div>
                  </div>
                  <ChevronRight size={18} className="text-text-secondary" />
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
