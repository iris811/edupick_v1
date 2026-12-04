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
    // 원생 열이 좁아져 이름이 세로로 쪼개지지 않는다(이름 한 줄 높이)
    const nameCell = await table.locator("tbody tr").first().locator("td").nth(1).boundingBox();
    expect(nameCell!.width).toBeGreaterThan(100);
    const nameBox = await table.locator("tbody tr").first().locator("td").nth(1).locator("span").first().boundingBox();
    expect(nameBox!.height).toBeLessThan(30);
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

test("PC 원생 추가: 붙여넣기 표에서 잘못된 칸 고치기", async ({ browser, request }) => {
  const email = `e2e-desktop-paste-${Date.now()}@edupick.test`;
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "피씨 원장", password: "e2e-password-1", phone: "010-0000-0730", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  try {
    const academy = await (
      await request.post(`${API_URL}/academies`, { headers, data: { name: "새싹 미술", address: "서울 송파구 올림픽로 1", categories: ["미술"] } })
    ).json();
    await request.post(`${API_URL}/classes`, { headers, data: { academyId: academy.id, name: "초급반", subject: "미술", maxStudents: 8, monthlyFee: 160000 } });
    await request.post(`${API_URL}/studio/academies/${academy.id}/students/bulk`, {
      headers,
      data: { students: [{ name: "이미있음", parentPhone: "010-0000-0731", startDate: "2026-11-02", monthlyFee: 150000 }] },
    });

    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel("이메일").fill(email);
    await page.getByLabel("비밀번호", { exact: true }).fill("e2e-password-1");
    await page.getByRole("button", { name: "이메일로 로그인" }).click();
    await expect(page).toHaveURL(/\/studio$/);
    await page.goto("/studio/roster");
    await page.getByRole("button", { name: "원생 추가" }).click();

    // PC는 엑셀 붙여넣기가 기본. 머리줄은 건너뛰고, 반 이름 열은 반으로 맞춘다
    const sheet = page.getByRole("dialog", { name: "원생 추가" });
    await sheet.getByLabel("붙여넣기").fill(
      [
        "이름\t학부모 휴대폰\t수업 시작일\t월 수강료\t반",
        "김하린\t010-1111-2222\t2026.11.28\t180,000\t초급반",
        "이서연\t02-123-4567\t2026-12-03",
        "박지호\t010-3333-4444\t다음주",
        "이미있음\t010-0000-0731\t2026-11-02",
        "최유나\t010-5555-6666\t11/20\t\t초급반",
      ].join("\n"),
    );
    await expect(sheet.getByText("5명")).toBeVisible();
    await expect(sheet.getByText("고칠 줄 3개")).toBeVisible();
    await expect(sheet.getByLabel("2행 수업 시작일")).toHaveValue("2026-11-28");
    await expect(sheet.getByLabel("2행 반")).toHaveValue(/.+/);
    await expect(sheet.getByText("휴대폰 번호(010…)가 아니에요")).toBeVisible();
    await expect(sheet.getByText("날짜를 읽을 수 없어요(예: 2026-11-28)")).toBeVisible();
    await expect(sheet.getByText("이미 등록된 원생이에요")).toBeVisible();
    await expect(sheet.getByRole("button", { name: "빨간 칸 3줄을 고치거나 빼 주세요" })).toBeDisabled();

    // 그 자리에서 고치고, 이미 있는 원생 줄은 뺀다
    await sheet.getByLabel("3행 학부모 휴대폰").fill("01077778888");
    await expect(sheet.getByLabel("3행 학부모 휴대폰")).toHaveValue("010-7777-8888");
    await sheet.getByLabel("4행 수업 시작일").fill("2026-12-01");
    await sheet.getByRole("button", { name: "5행 빼기" }).click();
    await expect(sheet.getByText("모두 등록할 수 있어요")).toBeVisible();
    await sheet.getByRole("button", { name: "4명 등록하기" }).click();
    await expect(page.getByText("4명을 등록했어요.")).toBeVisible();

    const table = page.getByRole("table");
    await expect(table.locator("tbody tr")).toHaveCount(5);
    await expect(table.getByRole("row", { name: /김하린/ })).toContainText("초급반");
    await expect(table.getByRole("row", { name: /김하린/ })).toContainText("180,000원");
    await expect(table.getByRole("row", { name: /최유나/ })).toContainText("160,000원"); // 수강료 비우면 반 수강료
  } finally {
    await context.close();
    await request.delete(`${API_URL}/users/me`, { headers });
  }
});

test("PC 추가 청구 표 · 출결·공지 두 칸 배치", async ({ browser, request }) => {
  const email = `e2e-desktop-extra-${Date.now()}@edupick.test`;
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "피씨 원장", password: "e2e-password-1", phone: "010-0000-0740", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  try {
    const academy = await (
      await request.post(`${API_URL}/academies`, { headers, data: { name: "한빛 축구", address: "서울 마포구 월드컵로 1", categories: ["축구"] } })
    ).json();
    await request.patch(`${API_URL}/studio/academies/${academy.id}/bank-account`, {
      headers,
      data: { bankName: "테스트은행", bankAccount: "123-45-678901", bankHolder: "피씨 원장" },
    });
    const started = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10);
    await request.post(`${API_URL}/studio/academies/${academy.id}/students/bulk`, {
      headers,
      data: {
        students: ["강하늘", "남바다", "도산들"].map((name, i) => ({ name, parentPhone: `010-0000-074${i + 1}`, monthlyFee: 100000, startDate: started })),
      },
    });
    const charge = await request.post(`${API_URL}/studio/academies/${academy.id}/charges`, { headers, data: { title: "겨울 대회비", amount: 30000, send: true } });
    expect(charge.ok()).toBeTruthy();
    const list = await (await request.get(`${API_URL}/studio/academies/${academy.id}/charges`, { headers })).json();
    const detail = await (await request.get(`${API_URL}/studio/charges/${list[0].id}`, { headers })).json();
    const nam = detail.invoices.find((invoice: { student: { name: string } }) => invoice.student.name === "남바다");
    await request.post(`${API_URL}/public/invoices/${nam.payUrl.split("/").pop()}/report`, { data: { depositorName: "남바다" } });

    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel("이메일").fill(email);
    await page.getByLabel("비밀번호", { exact: true }).fill("e2e-password-1");
    await page.getByRole("button", { name: "이메일로 로그인" }).click();
    await expect(page).toHaveURL(/\/studio$/);

    // 추가 청구 목록 표 → 항목 표 → 입금 알림 1건 입금 확인
    await page.goto("/studio/billing");
    await page.getByRole("tab", { name: "추가 청구" }).click();
    const row = page.getByRole("row", { name: /겨울 대회비/ });
    await expect(row).toContainText("0 / 3명");
    await expect(row).toContainText("입금 알림 1");
    await row.getByRole("button", { name: "겨울 대회비" }).click();
    const table = page.getByRole("table");
    await expect(table.locator("tbody tr")).toHaveCount(3);
    await table.getByRole("checkbox", { name: "남바다 고르기" }).check();
    await page.getByRole("region", { name: "고른 청구 한꺼번에 처리" }).getByRole("button", { name: "입금 확인 1건" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "입금 확인 1건" }).click();
    await expect(page.getByText(/1건 30,000원 입금 확인 완료/)).toBeVisible();

    // 출결: 날짜·요약은 왼쪽, 원생 목록은 오른쪽
    await page.getByRole("navigation", { name: "강사 메뉴" }).getByRole("link", { name: "출결", exact: true }).click();
    const dateNav = await page.getByRole("button", { name: "이전 날" }).boundingBox();
    const firstStudent = await page.getByRole("group", { name: "강하늘 출결" }).boundingBox();
    expect(dateNav && firstStudent && firstStudent.x > dateNav.x + 250).toBeTruthy();
    expect(dateNav && firstStudent && Math.abs(firstStudent.y - dateNav.y) < 300).toBeTruthy();
    // 원생 3명(홀수): 마지막 원생도 한 칸만 쓴다(두 줄 전체를 차지하지 않음)
    const firstRow = await page.locator("li", { has: page.getByRole("group", { name: "강하늘 출결" }) }).boundingBox();
    const lastRow = await page.locator("li", { has: page.getByRole("group", { name: "도산들 출결" }) }).boundingBox();
    expect(Math.abs(lastRow!.width - firstRow!.width)).toBeLessThan(4);
    await page.getByRole("button", { name: "강하늘 출석" }).click();
    await expect(page.getByRole("button", { name: "강하늘 출석" })).toHaveAttribute("aria-pressed", "true");
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/attendance-odd.png` });

    // 공지: 쓰기는 왼쪽, 보낸 공지는 오른쪽
    await page.getByRole("navigation", { name: "강사 메뉴" }).getByRole("link", { name: "공지", exact: true }).click();
    const compose = await page.getByLabel("제목").boundingBox();
    const sent = await page.getByRole("heading", { name: "보낸 공지" }).boundingBox();
    expect(compose && sent && sent.x > compose.x + 300 && Math.abs(sent.y - compose.y) < 200).toBeTruthy();
  } finally {
    await context.close();
    await request.delete(`${API_URL}/users/me`, { headers });
  }
});
