"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Building2, Lock } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Feedback";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/Layout";
import { SwitchToTeacherCard } from "@/components/teacher/SwitchToTeacherCard";
import { LoginRequiredCard } from "@/components/auth/LoginRequiredCard";
import { useAuth } from "@/lib/auth";
import { isOperatorRole } from "@/lib/role-ui";
import { useProtectedPage } from "@/lib/use-protected-page";
import { canManage, ROLE_LABEL, type StudioAcademy, useMessagingStatus, useStudioAcademies } from "@/lib/studio";

interface StudioPageShellProps {
  title: string;
  description?: string;
  /** 뒤로가기 링크. 하단 탭으로 오가는 화면은 비워 둔다 */
  backHref?: string;
  action?: ReactNode;
  /** 학원 관리자·관리자만 쓰는 화면(수납·차량·대기·설정). 강사에게는 안내만 보인다 */
  managerOnly?: boolean;
  children: (academy: StudioAcademy) => ReactNode;
}

/**
 * 강사 화면 공통 틀: 로그인·역할 확인, 학원 선택, 발송 모드 안내.
 * children은 선택된 학원이 있을 때만 그린다.
 */
export function StudioPageShell({ title, description, backHref, action, managerOnly, children }: StudioPageShellProps) {
  const { mounted, canUseProtectedApi } = useProtectedPage();
  const user = useAuth((state) => state.user);
  const isOperator = isOperatorRole(user?.role);
  const enabled = canUseProtectedApi && isOperator;
  const { query, academies, academy, select } = useStudioAcademies(enabled);
  const status = useMessagingStatus(enabled);
  const router = useRouter();
  const noAcademy = enabled && query.isSuccess && academies.length === 0;
  useEffect(() => {
    if (noAcademy) router.replace("/studio/start");
  }, [noAcademy, router]);

  let body: ReactNode;
  if (!mounted || (enabled && query.isLoading)) {
    body = (
      <div className="mt-5 space-y-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-40" />
      </div>
    );
  } else if (!canUseProtectedApi) {
    body = <LoginRequiredCard description="강사 화면은 로그인 후 이용할 수 있어요." />;
  } else if (!isOperator) {
    body = <SwitchToTeacherCard />;
  } else if (query.error instanceof Error) {
    body = (
      <Notice tone="danger" className="mt-5">
        {query.error.message}
      </Notice>
    );
  } else if (!academy) {
    body = (
      <EmptyState
        className="mt-5"
        icon={<Building2 size={22} />}
        title="먼저 학원을 등록해 주세요"
        description="원생, 수납, 공지는 학원 단위로 관리해요. 학원 이름, 분야, 주소, 전화만 넣으면 바로 시작할 수 있어요."
        action={<ButtonLink href="/studio/start">학원 시작하기</ButtonLink>}
      />
    );
  } else if (managerOnly && !canManage(academy)) {
    body = (
      <EmptyState
        className="mt-5"
        icon={<Lock size={22} />}
        title="학원 관리자·관리자가 쓰는 화면이에요"
        description={`${academy.name}에서 ${ROLE_LABEL[academy.myRole]}는 담당 반의 출결, 원생, 공지를 볼 수 있어요.`}
        action={<ButtonLink href="/studio">홈으로</ButtonLink>}
      />
    );
  } else {
    body = children(academy);
  }

  return (
    <div className="min-h-screen px-4 pb-8">
      <PageHeader
        title={title}
        description={description}
        backHref={backHref}
        action={
          <div className="flex items-center gap-1">
          {academies.length > 1 && academy ? (
            <select
              value={academy.id}
              onChange={(event) => select(event.target.value)}
              className="h-10 max-w-[9.5rem] truncate rounded-xl border border-line bg-surface px-3 text-sm font-medium"
              aria-label="학원 선택"
            >
              {academies.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          ) : null}
          {action}
          </div>
        }
      />

      {enabled && academy && !academy.isDemo && !academy.verifiedAt && canManage(academy) ? (
        <Notice tone="info" className="mt-3 py-2">
          새 학원이에요 · 운영팀이 확인하기 전까지 학부모 메시지는 하루 50건까지 보낼 수 있어요(보통 1영업일 안에 확인해요)
        </Notice>
      ) : null}
      {enabled && academy?.isDemo ? (
        <Notice tone="info" className="mt-3 py-2">
          체험용 학원이에요 · 원생과 학부모는 예시이고, 카카오톡·문자는 실제로 나가지 않아요{" "}
          <a href="/studio/start?new=1" className="font-semibold underline">
            내 학원 만들기
          </a>
        </Notice>
      ) : enabled && status.data?.testMode ? (
        <Notice tone="warning" className="mt-3 py-2">
          테스트 모드 · 실제 카카오톡·문자는 나가지 않아요
        </Notice>
      ) : null}
      {enabled && status.data && !status.data.testMode && !status.data.alimtalkEnabled ? (
        <Notice tone="info" className="mt-3 py-2">
          카카오 알림톡 검수 전이라 지금은 같은 내용을 문자로 보내요.
        </Notice>
      ) : null}

      {body}
    </div>
  );
}
