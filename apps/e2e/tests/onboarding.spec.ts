import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * 학원 첫 시작:
 * - 같은 학원(같은 대표 전화)을 또 만들려 하면 ‘이미 쓰는 학원’ → 합류 요청 → 학원 관리자가 승인 → 함께 쓴다
 * - 체험 학원으로 둘러보기(예시 데이터, 발송 안 됨)
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const PASSWORD = "e2e-password-1";
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

async function register(request: APIRequestContext, email: string, name: string, phone: string) {
  const reg = await request.post(`${API_URL}/auth/register`, { data: { email, name, password: PASSWORD, phone, agreeTerms: true, role: "INSTRUCTOR" } });
  expect(reg.ok()).toBeTruthy();
  return (await reg.json()).accessToken as string;
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "이메일로 로그인" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test("같은 학원은 합류 요청 → 승인, 체험 학원으로 둘러보기", async ({ browser, request }) => {
  test.setTimeout(150_000);
  const ownerEmail = `e2e-onb-owner-${unique()}@edupick.test`;
  const joinerEmail = `e2e-onb-joiner-${unique()}@edupick.test`;
  const academyPhone = `02${String(Date.now()).slice(-8)}`;
  const ownerToken = await register(request, ownerEmail, "먼저 만든 원장", "010-0000-0860");
  const joinerToken = await register(request, joinerEmail, "나중 온 실장", "010-0000-0861");
  try {
    await request.post(`${API_URL}/academies`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { name: "합류 테스트 발레", address: "서울 강남구 테헤란로 1", phone: academyPhone, categories: ["발레"], ownerTitle: "원장" },
    });

    // 실장이 같은 학원을 또 만들려 한다
    const joiner = await browser.newPage();
    await signIn(joiner, joinerEmail);
    await expect(joiner).toHaveURL(/\/studio\/start$/);
    await joiner.getByLabel("학원 이름").fill("발레 학원");
    await joiner.getByRole("button", { name: "발레", exact: true }).click();
    await joiner.getByLabel("주소").fill("서울 강남구 어딘가 2");
    await joiner.getByLabel("학원 대표 전화").fill(academyPhone);
    await joiner.getByRole("button", { name: "실장", exact: true }).click();
    await joiner.getByRole("button", { name: "학원 만들기" }).click();
    const dupSheet = joiner.getByRole("dialog", { name: "이미 에듀픽을 쓰는 학원 같아요" });
    await expect(dupSheet.getByText("합류 테스트 발레")).toBeVisible();
    await expect(dupSheet.getByText("서울 강남구")).toBeVisible();
    await dupSheet.getByRole("button", { name: "합류 요청" }).click();
    await expect(joiner.getByText(/합류 테스트 발레에 합류 요청을 보냈어요/)).toBeVisible();

    // 학원 관리자: 홈 할 일 → 선생님 화면에서 승인
    const owner = await browser.newPage();
    await signIn(owner, ownerEmail);
    await owner.goto("/studio");
    await owner.getByRole("link", { name: /합류 요청 1건/ }).click();
    await expect(owner.getByText("나중 온 실장")).toBeVisible();
    await owner.getByRole("button", { name: "승인" }).click();
    await expect(owner.getByText(/강사\(으\)로 승인했어요/)).toBeVisible();
    await expect(owner.getByText("실장", { exact: true })).toBeVisible();
    await owner.close();

    // 실장: 이제 그 학원을 쓴다
    await joiner.goto("/studio");
    await expect(joiner.getByRole("heading", { name: "홈" })).toBeVisible();
    await expect(joiner).toHaveURL(/\/studio$/);

    // 체험 학원으로 둘러보기
    await joiner.goto("/studio/start?new=1");
    await joiner.getByRole("button", { name: /먼저 체험 학원으로 둘러보기/ }).click();
    await joiner.getByRole("dialog").getByRole("button", { name: /축구/ }).click();
    await expect(joiner).toHaveURL(/\/studio$/, { timeout: 90_000 });
    await expect(joiner.getByText(/체험용 학원이에요/)).toBeVisible();
    await joiner.close();
  } finally {
    await request.delete(`${API_URL}/users/me`, { headers: { Authorization: `Bearer ${ownerToken}` } });
    await request.delete(`${API_URL}/users/me`, { headers: { Authorization: `Bearer ${joinerToken}` } });
  }
});
