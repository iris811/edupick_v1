"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Notice } from "@/components/ui/Feedback";
import { Skeleton } from "@/components/ui/Layout";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";

/** 카카오 확인에서 돌아오는 곳: 인가 코드를 신청용 확인 토큰으로 바꾸고 신청 화면으로 돌아간다 */
function JoinKakaoContent() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const code = params.get("state") ?? "";

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const authCode = params.get("code");
    if (params.get("error") || !authCode || !code) {
      setError("카카오 확인을 마치지 못했어요. 신청 화면으로 돌아가 다시 시도해 주세요.");
      return;
    }
    fetch(`${BASE_URL}/public/join/${encodeURIComponent(code)}/kakao`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: authCode, redirectUri: `${window.location.origin}/join/kakao` }),
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "카카오 확인에 실패했어요.");
        try {
          window.sessionStorage.setItem(`edupick.join.${code}.kakao`, JSON.stringify({ token: body.applicantToken, nickname: body.nickname, at: Date.now() }));
        } catch {
          // 저장이 막히면 신청 화면에서 다시 확인해야 한다
        }
        router.replace(`/join/${code}`);
      })
      .catch((e: Error) => setError(e.message));
  }, [code, params, router]);

  return (
    <main id="main-content" className="mx-auto min-h-screen max-w-lg px-4 pt-10">
      {error ? (
        <>
          <Notice tone="danger">{error}</Notice>
          {code ? (
            <a href={`/join/${code}`} className="mt-4 block text-center text-sm font-semibold text-primary underline">
              신청 화면으로 돌아가기
            </a>
          ) : null}
        </>
      ) : (
        <>
          <p className="text-center text-sm text-text-secondary">카카오로 확인하는 중이에요…</p>
          <Skeleton className="mt-4 h-24" />
        </>
      )}
    </main>
  );
}

export default function JoinKakaoPage() {
  return (
    <Suspense fallback={<Skeleton className="m-4 h-24" />}>
      <JoinKakaoContent />
    </Suspense>
  );
}
