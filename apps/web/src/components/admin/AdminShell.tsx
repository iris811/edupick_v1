"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, ShieldAlert, ShieldCheck } from "lucide-react";
import { LoginRequiredCard } from "@/components/auth/LoginRequiredCard";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Layout";
import { Notice } from "@/components/ui/Feedback";
import { api, setAdmin2faToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useProtectedPage } from "@/lib/use-protected-page";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/admin", label: "현황", exact: true },
  { href: "/admin/academies", label: "학원" },
  { href: "/admin/requests", label: "요청" },
  { href: "/admin/billing", label: "이용료" },
  { href: "/admin/errors", label: "오류·발송" },
  { href: "/admin/audit", label: "작업 기록" },
  { href: "/admin/pilot", label: "파일럿 지표" },
] as const;

interface AdminMe {
  email: string;
  verified: boolean;
  twoFactorOff: boolean;
  phone: string | null;
  /** sms: 휴대폰 문자, mail: 운영자 메일(솔라피 연결 전), log: 메일 설정도 없어 서버 로그에만 */
  channel: "sms" | "mail" | "log";
}

/** 운영자 화면 틀: 로그인·운영자 확인(ADMIN_EMAILS)·휴대폰 2단계 인증, 위쪽 메뉴. PC에서 넓게, 휴대폰에서도 볼 수 있게 */
export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuth((state) => state.user);
  const logout = useAuth((state) => state.logout);
  const { mounted, canUseProtectedApi } = useProtectedPage();
  const me = useQuery({
    queryKey: ["admin-me", user?.id],
    queryFn: () => api.get<AdminMe>("/admin/me"),
    enabled: canUseProtectedApi,
    retry: false,
    staleTime: 5 * 60_000,
  });

  let body: ReactNode = children;
  if (!mounted || (canUseProtectedApi && me.isLoading)) body = <Skeleton className="mt-6 h-64" />;
  else if (me.data && !me.data.verified) body = <TwoFactor me={me.data} userId={user?.id} />;
  else if (!canUseProtectedApi) body = <LoginRequiredCard description="운영자 계정으로 로그인해 주세요." />;
  else if (me.error instanceof Error)
    body = /운영자|403|Forbidden/i.test(me.error.message) ? (
      <EmptyState
        className="mt-8"
        icon={<ShieldAlert size={22} />}
        title="운영자만 볼 수 있어요"
        description={`지금 로그인한 계정: ${user?.email ?? "이메일 없음(카카오 로그인 등)"}. 운영자 이메일(api 환경 변수 ADMIN_EMAILS)로 로그인해 주세요.`}
        action={
          <Button
            variant="outline"
            onClick={() => {
              logout();
              router.push("/login?next=/admin");
            }}
          >
            로그아웃하고 다른 계정으로
          </Button>
        }
      />
    ) : (
      <Notice tone="danger" className="mt-6">
        {me.error.message}
      </Notice>
    );

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 pt-3">
          <Link href="/admin" className="flex items-center gap-1.5 text-[15px] font-bold text-text-primary">
            <ShieldCheck size={18} className="text-primary" /> 에듀픽 운영
          </Link>
          {me.data ? <span className="ml-auto truncate text-xs text-text-tertiary">{me.data.email}</span> : null}
        </div>
        <nav aria-label="운영 메뉴" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 pb-1 pt-2">
          {NAV.map((item) => {
            const active = "exact" in item && item.exact ? pathname === item.href : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "shrink-0 rounded-lg px-3 py-2 text-sm font-semibold",
                  active ? "bg-primary-soft text-primary" : "text-text-secondary hover:bg-surface-muted hover:text-text-primary",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main id="main-content" className="mx-auto max-w-6xl px-4 pb-20 pt-5">
        {body}
      </main>
    </div>
  );
}

/** 페이지 제목 */
export function AdminTitle({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">{title}</h1>
        {description ? <p className="mt-1 text-sm text-text-secondary">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** 숫자 칸 */
export function StatCard({ label, value, sub, tone, href }: { label: string; value: string; sub?: string; tone?: "danger" | "warning"; href?: string }) {
  const inner = (
    <>
      <p className="text-sm text-text-secondary">{label}</p>
      <p className={cn("mt-1 text-2xl font-bold tabular-nums", tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-text-primary")}>{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-text-tertiary">{sub}</p> : null}
    </>
  );
  const cls = "block rounded-2xl bg-surface p-4 shadow-card";
  return href ? (
    <Link href={href} className={cn(cls, "hover:bg-surface-muted")}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** 인증번호로 한 번 더 확인(12시간 유지). 솔라피 연결 전에는 운영자 메일로 받는다 */
function TwoFactor({ me, userId }: { me: AdminMe; userId?: string }) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{ channel: AdminMe["channel"]; to: string } | null>(null);
  const byMail = me.channel === "mail";
  const send = useMutation({
    mutationFn: () => api.post<{ channel: AdminMe["channel"]; to: string }>("/admin/2fa/send", {}),
    onSuccess: setSent,
  });
  const verify = useMutation({
    mutationFn: () => api.post<{ token: string }>("/admin/2fa/verify", { code }),
    onSuccess: (data) => {
      setAdmin2faToken(data.token);
      void queryClient.invalidateQueries({ queryKey: ["admin-me", userId] });
    },
  });

  return (
    <div className="mx-auto mt-8 max-w-sm rounded-2xl bg-surface p-5 shadow-card">
      <KeyRound size={24} className="text-primary" />
      <h1 className="mt-2 text-lg font-bold text-text-primary">{byMail ? "메일로 한 번 더 확인할게요" : "휴대폰으로 한 번 더 확인할게요"}</h1>
      <p className="mt-1 text-sm leading-6 text-text-secondary">
        운영자 화면은 모든 학원의 학부모 연락처를 볼 수 있어서, 들어올 때마다 인증번호를 받아요. 확인하면 이 브라우저에서 12시간 동안 다시 묻지 않아요.
      </p>
      {!byMail && !me.phone ? (
        <Notice tone="danger" className="mt-4">
          이 계정에 휴대폰 번호가 없어요. 강사 화면 ‘계정’에서 휴대폰 번호를 넣은 뒤 다시 와 주세요.
        </Notice>
      ) : (
        <>
          <Button className="mt-4 w-full" variant={sent ? "outline" : "primary"} disabled={send.isPending} onClick={() => send.mutate()}>
            {send.isPending ? "보내는 중…" : sent ? "인증번호 다시 받기" : `${byMail ? me.email : me.phone}로 인증번호 받기`}
          </Button>
          <p className="mt-2 text-xs leading-5 text-text-tertiary">
            {sent
              ? sent.channel === "log"
                ? "문자 발송이 아직 연결되지 않았고 메일 설정(SMTP)도 없어서, 인증번호는 서버 기록에만 남아요."
                : `${sent.to}${sent.channel === "mail" ? " 메일함" : ""}으로 보냈어요. 10분 안에 넣어 주세요.${sent.channel === "mail" ? " 안 보이면 스팸함도 봐 주세요." : ""}`
              : byMail
                ? "문자 발송을 연결하기 전이라 인증번호는 운영자 메일로 보내요."
                : me.channel === "log"
                  ? "문자 발송이 아직 연결되지 않았어요. 메일 설정(SMTP)을 넣으면 메일로 받을 수 있어요."
                  : null}
          </p>
          <Field label="인증번호 6자리" className="mt-4">
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && code.length === 6 && verify.mutate()}
            />
          </Field>
          {send.error instanceof Error ? <Notice tone="danger" className="mt-3">{send.error.message}</Notice> : null}
          {verify.error instanceof Error ? <Notice tone="danger" className="mt-3">{verify.error.message}</Notice> : null}
          <Button size="lg" className="mt-3 w-full" disabled={code.length !== 6 || verify.isPending} onClick={() => verify.mutate()}>
            {verify.isPending ? "확인하는 중…" : "확인"}
          </Button>
        </>
      )}
    </div>
  );
}
