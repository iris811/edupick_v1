import type { Metadata, Viewport } from "next";
import { QueryProvider } from "@/lib/query-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "에듀픽 - 강사를 위한 공지·수납 도구",
  description:
    "원생 명단, 월 수강료 청구와 입금 확인, 미납 독촉, 공지 발송까지. 학부모는 가입 없이 카카오톡으로 받아 확인합니다.",
  keywords: ["학원 수납", "수강료 안내", "학원 공지", "레슨 관리", "에듀픽", "edupick"],
};

export const viewport: Viewport = {
  themeColor: "#f2f4f6",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="bg-background font-sans text-text-primary antialiased">
        <a href="#main-content" className="skip-link">
          본문으로 건너뛰기
        </a>
        <QueryProvider>
          <div className="app-shell">{children}</div>
        </QueryProvider>
      </body>
    </html>
  );
}
