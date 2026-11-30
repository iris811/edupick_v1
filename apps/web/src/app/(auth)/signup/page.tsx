"use client";

import Link from "next/link";
import { startTransition, useMemo, useState, type FormEvent, Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock, Mail, MessageCircle, Phone, Sparkles, User } from "lucide-react";
import { PublicHeader } from "@/components/navigation/PublicHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { api } from "@/lib/api";
import { rememberNext, takeNext } from "@/lib/next-path";
import { useAuth } from "@/lib/auth";
import { getRoleHomePath, parseRoleParam } from "@/lib/role-ui";
import { formatPhoneInput } from "@/lib/phone";

interface RegisterResponse {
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

function SignupPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const login = useAuth((state) => state.login);
  const requestedRole = parseRoleParam(searchParams.get("role"));
  const nextParam = searchParams.get("next");
  useEffect(() => {
    rememberNext(nextParam);
  }, [nextParam]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copy = useMemo(
    () =>
      requestedRole === "INSTRUCTOR"
        ? {
            badge: "강사용",
            title: "강사 계정 만들기",
            description: "가입하면 바로 원생을 등록하고 이달 수강료 안내를 보낼 수 있습니다.",
            helper: "학부모님은 가입하지 않아도 됩니다. 연락처만 등록하면 카카오톡으로 안내를 받습니다.",
          }
        : {
            badge: "학부모 메인",
            title: "학부모 계정 만들기",
            description: "가입 후 바로 학원 탐색, 신청, 일정 확인, 원비 납부를 시작할 수 있습니다.",
            helper: "이메일이나 카카오 계정으로 편하게 가입할 수 있습니다.",
          },
    [requestedRole]
  );

  async function handleSignup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!agree) {
      setError("이용약관과 개인정보처리방침에 동의해 주세요.");
      return;
    }
    setSubmitting(true);
    setError(null);

    try {
      const response = await api.post<RegisterResponse>("/auth/register", {
        name,
        email,
        phone,
        password,
        role: requestedRole,
        agreeTerms: true,
      });

      login(response.user, {
        accessToken: response.accessToken,
        refreshToken: response.refreshToken,
      });

      startTransition(() => {
        router.push(takeNext() ?? getRoleHomePath(response.user.role));
      });
    } catch (signupError) {
      setError(
        signupError instanceof Error
          ? signupError.message
          : "회원가입 중 오류가 발생했습니다."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleKakaoSignup() {
    const kakaoKey =
      process.env.NEXT_PUBLIC_KAKAO_REST_API_KEY ??
      process.env.NEXT_PUBLIC_KAKAO_JS_KEY;

    if (!agree) {
      setError("이용약관과 개인정보처리방침에 동의해 주세요.");
      return;
    }
    if (!kakaoKey) {
      setError("지금은 카카오로 가입할 수 없어요. 이메일로 가입해 주세요.");
      return;
    }
    try {
      // 카카오 로그인 후 돌아오는 화면(/kakao/callback)에서 동의 여부를 함께 보낸다
      window.sessionStorage.setItem("edupick.agreeTerms", "1");
    } catch {
      // 저장이 막힌 브라우저: 동의 기록 없이 진행
    }

    const redirectUri = `${window.location.origin}/kakao/callback`;
    const authorizeUrl = new URL("https://kauth.kakao.com/oauth/authorize");
    authorizeUrl.searchParams.set("client_id", kakaoKey);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("state", requestedRole);

    window.location.href = authorizeUrl.toString();
  }

  const loginHref =
    requestedRole === "PARENT" ? "/login?role=PARENT" : "/login";

  return (
    <div className="relative min-h-screen overflow-hidden px-4 py-5 sm:py-6">
      <div className="mx-auto max-w-5xl">
        <PublicHeader />

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[0.96fr_1.04fr]">
          <div className="hidden space-y-5 rounded-3xl bg-surface p-7 shadow-card lg:block">
            <span className="inline-flex rounded-full bg-white px-4 py-2 text-xs font-semibold tracking-[0.12em] text-text-secondary">
              {copy.badge}
            </span>
            <h1 className="display-font text-4xl font-bold leading-[1.04] tracking-tight text-text-primary">
              {copy.title}
            </h1>
            <p className="max-w-lg text-sm leading-7 text-text-secondary">
              {copy.description}
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <Card className="bg-surface">
                <p className="text-xs font-semibold tracking-[0.12em] text-text-secondary">
                  일반 회원가입
                </p>
                <p className="mt-3 text-base font-semibold text-text-primary">
                  카카오 계정이 없어도 바로 가입할 수 있습니다
                </p>
              </Card>
              <Card className="bg-warning-soft">
                <p className="text-xs font-semibold tracking-[0.12em] text-text-secondary">
                  카카오 시작
                </p>
                <p className="mt-3 text-base font-semibold text-text-primary">
                  원하는 진입 경로에 맞춰 역할을 바로 생성합니다
                </p>
              </Card>
            </div>
          </div>

          <Card className="p-6 sm:p-8">
            <div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold tracking-[0.14em] text-text-secondary">
                    {copy.badge}
                  </p>
                  <h2 className="display-font mt-2 text-2xl font-bold tracking-tight text-text-primary">
                    {copy.title}
                  </h2>
                </div>
                <div className="rounded-full bg-warning-soft p-3 text-accent" aria-hidden="true">
                  <Sparkles size={18} />
                </div>
              </div>

              <p className="mt-4 text-sm leading-7 text-text-secondary">
                {copy.helper}
              </p>

              <form className="mt-6 space-y-3" onSubmit={handleSignup}>
                <label className="block">
                  <span className="text-sm font-medium text-text-secondary">이름</span>
                  <div className="mt-1.5 flex h-12 items-center gap-3 rounded-xl border border-line bg-surface px-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                    <User size={16} className="text-text-secondary" />
                    <input
                      type="text"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      className="w-full bg-transparent text-base text-text-primary outline-none placeholder:text-text-tertiary"
                      placeholder="이름을 입력해 주세요"
                      autoComplete="name"
                      required
                    />
                  </div>
                </label>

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
                  <span className="text-sm font-medium text-text-secondary">휴대폰</span>
                  <div className="mt-1.5 flex h-12 items-center gap-3 rounded-xl border border-line bg-surface px-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                    <Phone size={16} className="text-text-secondary" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(event) => setPhone(formatPhoneInput(event.target.value))}
                      className="w-full bg-transparent text-base text-text-primary outline-none placeholder:text-text-tertiary"
                      placeholder="숫자만 입력 (01012345678)"
                      autoComplete="tel"
                      inputMode="tel"
                      required
                    />
                  </div>
                  <span className="mt-1.5 block text-xs text-text-tertiary">비밀번호를 잊었을 때 이 번호로 인증번호를 보내요.</span>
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
                      placeholder="8자 이상 비밀번호"
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </div>
                </label>

                <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl bg-surface-muted px-4 py-3">
                  <input
                    type="checkbox"
                    checked={agree}
                    onChange={(event) => setAgree(event.target.checked)}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primary)]"
                  />
                  <span className="text-sm leading-6 text-text-secondary">
                    <b className="text-text-primary">[필수]</b>{" "}
                    <Link href="/terms" target="_blank" className="font-medium text-primary underline-offset-2 hover:underline">이용약관</Link>과{" "}
                    <Link href="/privacy" target="_blank" className="font-medium text-primary underline-offset-2 hover:underline">개인정보처리방침</Link>에 동의해요.
                  </span>
                </label>

                {error ? (
                  <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
                    {error}
                  </p>
                ) : null}

                <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                  {submitting ? "가입 중..." : "이메일로 회원가입"}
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
                  onClick={handleKakaoSignup}
                >
                  <MessageCircle size={20} aria-hidden="true" />
                  카카오로 빠르게 시작하기
                </Button>
              </div>

              <p className="mt-6 text-center text-sm text-text-secondary">
                이미 계정이 있나요?{" "}
                <Link href={loginHref} className="font-semibold text-primary">
                  로그인
                </Link>
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <SignupPageContent />
    </Suspense>
  );
}
