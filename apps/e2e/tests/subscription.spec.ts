import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * 에듀픽 이용료: 요금 안내 페이지 → 원장 ‘요금제·이용료’(무료 체험) → 운영자가 학원 가격·체험 종료일을 정하고 이용료 작업을 돌림
 * → 원장이 청구서를 보고 ‘입금했어요’ → 운영자가 입금 확인 → 원장 화면에 ‘입금 완료’.
 * 자동 테스트 계정(.test) 학원은 원래 무료라, 운영자가 가격을 넣어 청구서를 만든다.
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const ADMIN_EMAIL = "e2e-admin@edupick.test";
const PASSWORD = "e2e-password-1";
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const todayKst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

async function account(request: APIRequestContext, email: string, name: string, phone: string) {
  const reg = await request.post(`${API_URL}/auth/register`, { data: { email, name, password: PASSWORD, phone, agreeTerms: true, role: "INSTRUCTOR" } });
  if (reg.ok()) return (await reg.json()).accessToken as string;
  const login = await request.post(`${API_URL}/auth/login`, { data: { email, password: PASSWORD } });
  expect(login.ok()).toBeTruthy();
  return (await login.json()).accessToken as string;
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "이메일로 로그인" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test("요금 안내 → 무료 체험 → 이용료 청구 → 입금했어요 → 운영자 입금 확인", async ({ browser, request, page }) => {
  // 공개 요금 안내
  await page.goto("/pricing");
  await expect(page.getByRole("heading", { name: "요금 안내" })).toBeVisible();
  await expect(page.getByText("월 29,000원")).toBeVisible();
  await expect(page.getByText("월 59,000원")).toBeVisible();

  const ownerEmail = `e2e-plan-${unique()}@edupick.test`;
  const ownerToken = await account(request, ownerEmail, "이용료 원장", "010-0000-0880");
  const adminToken = await account(request, ADMIN_EMAIL, "운영자", "010-0000-0879");
  const headers = { Authorization: `Bearer ${ownerToken}` };
  const adminHeaders = { Authorization: `Bearer ${adminToken}` };
  try {
    const academy = await (await request.post(`${API_URL}/academies`, { headers, data: { name: "이용료 테스트 수영", address: "서울 강남구 테헤란로 1", categories: ["수영"] } })).json();

    // 원장: 계정 → 요금제·이용료(무료 체험, 테스트 계정이라 무료)
    const owner = await browser.newPage();
    await signIn(owner, ownerEmail);
    await owner.goto("/studio/account");
    await owner.getByRole("link", { name: /요금제·이용료/ }).click();
    await expect(owner.getByText("무료 체험 중")).toBeVisible();
    await expect(owner.getByText("아직 청구된 이용료가 없어요")).toBeVisible();
    await expect(owner.getByRole("button", { name: "에듀픽 셔틀로 바꾸기 신청" })).toBeVisible();

    // 운영자: 학원 가격 29,000원, 체험을 오늘 끝냄 → 이용료 작업
    const update = await request.patch(`${API_URL}/admin/academies/${academy.id}/subscription`, {
      headers: adminHeaders,
      data: { reason: "자동 테스트: 청구 확인", customPrice: 29000, trialEndsAt: todayKst() },
    });
    expect(update.ok()).toBeTruthy();
    const run = await request.post(`${API_URL}/admin/billing/run`, { headers: adminHeaders });
    expect(run.ok()).toBeTruthy();
    expect((await run.json()).created).toBeGreaterThanOrEqual(1);

    // 원장: 청구서 → 입금했어요
    await owner.reload();
    await expect(owner.getByText("이용 중")).toBeVisible();
    await expect(owner.getByText("31,900원").first()).toBeVisible();
    await owner.getByRole("button", { name: "입금했어요" }).click();
    await owner.getByRole("dialog").getByLabel("입금자명").fill("이용료원장");
    await owner.getByRole("button", { name: "운영팀에 알리기" }).click();
    await expect(owner.getByText(/입금자명 ‘이용료원장’으로 알렸어요/)).toBeVisible();

    // 운영자: 이용료 화면에서 입금 확인
    const admin = await browser.newPage();
    await signIn(admin, ADMIN_EMAIL);
    await admin.goto("/admin/billing");
    const row = admin.getByRole("listitem").filter({ hasText: "이용료 테스트 수영" });
    await expect(row.getByText(/입금자명 이용료원장/)).toBeVisible();
    await row.getByRole("button", { name: "입금 확인" }).click();
    await admin.getByRole("dialog").getByRole("button", { name: "입금 확인" }).click();
    await expect(admin.getByText(/이용료 테스트 수영: 입금 확인/)).toBeVisible();

    // 운영자: 가입 퍼널에서 이 원장이 ‘원생 등록’ 전에 멈춘 것으로 보인다
    await admin.goto("/admin/pilot");
    await expect(admin.getByRole("heading", { name: "다음 단계 기준" })).toBeVisible();
    await expect(admin.getByRole("heading", { name: "가입 퍼널" })).toBeVisible();
    // 로컬 DB에 실제 학원이 있으면 테스트 계정이 빠져 있다
    const testChip = admin.getByRole("button", { name: "테스트 계정 포함" });
    if ((await testChip.getAttribute("aria-pressed")) !== "true") await testChip.click();
    await expect(testChip).toHaveAttribute("aria-pressed", "true");
    await expect(admin.getByText(/첫 입금 확인 전에 멈춘 강사/)).toBeVisible();
    const more = admin.getByRole("button", { name: /명 더 보기/ });
    if (await more.isVisible()) await more.click();
    const stuck = admin.getByRole("listitem").filter({ hasText: "이용료 테스트 수영" });
    await expect(stuck.getByText("다음: 원생 등록")).toBeVisible();
    await admin.close();

    // 원장: 입금 완료
    await owner.reload();
    await expect(owner.getByText("입금 완료")).toBeVisible();
    await owner.close();
  } finally {
    await request.delete(`${API_URL}/users/me`, { headers });
    await request.delete(`${API_URL}/users/me`, { headers: adminHeaders });
  }
});
