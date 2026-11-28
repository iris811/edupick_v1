/** 화면 오류를 API(/v1/client-errors)로 보낸다. 실패해도 조용히 넘어간다 */
export function reportClientError(error: Error & { digest?: string }) {
  try {
    const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/v1";
    void fetch(`${base}/client-errors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        message: String(error.message || error.name || "Unknown error").slice(0, 500),
        stack: error.stack?.slice(0, 4000),
        url: typeof window !== "undefined" ? window.location.pathname.slice(0, 300) : undefined,
        digest: error.digest,
      }),
    }).catch(() => undefined);
  } catch {
    // 보고 실패는 무시
  }
}
