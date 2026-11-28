"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft, FlaskConical } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { LoginRequiredCard } from "@/components/auth/LoginRequiredCard";
import { useAuth } from "@/lib/auth";
import { isOperatorRole } from "@/lib/role-ui";
import { useProtectedPage } from "@/lib/use-protected-page";
import { type StudioAcademy, useMessagingStatus, useStudioAcademies } from "@/lib/studio";

interface StudioPageShellProps {
  title: string;
  description: string;
  children: (academy: StudioAcademy) => ReactNode;
}

/**
 * 강사 도구 화면 공통 틀: 로그인/역할 확인, 학원 선택, 테스트 모드 배너.
 * children은 선택된 학원이 있을 때만 렌더링된다.
 */
export function StudioPageShell({ title, description, children }: StudioPageShellProps) {
  const { mounted, canUseProtectedApi } = useProtectedPage();
  const user = useAuth((state) => state.user);
  const isOperator = isOperatorRole(user?.role);
  const enabled = canUseProtectedApi && isOperator;
  const { query, academies, academy, select } = useStudioAcademies(enabled);
  const status = useMessagingStatus(enabled);

  let body: ReactNode;
  if (!mounted || (enabled && query.isLoading)) {
    body = <div className="soft-card mt-4 h-56 animate-pulse rounded-[30px]" />;
  } else if (!canUseProtectedApi) {
    body = <LoginRequiredCard description="강사 도구는 로그인 후 이용할 수 있습니다." />;
  } else if (!isOperator) {
    body = (
      <Card className="mt-4 py-10 text-center">
        <p className="font-semibold text-text-primary">강사 View 전용 화면입니다</p>
        <p className="mt-2 text-sm text-text-secondary">마이페이지 &gt; 설정에서 강사 View로 전환해 주세요.</p>
      </Card>
    );
  } else if (query.error instanceof Error) {
    body = <p className="mt-4 rounded-[18px] bg-rose-50 px-4 py-3 text-sm text-rose-500">{query.error.message}</p>;
  } else if (!academy) {
    body = (
      <Card className="mt-4 py-10 text-center">
        <p className="font-semibold text-text-primary">먼저 학원을 등록해 주세요</p>
        <p className="mt-2 text-sm text-text-secondary">원생·청구·공지는 학원 단위로 관리됩니다.</p>
        <Link href="/studio/academies" className="mt-4 inline-flex text-sm font-semibold text-primary">
          학원 등록하러 가기
        </Link>
      </Card>
    );
  } else {
    body = children(academy);
  }

  return (
    <div className="min-h-screen px-4 pb-8 pt-5">
      <div className="flex items-center gap-2">
        <Link
          href="/studio"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/80 shadow-[0_10px_18px_rgba(195,200,220,0.14)]"
          aria-label="스튜디오로 돌아가기"
        >
          <ChevronLeft size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="display-font text-xl font-bold tracking-[-0.04em] text-text-primary">{title}</h1>
          <p className="text-xs text-text-secondary">{description}</p>
        </div>
        {academies.length > 1 && academy ? (
          <select
            value={academy.id}
            onChange={(event) => select(event.target.value)}
            className="max-w-[9rem] truncate rounded-full border border-white/70 bg-white/80 px-3 py-2 text-xs"
            aria-label="학원 선택"
          >
            {academies.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {enabled && status.data?.testMode ? (
        <div className="mt-3 flex items-start gap-2 rounded-[18px] bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-700">
          <FlaskConical size={14} className="mt-0.5 shrink-0" />
          <span>테스트 모드입니다. 발송 기록은 남지만 실제 문자·알림톡은 나가지 않습니다.</span>
        </div>
      ) : null}
      {enabled && status.data && !status.data.testMode && !status.data.alimtalkEnabled ? (
        <div className="mt-3 rounded-[18px] bg-blue-50 px-4 py-3 text-xs leading-5 text-primary">
          카카오 채널 연동 전이라 문자(SMS/LMS)로 발송됩니다.
        </div>
      ) : null}

      {body}
    </div>
  );
}
