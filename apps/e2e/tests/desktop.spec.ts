import { expect, test } from "@playwright/test";

/** PC(넓은 화면) 강사 화면: 왼쪽 메뉴로 오가고, 아래 탭 바는 없다. 휴대폰 화면은 다른 테스트가 본다. */
const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";

test("PC 강사 화면: 왼쪽 메뉴", async ({ browser, request }) => {
  const email = `e2e-desktop-${Date.now()}@edupick.test`;
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "피씨 원장", password: "e2e-password-1", phone: "010-0000-0700", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  try {
    await request.post(`${API_URL}/academies`, { headers, data: { name: "해오름 피아노", address: "서울 서초구 서초대로 3", categories: ["피아노"] } });
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel("이메일").fill(email);
    await page.getByLabel("비밀번호", { exact: true }).fill("e2e-password-1");
    await page.getByRole("button", { name: "이메일로 로그인" }).click();
    await expect(page).toHaveURL(/\/studio$/);

    const menu = page.getByRole("navigation", { name: "강사 메뉴" });
    await expect(menu).toHaveCount(1); // 아래 탭 바는 숨고 왼쪽 메뉴만
    await expect(menu.getByText("해오름 피아노 · 학원 관리자")).toBeVisible();
    await menu.getByRole("link", { name: "원생", exact: true }).click();
    await expect(page).toHaveURL(/\/studio\/roster$/);
    await expect(menu.getByRole("link", { name: "원생", exact: true })).toHaveAttribute("aria-current", "page");
    await menu.getByRole("link", { name: "요금제·이용료" }).click();
    await expect(page).toHaveURL(/\/studio\/plan$/);
    await menu.getByRole("link", { name: "선생님" }).click();
    await expect(page).toHaveURL(/\/studio\/team$/);

    // 본문은 휴대폰 폭(512px)보다 넓다
    const width = await page.locator("#main-content").evaluate((element) => element.getBoundingClientRect().width);
    expect(width).toBeGreaterThan(900);
  } finally {
    await context.close();
    await request.delete(`${API_URL}/users/me`, { headers });
  }
});
