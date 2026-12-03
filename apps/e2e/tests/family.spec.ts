import { expect, test } from "@playwright/test";

/**
 * 학부모 페이지(/p/[token]): 형제 함께, 납부 내역, 공지, 교육비 납입증명서. 강사 엑셀 내보내기(원생·수납).
 * 준비는 API로 하고, 학부모 화면은 실제로 열어 본다.
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const kstNow = () => new Date(Date.now() + 9 * 3600e3);
const MONTH = kstNow().toISOString().slice(0, 7);
const YEAR = kstNow().getUTCFullYear();
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10);

test("학부모 페이지 · 납입증명서 · 엑셀 내보내기", async ({ browser, page, request }) => {
  const email = `e2e-family-${unique()}@edupick.test`;
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "가족 테스트", password: "e2e-password-1", phone: "010-0000-0600", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  try {
    const academy = await (
      await request.post(`${API_URL}/academies`, { headers, data: { name: "물빛 수영", address: "서울 강남구 테헤란로 2", categories: ["수영"] } })
    ).json();
    await request.patch(`${API_URL}/studio/academies/${academy.id}/bank-account`, {
      headers,
      data: { bankName: "테스트은행", bankAccount: "123-45-678901", bankHolder: "가족 테스트" },
    });
    const bulk = await request.post(`${API_URL}/studio/academies/${academy.id}/students/bulk`, {
      headers,
      data: {
        students: [
          { name: "박서준", parentPhone: "010-0000-0601", parentName: "박엄마", monthlyFee: 150000, startDate: STARTED },
          { name: "박서아", parentPhone: "010-0000-0601", parentName: "박엄마", monthlyFee: 120000, startDate: STARTED },
          { name: "남의집", parentPhone: "010-0000-0602", monthlyFee: 100000, startDate: STARTED },
        ],
      },
    });
    expect(bulk.ok()).toBeTruthy();

    // 이번 달 청구서를 보내고, 박서준 것만 입금 확인
    const gen = await request.post(`${API_URL}/studio/academies/${academy.id}/invoices/generate`, { headers, data: { month: MONTH, send: true } });
    expect(gen.ok()).toBeTruthy();
    const board = await (await request.get(`${API_URL}/studio/academies/${academy.id}/invoices?month=${MONTH}`, { headers })).json();
    const seojun = board.invoices.find((invoice: { student: { name: string } }) => invoice.student.name === "박서준");
    const paid = await request.patch(`${API_URL}/studio/invoices/${seojun.id}`, { headers, data: { status: "PAID", paidMethod: "BANK_TRANSFER" } });
    expect(paid.ok()).toBeTruthy();
    await request.post(`${API_URL}/studio/academies/${academy.id}/broadcasts`, { headers, data: { title: "수영복 준비 안내", content: "다음 주부터 수영모를 꼭 챙겨 주세요." } });

    // 강사: 학부모 페이지 링크
    const link = await (await request.get(`${API_URL}/studio/academies/${academy.id}/students/${seojun.studentId}/family-link`, { headers })).json();
    const path = new URL(link.url).pathname;
    expect(path).toMatch(/^\/p\//);

    // 학부모: 형제 둘이 보이고(다른 집 아이는 안 보임), 납부 내역·공지
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "우리 아이들 학원 소식" })).toBeVisible();
    await expect(page.getByRole("button", { name: /박서아/ })).toBeVisible();
    await expect(page.getByText("남의집")).toHaveCount(0);
    await expect(page.getByText("납부 완료")).toBeVisible();
    await page.getByText("수영복 준비 안내").click();
    await expect(page.getByText("다음 주부터 수영모를 꼭 챙겨 주세요.")).toBeVisible();

    // 동생으로 바꾸면 납부할 수강료가 보이고 결제 안내로 간다
    await page.getByRole("button", { name: /박서아/ }).click();
    await expect(page.getByRole("link", { name: /수강료 120,000원.*납부하기/ })).toBeVisible();
    await expect(page.getByText("학원이 입금을 확인한 수강료가 생기면")).toBeVisible();

    // 형으로 돌아와 납입증명서
    await page.getByRole("button", { name: /박서준/ }).click();
    await page.getByRole("link", { name: `${YEAR}년 교육비 납입증명서` }).click();
    await expect(page.getByRole("heading", { name: "교육비납입증명서" })).toBeVisible();
    await expect(page.getByText("물빛 수영").first()).toBeVisible();
    await expect(page.getByRole("cell", { name: "체육시설" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "150,000" }).first()).toBeVisible();
    await expect(page.getByRole("cell", { name: "교육비공제 신청용" })).toBeVisible();

    // 결제 안내에서도 학부모 페이지로 갈 수 있다
    const seoa = board.invoices.find((invoice: { student: { name: string } }) => invoice.student.name === "박서아");
    await page.goto(new URL(seoa.payUrl).pathname);
    await page.getByRole("link", { name: /학원 소식·납부 내역 보기/ }).click();
    await expect(page.getByRole("heading", { name: "우리 아이들 학원 소식" })).toBeVisible();

    // 강사: 엑셀 내보내기(원생·수납)
    const students = await request.get(`${API_URL}/studio/academies/${academy.id}/export/students`, { headers });
    expect(students.ok()).toBeTruthy();
    expect(students.headers()["content-type"]).toContain("spreadsheetml");
    expect(students.headers()["content-disposition"]).toContain(encodeURIComponent("물빛 수영_원생_"));
    expect((await students.body()).subarray(0, 2).toString()).toBe("PK");
    const invoices = await request.get(`${API_URL}/studio/academies/${academy.id}/export/invoices?from=${MONTH}&to=${MONTH}`, { headers });
    expect(invoices.ok()).toBeTruthy();
    expect((await invoices.body()).length).toBeGreaterThan(1000);
    const bad = await request.get(`${API_URL}/studio/academies/${academy.id}/export/invoices?from=${MONTH}&to=2000-01`, { headers });
    expect(bad.status()).toBe(400);

    // 강사 화면: 수납에서 엑셀 내려받기
    const teacher = await browser.newPage();
    await teacher.goto("/login");
    await teacher.getByLabel("이메일").fill(email);
    await teacher.getByLabel("비밀번호", { exact: true }).fill("e2e-password-1");
    await teacher.getByRole("button", { name: "이메일로 로그인" }).click();
    await expect(teacher).toHaveURL(/\/studio$/);
    await teacher.goto("/studio/billing");
    await teacher.getByRole("button", { name: "엑셀로 내려받기" }).click();
    const downloadPromise = teacher.waitForEvent("download");
    await teacher.getByRole("dialog").getByRole("button", { name: "내려받기" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^물빛 수영_수납_.*\.xlsx$/);
    await teacher.close();
  } finally {
    await request.delete(`${API_URL}/users/me`, { headers });
  }
});
