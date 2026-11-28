"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { PublicHeader } from "@/components/navigation/PublicHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Notice } from "@/components/ui/Feedback";
import { Field, Input } from "@/components/ui/Field";
import { api } from "@/lib/api";

type Step = "email" | "code" | "done";

/** 비밀번호 재설정: 이메일 → 가입한 휴대폰으로 받은 인증번호 + 새 비밀번호 */
export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [passwordCheck, setPasswordCheck] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const requestCode = async (event?: FormEvent) => {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ message: string }>("/auth/password-reset/request", { email: email.trim() });
      setInfo(res.message);
      setStep("code");
    } catch (e) {
      setError(e instanceof Error ? e.message : "요청에 실패했어요.");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== passwordCheck) {
      setError("새 비밀번호가 서로 달라요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/password-reset/confirm", { email: email.trim(), code: code.trim(), newPassword: password });
      setStep("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "요청에 실패했어요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen px-4 py-5">
      <div className="mx-auto max-w-5xl">
        <PublicHeader />
      </div>
      <main id="main-content" className="mx-auto mt-6 max-w-md">
        <Card className="p-6 sm:p-8">
          {step === "done" ? (
            <div className="text-center">
              <CheckCircle2 size={40} className="mx-auto text-success" />
              <h1 className="mt-3 text-xl font-bold text-text-primary">비밀번호를 바꿨어요</h1>
              <p className="mt-1.5 text-sm text-text-secondary">새 비밀번호로 로그인해 주세요.</p>
              <Button size="lg" className="mt-6 w-full" onClick={() => router.push("/login")}>
                로그인하기
              </Button>
            </div>
          ) : (
            <>
              <h1 className="text-xl font-bold text-text-primary">비밀번호 재설정</h1>
              <p className="mt-1.5 text-sm leading-6 text-text-secondary">
                {step === "email"
                  ? "가입한 이메일을 입력하면, 가입할 때 적은 휴대폰으로 인증번호를 보내 드려요."
                  : "문자로 받은 인증번호 6자리와 새 비밀번호를 입력해 주세요. 인증번호는 10분 동안 쓸 수 있어요."}
              </p>

              {step === "email" ? (
                <form className="mt-6 space-y-4" onSubmit={requestCode}>
                  <Field label="이메일">
                    <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  </Field>
                  {error ? <Notice tone="danger">{error}</Notice> : null}
                  <Button type="submit" size="lg" className="w-full" disabled={busy || !email.trim()}>
                    {busy ? "보내는 중…" : "인증번호 받기"}
                  </Button>
                </form>
              ) : (
                <form className="mt-6 space-y-4" onSubmit={confirm}>
                  {info ? <Notice tone="info">{info}</Notice> : null}
                  <Field label="인증번호">
                    <Input
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="숫자 6자리"
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                      required
                    />
                  </Field>
                  <Field label="새 비밀번호" hint="8자 이상">
                    <Input type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
                  </Field>
                  <Field label="새 비밀번호 확인">
                    <Input type="password" autoComplete="new-password" minLength={8} value={passwordCheck} onChange={(e) => setPasswordCheck(e.target.value)} required />
                  </Field>
                  {error ? <Notice tone="danger">{error}</Notice> : null}
                  <Button type="submit" size="lg" className="w-full" disabled={busy || code.length !== 6 || password.length < 8}>
                    {busy ? "바꾸는 중…" : "비밀번호 바꾸기"}
                  </Button>
                  <Button variant="ghost" className="w-full" disabled={busy} onClick={() => requestCode()}>
                    인증번호 다시 받기
                  </Button>
                </form>
              )}

              <p className="mt-6 text-center text-sm text-text-secondary">
                가입할 때 휴대폰 번호를 적지 않았다면 {" "}
                <Link href="/terms#s13" className="font-medium text-primary">고객 문의</Link>로 알려 주세요.
              </p>
            </>
          )}
        </Card>
        <p className="mt-4 text-center text-sm">
          <Link href="/login" className="inline-flex min-h-10 items-center text-text-secondary hover:text-text-primary">
            로그인으로 돌아가기
          </Link>
        </p>
      </main>
    </div>
  );
}
