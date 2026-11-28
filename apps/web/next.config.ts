import path from "node:path";
import type { NextConfig } from "next";

/**
 * 학부모 앱(탐색·일정·마이페이지)은 1단계에서 닫아 둔다.
 * 다시 열 때는 빌드 환경 변수 NEXT_PUBLIC_PARENT_APP=on 으로 빌드한다.
 * 학부모 링크 페이지(/pay/[token])는 항상 열려 있다.
 */
const parentAppEnabled = process.env.NEXT_PUBLIC_PARENT_APP === "on";
const closedParentPaths = ["/home", "/discover/:path*", "/calendar", "/mypage/:path*"];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Docker(Railway) 배포용 standalone 번들. Windows 로컬 빌드는 심볼릭 링크 권한 문제로 실패하므로 Dockerfile에서만 켠다
  output: process.env.NEXT_OUTPUT_STANDALONE === "1" ? "standalone" : undefined,
  outputFileTracingRoot: path.join(__dirname, "../.."),
  async redirects() {
    return [
      // 예전 강사 소개 페이지는 메인 소개 페이지로 합쳤다
      { source: "/instructor", destination: "/", permanent: false },
      ...(parentAppEnabled
        ? []
        : closedParentPaths.map((source) => ({ source, destination: "/parents", permanent: false }))),
    ];
  },
};

export default nextConfig;
