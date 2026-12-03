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
    const academy = await (
      await request.post(`${API_URL}/academies`, { headers, data: { name: "해오름 피아노", address: "서울 서초구 서초대로 3", categories: ["피아노"] } })
    ).json();
    const started = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10);
    await request.post(`${API_URL}/studio/academies/${academy.id}/students/bulk`, {
      headers,
      data: {
        students: [
          { name: "가나다", parentPhone: "010-0000-0711", monthlyFee: 150000, startDate: started },
          { name: "나라마", parentPhone: "010-0000-0712", monthlyFee: 250000, startDate: started },
          { name: "다바사", parentPhone: "010-0000-0713", monthlyFee: 200000, startDate: started },
        ],
      },
    });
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

    // 원생 표: 열 정렬, 여러 명 골라 한꺼번에 휴원, 줄을 누르면 원생 정보
    await menu.getByRole("link", { name: "원생", exact: true }).click();
    const table = page.getByRole("table");
    await expect(table.getByRole("columnheader", { name: "월 수강료" })).toBeVisible();
    const names = async () => (await table.locator("tbody tr td:nth-child(2)").allInnerTexts()).map((text) => text.replace(/[^가-힣]/g, ""));
    await expect.poll(names).toEqual(["가나다", "나라마", "다바사"]);
    await table.getByRole("button", { name: "월 수강료" }).click();
    await table.getByRole("button", { name: "월 수강료" }).click();
    await expect(table.getByRole("columnheader", { name: "월 수강료" })).toHaveAttribute("aria-sort", "descending");
    await expect.poll(names).toEqual(["나라마", "다바사", "가나다"]);
    await table.getByRole("checkbox", { name: "가나다 고르기" }).check();
    await table.getByRole("checkbox", { name: "나라마 고르기" }).check();
    const bulk = page.getByRole("region", { name: "고른 원생 한꺼번에 바꾸기" });
    await expect(bulk.getByText("2명 고름")).toBeVisible();
    await bulk.getByRole("button", { name: "휴원으로" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "바꾸기" }).click();
    await expect(page.getByText("2명을 휴원으로 바꿨어요.")).toBeVisible();
    await expect.poll(names).toEqual(["다바사"]); // 재원 탭에는 한 명만
    await page.getByRole("button", { name: /^휴원/ }).click();
    await expect.poll(names).toEqual(["나라마휴원", "가나다휴원"]); // 정렬(수강료 높은 순)은 탭을 바꿔도 유지
    await table.locator("tbody tr").first().locator("td").nth(5).click(); // 수강료 칸(연락처 칸은 전화 걸기)
    await expect(page.getByRole("dialog", { name: "나라마 정보" })).toBeVisible();
    await page.keyboard.press("Escape");

    // 본문은 휴대폰 폭(512px)보다 넓다
    const width = await page.locator("#main-content").evaluate((element) => element.getBoundingClientRect().width);
    expect(width).toBeGreaterThan(900);
  } finally {
    await context.close();
    await request.delete(`${API_URL}/users/me`, { headers });
  }
});

test("PC 수납 표: 여러 건 납부 안내·입금 확인", async ({ browser, request }) => {
  const email = `e2e-desktop-bill-${Date.now()}@edupick.test`;
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "피씨 원장", password: "e2e-password-1", phone: "010-0000-0720", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  try {
    const academy = await (
      await request.post(`${API_URL}/academies`, { headers, data: { name: "물결 수영", address: "서울 강남구 테헤란로 5", categories: ["수영"] } })
    ).json();
    await request.patch(`${API_URL}/studio/academies/${academy.id}/bank-account`, {
      headers,
      data: { bankName: "테스트은행", bankAccount: "123-45-678901", bankHolder: "피씨 원장" },
    });
    // 납부일을 늘 한 달 뒤쯤으로(오늘이 며칠이든 ‘납부 전’이 되게)
    const kst = new Date(Date.now() + 9 * 3600e3);
    const month = kst.toISOString().slice(0, 7);
    const due = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    const started = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10);
    await request.post(`${API_URL}/studio/academies/${academy.id}/students/bulk`, {
      headers,
      data: {
        students: [
          { name: "가온", parentPhone: "010-0000-0721", monthlyFee: 150000, startDate: started },
          { name: "나래", parentPhone: "010-0000-0722", monthlyFee: 120000, startDate: started },
          { name: "다솜", parentPhone: "010-0000-0723", monthlyFee: 100000, startDate: started },
        ],
      },
    });
    const gen = await request.post(`${API_URL}/studio/academies/${academy.id}/invoices/generate`, { headers, data: { month, dueDate: due, send: false } });
    expect(gen.ok()).toBeTruthy();

    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel("이메일").fill(email);
    await page.getByLabel("비밀번호", { exact: true }).fill("e2e-password-1");
    await page.getByRole("button", { name: "이메일로 로그인" }).click();
    await expect(page).toHaveURL(/\/studio$/);
    await page.goto("/studio/billing");

    // 안 보낸 3건 → 모두 골라 한 번에 납부 안내
    const table = page.getByRole("table");
    await expect(table.getByText("안 보냄").first()).toBeVisible();
    await table.getByRole("checkbox", { name: "보이는 청구 모두 고르기" }).check();
    const bulk = page.getByRole("region", { name: "고른 청구 한꺼번에 처리" });
    await expect(bulk.getByText("3건 고름")).toBeVisible();
    await expect(bulk.getByRole("button", { name: /다시 안내/ })).toHaveCount(0); // 납부일 전에는 다시 안내 없음
    await bulk.getByRole("button", { name: "납부 안내 3건" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "납부 안내 3건 보내기" }).click();
    await expect(page.getByText(/3명에게 납부 안내를 보냈어요/)).toBeVisible();

    // 납부 전 탭에서 두 건 입금 확인(학부모 알림 없이 받은 돈이라는 안내가 보인다)
    await page.getByRole("tab", { name: /납부 전/ }).click();
    await table.getByRole("checkbox", { name: "가온 고르기" }).check();
    await table.getByRole("checkbox", { name: "나래 고르기" }).check();
    await bulk.getByRole("button", { name: "입금 확인 2건" }).click();
    const dialog = page.getByRole("dialog", { name: "2건 270,000원을 입금 확인할까요?" });
    await expect(dialog.getByText(/학부모 입금 알림이 없는 2건/)).toBeVisible();
    await dialog.getByRole("button", { name: "입금 확인 2건" }).click();
    await expect(page.getByText(/2건 270,000원 입금 확인 완료/)).toBeVisible();
    await page.getByRole("tab", { name: /완납/ }).click();
    await expect(table.locator("tbody tr")).toHaveCount(2);

    // 되돌리기 → 다시 납부 전으로
    await page.getByRole("button", { name: "되돌리기" }).click();
    await expect(page.getByText("2건을 원래 상태로 되돌렸어요.")).toBeVisible();
    await page.getByRole("tab", { name: /납부 전/ }).click();
    await expect(table.locator("tbody tr")).toHaveCount(3);

    // 줄을 누르면 더보기(금액 바꾸기·취소 등)
    await table.locator("tbody tr").first().locator("td").nth(2).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  } finally {
    await context.close();
    await request.delete(`${API_URL}/users/me`, { headers });
  }
});
