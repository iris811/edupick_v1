"use client";

import Link from "next/link";
import { startTransition, useMemo, useState, type FormEvent, Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock, Mail, MessageCircle, Sparkles } from "lucide-react";
import { PublicHeader } from "@/components/navigation/PublicHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { api } from "@/lib/api";
import { rememberNext, takeNext } from "@/lib/next-path";
import { useAuth } from "@/lib/auth";
import { getRoleHomePath, parseRoleParam } from "@/lib/role-ui";

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  isNewUser: boolean;
  user: {
    id: string;
    email: string | null;
    name: string | null;
    role: "PARENT" | "INSTRUCTOR";
    profileImageUrl: string | null;
  };
}

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const login = useAuth((state) => state.login);
  const requestedRole = parseRoleParam(searchParams.get("role"));
  const nextParam = searchParams.get("next");
  useEffect(() => {
    rememberNext(nextParam);
  }, [nextParam]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const entryCopy = useMemo(
    () =>
      requestedRole === "INSTRUCTOR"
        ? {
            badge: "강사용",
            titleFirstLine: "로그인하고",
            titleSecondLine: "이달 수납을 확인하세요",
            description:
              "원생 명단, 청구와 입금 확인, 미납 안내, 공지 발송을 한 곳에서 이어서 처리할 수 있습니다",
            primaryActionLabel: "강사 로그인",
            secondaryActionLabel: "강사 회원가입",
          }
        : {
            badge: "학부모 메인",
            titleFirstLine: "학부모 계정으로 로그인하면",
            titleSecondLine: "탐색과 일정 화면이 바로 열립니다",
            description:
              "주변 학원 비교부터 신청, 일정 확인, 원비 납부까지 한 곳에서 이어집니다",
            primaryActionLabel: "학부모 로그인",
            secondaryActionLabel: "학부모 회원가입",
          },
    [requestedRole]
  );

  const formCopy = useMemo(
    () =>
      requestedRole === "INSTRUCTOR"
        ? {
            badge: "강사 로그인",
            title: "계정 정보를 입력해 주세요",
            helper: "로그인 후 스튜디오 화면으로 바로 이동합니다",
          }
        : {
            badge: "학부모 로그인",
            title: "계정 정보를 입력해 주세요",
            helper: "로그인 후 학원 탐색과 일정 화면으로 바로 이동합니다",
          },
    [requestedRole]
  );

  async function handleEmailLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const response = await api.post<LoginResponse>("/auth/login", {
        email,
        password,
      });

      login(response.user, {
        accessToken: response.accessToken,
        refreshToken: response.refreshToken,
      });

      startTransition(() => {
        router.push(takeNext() ?? getRoleHomePath(response.user.role));
      });
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "로그인 중 오류가 발생했습니다."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleKakaoLogin() {
    // 카카오 로그인은 REST API 키로만 한다(JS 키는 지도용이라 대신 쓰면 카카오 오류 화면이 나온다)
    const kakaoKey = process.env.NEXT_PUBLIC_KAKAO_REST_API_KEY;

    if (!kakaoKey) {
      setError("지금은 카카오로 로그인할 수 없어요. 이메일로 로그인해 주세요.");
      return;
    }

    const redirectUri = `${window.location.origin}/kakao/callback`;
    const authorizeUrl = new URL("https://kauth.kakao.com/oauth/authorize");
    authorizeUrl.searchParams.set("client_id", kakaoKey);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("state", requestedRole);

    window.location.href = authorizeUrl.toString();
  }

  const signupHref =
    requestedRole === "PARENT" ? "/signup?role=PARENT" : "/signup";

  return (
    <div className="relative min-h-screen overflow-hidden px-4 py-5 sm:py-6">
      <div className="mx-auto max-w-5xl">
        <PublicHeader />

        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1.02fr_0.98fr]">
          <Card className="hidden p-6 sm:p-7 lg:block">
            <span className="inline-flex rounded-full bg-primary-soft px-4 py-2 text-xs font-semibold tracking-[0.14em] text-primary">
              {entryCopy.badge}
            </span>
            <h1 className="display-font mt-4 text-3xl font-bold leading-[1.06] tracking-tight text-text-primary sm:text-4xl">
              {entryCopy.titleFirstLine}
              <br />
              {entryCopy.titleSecondLine}
            </h1>
            <p className="max-w-lg text-sm leading-7 text-text-secondary">
              {entryCopy.description}
            </p>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link
                href="#login-form"
                className="inline-flex h-14 items-center justify-center rounded-2xl bg-primary px-6 text-base font-semibold text-white"
              >
                {entryCopy.primaryActionLabel}
              </Link>
              <Link
                href={signupHref}
                className="inline-flex h-14 items-center justify-center rounded-2xl border border-line bg-surface px-6 text-base font-semibold text-text-primary"
              >
                {entryCopy.secondaryActionLabel}
              </Link>
            </div>
          </Card>

          <Card id="login-form" className="p-6 sm:p-8">
            <div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold tracking-[0.14em] text-text-secondary">
                    {formCopy.badge}
                  </p>
                  <h2 className="display-font mt-2 text-2xl font-bold tracking-tight text-text-primary">
                    {formCopy.title}
                  </h2>
                </div>
                <div className="rounded-full bg-warning-soft p-3 text-accent" aria-hidden="true">
                  <Sparkles size={18} />
                </div>
              </div>

              <p className="mt-4 text-sm leading-7 text-text-secondary">
                {formCopy.helper}
              </p>

              <form className="mt-6 space-y-3" onSubmit={handleEmailLogin}>
                <label className="block">
                  <span className="text-sm font-medium text-text-secondary">이메일</span>
                  <div className="mt-1.5 flex h-12 items-center gap-3 rounded-xl border border-line bg-surface px-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                    <Mail size={16} className="text-text-secondary" />
                    <input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      className="w-full bg-transparent text-base text-text-primary outline-none placeholder:text-text-tertiary"
                      placeholder="name@example.com"
                      autoComplete="email"
                      required
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="text-sm font-medium text-text-secondary">비밀번호</span>
                  <div className="mt-1.5 flex h-12 items-center gap-3 rounded-xl border border-line bg-surface px-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                    <Lock size={16} className="text-text-secondary" />
                    <input
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className="w-full bg-transparent text-base text-text-primary outline-none placeholder:text-text-tertiary"
                      placeholder="비밀번호를 입력해 주세요"
                      autoComplete="current-password"
                      required
                    />
                  </div>
                </label>
                <div className="-mt-1 flex justify-end">
                  <Link href="/forgot-password" className="inline-flex min-h-10 items-center text-sm font-medium text-text-secondary hover:text-primary">
                    비밀번호를 잊으셨나요?
                  </Link>
                </div>

                {error ? (
                  <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
                    {error}
                  </p>
                ) : null}

                <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                  {submitting ? "로그인 중..." : "이메일로 로그인"}
                </Button>
              </form>

              <div className="mt-5">
                <p className="text-center text-xs font-semibold tracking-[0.14em] text-text-secondary">
                  또는
                </p>
                <Button
                  variant="kakao"
                  size="lg"
                  className="mt-3 w-full gap-2"
                  onClick={handleKakaoLogin}
                >
                  <MessageCircle size={20} aria-hidden="true" />
                  카카오로 계속하기
                </Button>
              </div>

              <p className="mt-6 text-center text-sm text-text-secondary">
                아직 계정이 없나요?{" "}
                <Link href={signupHref} className="font-semibold text-primary">
                  회원가입
                </Link>
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <LoginPageContent />
    </Suspense>
  );
}
