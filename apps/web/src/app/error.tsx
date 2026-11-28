"use client";

import { useEffect } from "react";
import { RotateCw } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { reportClientError } from "@/lib/report-error";

/** 화면에서 예상하지 못한 오류가 났을 때. 오류는 자동으로 보고한다 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);

  return (
    <main id="main-content" className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <p className="text-4xl" aria-hidden="true">😵</p>
      <h1 className="mt-4 text-xl font-bold text-text-primary">화면을 불러오지 못했어요</h1>
      <p className="mt-2 text-sm leading-6 text-text-secondary">
        잠시 후 다시 시도해 주세요. 문제가 계속되면 저희가 오류 기록을 보고 고칠게요.
      </p>
      <div className="mt-6 flex w-full gap-2">
        <ButtonLink href="/" variant="outline" className="flex-1">처음으로</ButtonLink>
        <Button className="flex-[1.4]" onClick={reset}>
          <RotateCw size={18} /> 다시 시도
        </Button>
      </div>
    </main>
  );
}
