"use client";

import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { joinUrlOf, useQrDataUrl } from "@/components/teacher/JoinLinkSheet";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Layout";
import { api } from "@/lib/api";
import { type JoinSettings, useStudioAcademies } from "@/lib/studio";
import { useProtectedPage } from "@/lib/use-protected-page";

/** 학원 입구에 붙이는 A4 대기 신청 QR 포스터. 인쇄할 때는 버튼·탭이 사라진다 */
export default function JoinPosterPage() {
  const { canUseProtectedApi } = useProtectedPage();
  const { academy } = useStudioAcademies(canUseProtectedApi);
  const settings = useQuery({
    queryKey: ["studio-join-settings", academy?.id],
    queryFn: () => api.get<JoinSettings>(`/studio/academies/${academy!.id}/join-settings`),
    enabled: Boolean(academy),
  });
  const link = settings.data?.enabled && settings.data.code ? joinUrlOf(settings.data.code) : null;
  const qr = useQrDataUrl(link, 640);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-white print:static print:overflow-visible">
      <div className="no-print flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <ButtonLink href="/studio/waitlist" variant="ghost" size="sm">
          ← 대기자 화면
        </ButtonLink>
        <Button size="sm" disabled={!qr} onClick={() => window.print()}>
          <Printer size={16} /> 인쇄하기
        </Button>
      </div>
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-[720px] flex-col items-center justify-center px-8 py-10 text-center print:min-h-0 print:py-0">
        {!settings.data ? (
          <Skeleton className="h-96 w-full" />
        ) : !link ? (
          <p className="text-base text-text-secondary">대기 신청 링크를 먼저 켜 주세요(타임·대기자 화면 → 대기 신청 링크).</p>
        ) : (
          <>
            <p className="text-2xl font-bold text-text-secondary">{academy?.name}</p>
            <h1 className="mt-3 text-5xl font-extrabold tracking-tight text-text-primary">수업 대기 신청</h1>
            <p className="mt-4 text-xl leading-8 text-text-secondary">
              원하는 요일·시간이 꽉 찼다면
              <br />
              QR을 찍어 대기를 신청해 주세요
            </p>
            {qr ? <img src={qr} alt="대기 신청 QR 코드" className="mt-8 h-80 w-80" /> : <Skeleton className="mt-8 h-80 w-80" />}
            <ol className="mt-8 space-y-2 text-left text-lg text-text-primary">
              <li>① 휴대폰 카메라로 QR 찍기</li>
              <li>② 원하는 타임 고르고 카카오로 확인</li>
              <li>③ 자리가 나면 순서대로 카카오톡으로 알려 드려요</li>
            </ol>
            <p className="mt-8 break-all text-sm text-text-tertiary">{link}</p>
          </>
        )}
      </div>
    </div>
  );
}
