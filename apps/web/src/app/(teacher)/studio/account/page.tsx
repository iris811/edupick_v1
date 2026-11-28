"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronRight, ClipboardList, LogOut } from "lucide-react";
import { LoginRequiredCard } from "@/components/auth/LoginRequiredCard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { PageHeader, Section, Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useProtectedPage } from "@/lib/use-protected-page";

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
] as const;

/** 강사 계정: 내 정보 수정, 학원·반 관리로 이동, 로그아웃 */
export default function TeacherAccountPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { mounted, canUseProtectedApi } = useProtectedPage();
  const { setUser, logout } = useAuth();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const profile = useQuery({
    queryKey: ["my-profile"],
    queryFn: () => api.get<UserProfile>("/users/me"),
    enabled: canUseProtectedApi,
  });

  useEffect(() => {
    if (!profile.data) return;
    setName(profile.data.name ?? "");
    setPhone(profile.data.phone ?? "");
  }, [profile.data]);

  const save = useMutation({
    mutationFn: () =>
      api.patch<UserProfile>("/users/me", { name: name.trim() || undefined, phone: phone.trim() || undefined }),
    onSuccess: (user) => {
      setUser(user);
      void queryClient.invalidateQueries({ queryKey: ["my-profile"] });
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
            <Field label="휴대폰" optional>
              <Input inputMode="tel" placeholder="010-0000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            {save.isSuccess ? <Notice tone="success">저장했어요.</Notice> : null}
            {save.error instanceof Error ? <Notice tone="danger">{save.error.message}</Notice> : null}
            <Button variant="secondary" className="w-full" disabled={save.isPending || profile.isLoading} onClick={() => save.mutate()}>
              {save.isPending ? "저장 중…" : "내 정보 저장"}
            </Button>
          </Card>
        </Section>

        <Button
          variant="ghost"
          className="mt-6 w-full"
          onClick={() => {
            logout();
            router.push("/");
          }}
        >
          <LogOut size={18} /> 로그아웃
        </Button>
      </>
    );
  }

  return (
    <div className="min-h-screen px-4 pb-8">
      <PageHeader title="계정" />
      {body}
    </div>
  );
}
