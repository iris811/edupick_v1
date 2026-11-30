"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SearchX, UsersRound } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Feedback";
import { EmptyState, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useProtectedPage } from "@/lib/use-protected-page";
import { type AcademyRole, ROLE_LABEL, type StudioAcademy } from "@/lib/studio";

interface InviteInfo {
  academyId: string;
  academyName: string;
  ownerName: string;
  ownerTitle: string | null;
  role: AcademyRole;
  roleLabel: string;
  status: "OPEN" | "USED" | "EXPIRED";
  expiresAt: string;
}

const ROLE_HELP: Record<AcademyRole, string> = {
  OWNER: "",
  MANAGER: "학원 관리자와 같은 화면(수납·원생·공지·차량·대기)을 함께 써요.",
  TEACHER: "담당 반의 출결, 원생, 공지, 휴강 알림을 써요. 수납은 학원 관리자·관리자가 해요.",
};

/** ‘학원 관리자예요’·‘관리자예요’·‘강사예요’ */
const roleIs = (role: AcademyRole) => `${ROLE_LABEL[role]}예요`;

/** 선생님 초대 링크(/team/[code]). 로그인한 뒤 ‘들어가기’를 누르면 그 학원을 함께 쓴다 */
export default function TeamInvitePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { mounted, canUseProtectedApi } = useProtectedPage();
  const setUser = useAuth((state) => state.setUser);
  const logout = useAuth((state) => state.logout);
  const user = useAuth((state) => state.user);
  // 이미 이 학원 사람(원장 등)인 계정으로 열었는지: 원장 휴대폰에서 링크를 눌러 보면 아무도 추가되지 않는다
  const mine = useQuery({
    queryKey: ["studio-academies"],
    queryFn: () => api.get<StudioAcademy[]>("/studio/academies"),
    enabled: canUseProtectedApi,
  });
  const [alreadyNotice, setAlreadyNotice] = useState<string | null>(null);
  const info = useQuery({
    queryKey: ["team-invite", code],
    queryFn: () => api.get<InviteInfo>(`/public/team-invites/${encodeURIComponent(code)}`),
    retry: false,
  });

  const accept = useMutation({
    mutationFn: () =>
      api.post<{ academyId: string; academyName: string; role: AcademyRole; already: boolean }>(`/studio/team-invites/${encodeURIComponent(code)}/accept`),
    onSuccess: async (data) => {
      if (data.already) {
        setAlreadyNotice(`이 계정은 이미 ${data.academyName}의 ${roleIs(data.role)}. 새로 추가된 선생님은 없어요.`);
        return;
      }
      try {
        window.localStorage.setItem("edupick.studio.academyId", data.academyId);
      } catch {
        // 선택 기억은 못 해도 들어가기는 끝났다
      }
      // 학부모 계정이었다면 서버에서 선생님 계정으로 바뀐다
      try {
        setUser(await api.get<Parameters<typeof setUser>[0]>("/users/me"));
      } catch {
        // 다음 로그인 때 반영된다
      }
      await queryClient.invalidateQueries({ queryKey: ["studio-academies"] });
      router.push("/studio");
    },
  });

  const next = `/team/${code}`;
  const data = info.data;
  const existing = data ? mine.data?.find((item) => item.id === data.academyId) : undefined;
  const switchAccount = () => {
    logout();
    router.replace(`/login?role=INSTRUCTOR&next=${encodeURIComponent(next)}`);
  };

  return (
    <main className="mx-auto min-h-screen max-w-lg px-4 pb-10 pt-12">
      {info.isLoading || !mounted ? <Skeleton className="h-56" /> : null}
      {info.error ? (
        <EmptyState
          icon={<SearchX size={22} />}
          title="초대 링크를 찾을 수 없어요"
          description={info.error instanceof Error ? info.error.message : "학원에 새 링크를 받아 주세요."}
        />
      ) : null}
      {data && mounted ? (
        <Card>
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary" aria-hidden="true">
            <UsersRound size={24} />
          </span>
          <h1 className="mt-4 text-xl font-bold text-text-primary">{data.academyName}</h1>
          <p className="mt-1 text-[15px] text-text-secondary">
            {data.ownerName} {data.ownerTitle ?? ""}님이 <b className="text-text-primary">{ROLE_LABEL[data.role]}</b>(으)로 초대했어요.
          </p>
          <p className="mt-3 text-sm leading-6 text-text-secondary">{ROLE_HELP[data.role]}</p>

          {data.status !== "OPEN" ? (
            <Notice tone="warning" className="mt-4">
              {data.status === "USED" ? "이미 사용한 초대 링크예요." : "기한이 지난 초대 링크예요."} 학원에 새 링크를 받아 주세요.
            </Notice>
          ) : canUseProtectedApi && (existing || alreadyNotice) ? (
            <>
              <Notice tone="warning" className="mt-4">
                {alreadyNotice ?? `지금 로그인한 계정(${user?.name ?? ""}${user?.email ? ` · ${user.email}` : ""})은 이미 이 학원의 ${roleIs(existing!.myRole)}.`}{" "}
                초대받은 선생님이 <b>본인 휴대폰에서 링크를 열고, 선생님 계정으로 로그인(또는 가입)</b>해야 학원에 추가돼요.
              </Notice>
              <Button size="lg" variant="outline" className="mt-4 w-full" onClick={switchAccount}>
                로그아웃하고 다른 계정으로 들어가기
              </Button>
              <ButtonLink href="/studio" variant="ghost" className="mt-2 w-full">
                내 학원 화면으로
              </ButtonLink>
            </>
          ) : canUseProtectedApi ? (
            <>
              <p className="mt-4 rounded-xl bg-surface-muted px-4 py-3 text-sm text-text-secondary">
                지금 로그인: <b className="text-text-primary">{user?.name}</b>
                {user?.email ? ` · ${user.email}` : ""}
              </p>
              {accept.error instanceof Error ? (
                <Notice tone="danger" className="mt-4">
                  {accept.error.message}
                </Notice>
              ) : null}
              <Button size="lg" className="mt-5 w-full" disabled={accept.isPending} onClick={() => accept.mutate()}>
                {accept.isPending ? "들어가는 중…" : `${user?.name ?? "내"} 계정으로 들어가기`}
              </Button>
              <Button variant="ghost" className="mt-2 w-full" onClick={switchAccount}>
                내 계정이 아니에요 · 다른 계정으로
              </Button>
            </>
          ) : (
            <div className="mt-5 grid gap-2">
              <ButtonLink href={`/login?role=INSTRUCTOR&next=${encodeURIComponent(next)}`} size="lg" className="w-full">
                로그인하고 들어가기
              </ButtonLink>
              <ButtonLink href={`/signup?role=INSTRUCTOR&next=${encodeURIComponent(next)}`} variant="outline" size="lg" className="w-full">
                처음이에요 · 선생님 계정 만들기
              </ButtonLink>
              <p className="mt-1 text-center text-xs text-text-tertiary">가입하거나 로그인하면 이 화면으로 돌아와요. ‘들어가기’를 누르면 학원에 추가돼요.</p>
            </div>
          )}
        </Card>
      ) : null}
    </main>
  );
}
