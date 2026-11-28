/**
 * 학부모 차량 알림 페이지 전용 매니페스트. 홈 화면에 추가하면 이 아이의 차량 알림 화면으로 바로 열린다.
 * (iPhone은 홈 화면에 추가한 웹 앱에서만 웹 푸시를 받을 수 있다)
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return Response.json(
    {
      name: "에듀픽 차량 알림",
      short_name: "차량 알림",
      start_url: `/r/${token}`,
      scope: "/r/",
      display: "standalone",
      background_color: "#f2f4f6",
      theme_color: "#3182f6",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
