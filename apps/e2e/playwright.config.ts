import { defineConfig, devices } from "@playwright/test";

/**
 * 핵심 흐름 자동 테스트.
 * - 먼저 API와 웹을 빌드해 둔다(`pnpm build:api`, `pnpm build:web`). 웹은 NEXT_PUBLIC_API_URL=http://localhost:4000/v1로 빌드한다.
 * - DB는 DATABASE_URL로 넘긴다(로컬 기본값: Docker의 5434). 테스트가 만든 계정은 끝날 때 회원 탈퇴로 지운다.
 * - 이미 띄워 둔 서버가 있으면 그대로 쓴다(CI에서는 새로 띄운다).
 */
const WEB_URL = process.env.E2E_WEB_URL ?? "http://localhost:3100";
const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./tests",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: WEB_URL,
    locale: "ko-KR",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] } },
    { name: "iphone-webkit", use: { ...devices["iPhone 13"] } },
  ],
  webServer: process.env.E2E_NO_SERVER
    ? undefined
    : [
        {
          command: "node dist/main",
          cwd: "../api",
          // 401이 와도 서버가 뜬 것으로 본다
          url: `${API_URL}/studio/messaging/status`,
          reuseExistingServer: !CI,
          timeout: 120_000,
          env: {
            PORT: "4000",
            DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://postgres:edupick123@localhost:5434/edupick",
            JWT_SECRET: process.env.JWT_SECRET ?? "e2e-jwt-secret",
            JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET ?? "e2e-jwt-refresh-secret",
            MESSAGING_PROVIDER: "mock",
            // admin.spec.ts가 쓰는 운영자 계정
            ADMIN_EMAILS: "e2e-admin@edupick.test",
            // 운영자 2단계 인증(휴대폰)은 자동 테스트에서만 끈다. 토큰 검사는 test/admin-auth.spec.ts
            ADMIN_2FA: "off",
            // 테스트마다 계정을 만들어 가입 호출 제한(1분 10회)에 걸리지 않게
            AUTH_RATE_LIMIT: "1000",
            WEB_BASE_URL: WEB_URL,
            // 화면 테스트는 시간대와 상관없이 돌아야 해서 순번대로 안내의 밤 시간 규칙을 끈다
            WAITLIST_QUIET_HOURS: "off",
          },
        },
        {
          command: "pnpm exec next start -p 3100",
          cwd: "../web",
          url: WEB_URL,
          reuseExistingServer: !CI,
          timeout: 120_000,
        },
      ],
});
