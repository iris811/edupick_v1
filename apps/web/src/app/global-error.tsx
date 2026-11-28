"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-error";

/** 최상위 레이아웃까지 깨졌을 때. 스타일이 없을 수 있어 최소한의 인라인 스타일만 쓴다 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);

  return (
    <html lang="ko">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f2f4f6", color: "#191f28" }}>
        <main style={{ maxWidth: 420, margin: "0 auto", padding: "120px 16px", textAlign: "center" }}>
          <h1 style={{ fontSize: 20 }}>서비스에 문제가 생겼어요</h1>
          <p style={{ fontSize: 14, color: "#4e5968", lineHeight: 1.6 }}>잠시 후 다시 시도해 주세요.</p>
          <button
            onClick={reset}
            style={{ marginTop: 20, height: 48, padding: "0 24px", border: 0, borderRadius: 12, background: "#3182f6", color: "#fff", fontSize: 15, fontWeight: 600 }}
          >
            다시 시도
          </button>
        </main>
      </body>
    </html>
  );
}
