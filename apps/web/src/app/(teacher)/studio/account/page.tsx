"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronRight, ClipboardList, CreditCard, LogOut, Bus } from "lucide-react";
import { LoginRequiredCard } from "@/components/auth/LoginRequiredCard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmSheet, Notice } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { PageHeader, Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useProtectedPage } from "@/lib/use-protected-page";
import { formatPhoneInput } from "@/lib/phone";
import { PLANS } from "@/lib/plans";

interface UserProfile {
  id: string;
  email: string | null;
  name: string | null;
  phone: string | null;
  role: "PARENT" | "INSTRUCTOR";
  profileImageUrl: string | null;
  createdAt: string;
}

const manageLinks = [
  { href: "/studio/academies", label: "학원 정보", description: "학원 이름, 주소, 연락처", icon: Building2 },
  { href: "/studio/classes", label: "반 관리", description: "반별 시간표와 월 수강료", icon: ClipboardList },
  { href: "/studio/plan", label: "요금제·이용료", description: "지금 요금제, 무료 체험, 이용료 청구서와 입금", icon: CreditCard },
  { href: "/studio/shuttle", label: "차량", description: `노선·지도, 인솔 선생님 링크, 학부모 승하차 카톡(${PLANS.PLUS.label} 요금제)`, icon: Bus },
] as const;

/** 강사 계정: 내 정보 수정, 학원·반 관리로 이동, 로그아웃 */
export default function TeacherAccountPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { mounted, canUseProtectedApi } = useProtectedPage();
  const { setUser, logout } = useAuth();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [confirmLeave, setConfirmLeave] = useState(false);

  const profile = useQuery({
    queryKey: ["my-profile"],
    queryFn: () => api.get<UserProfile>("/users/me"),
    enabled: canUseProtectedApi,
  });

  useEffect(() => {
    if (!profile.data) return;
    setName(profile.data.name ?? "");
    setPhone(formatPhoneInput(profile.data.phone ?? ""));
  }, [profile.data]);

  const save = useMutation({
    mutationFn: () =>
      api.patch<UserProfile>("/users/me", { name: name.trim() || undefined, phone: phone.trim() || undefined }),
    onSuccess: (user) => {
      setUser(user);
      void queryClient.invalidateQueries({ queryKey: ["my-profile"] });
    },
  });

  const leave = useMutation({
    mutationFn: () => api.delete<{ ok: boolean }>("/users/me"),
    onSuccess: () => {
      logout();
      queryClient.clear();
      router.push("/");
    },
  });

  let body;
  if (!mounted) {
    body = <Skeleton className="mt-5 h-56" />;
  } else if (!canUseProtectedApi) {
    body = <LoginRequiredCard description="계정 정보는 로그인 후 볼 수 있어요." />;
  } else {
    body = (
      <>
        <Section title="학원 운영">
          <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
            {manageLinks.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link href={item.href} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-muted">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                      <Icon size={20} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold text-text-primary">{item.label}</span>
                      <span className="block text-sm text-text-secondary">{item.description}</span>
                    </span>
                    <ChevronRight size={18} className="text-text-tertiary" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="내 정보">
          <Card className="space-y-4">
            <Field label="이메일">
              <Input value={profile.data?.email ?? ""} disabled />
            </Field>
            <Field label="이름">
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="휴대폰" hint="비밀번호를 잊었을 때 인증번호를, 학원 관리자라면 에듀픽 이용료 안내를 이 번호로 보내요.">
              <Input inputMode="tel" placeholder="숫자만 입력 (01012345678)" value={phone} onChange={(e) => setPhone(formatPhoneInput(e.target.value))} />
            </Field>
            {save.isSuccess ? <Notice tone="success">저장했어요.</Notice> : null}
            {save.error instanceof Error ? <Notice tone="danger">{save.error.message}</Notice> : null}
            <Button variant="secondary" className="w-full" disabled={save.isPending || profile.isLoading} onClick={() => save.mutate()}>
              {save.isPending ? "저장 중…" : "내 정보 저장"}
            </Button>
          </Card>
        </Section>

        <p className="mt-6 flex justify-center gap-4 text-sm text-text-tertiary">
          <Link href="/terms" className="inline-flex min-h-10 items-center hover:text-text-primary">이용약관</Link>
          <Link href="/privacy" className="inline-flex min-h-10 items-center hover:text-text-primary">개인정보처리방침</Link>
        </p>
        <Button
          variant="ghost"
          className="mt-2 w-full"
          onClick={() => {
            logout();
            router.push("/");
          }}
        >
          <LogOut size={18} /> 로그아웃
        </Button>
        <button
          type="button"
          onClick={() => setConfirmLeave(true)}
          className="mx-auto mt-2 flex min-h-10 items-center px-3 text-sm text-text-tertiary hover:text-danger"
        >
          회원 탈퇴
        </button>
        <ConfirmSheet
          open={confirmLeave}
          tone="danger"
          title="정말 탈퇴할까요?"
          description={
            <>
              계정과 함께 등록한 학원, 원생·학부모 정보, 청구서, 발송 기록이 <b className="text-text-primary">모두 지워지고 되돌릴 수 없어요.</b>
              {leave.error instanceof Error ? <span className="mt-2 block text-danger">{leave.error.message}</span> : null}
            </>
          }
          confirmLabel={leave.isPending ? "지우는 중…" : "탈퇴하기"}
          busy={leave.isPending}
          onClose={() => setConfirmLeave(false)}
          onConfirm={() => leave.mutate()}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen px-4 pb-8">
      <PageHeader title="계정" backHref="/studio" backLabel="홈으로" />
      {body}
    </div>
  );
}
