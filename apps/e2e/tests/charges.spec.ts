import { expect, test } from "@playwright/test";

/** 일회성 추가 청구: 반을 골라 대회비를 보내고, 학부모 결제 페이지에 항목 이름이 보이는지 확인한다 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10); // 지난달(정가, 이번 달 청구 대상)
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

test("추가 청구 만들기와 학부모 결제 안내", async ({ page, browser, request }) => {
  const email = `e2e-charge-${unique()}@edupick.test`;
  const password = "e2e-password-1";
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "청구 테스트", password, phone: "010-0000-0800", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  const academy = await (
    await request.post(`${API_URL}/academies`, { headers, data: { name: "해오름 FC", address: "서울 서초구 서초대로 1", categories: ["축구"] } })
  ).json();
  await request.patch(`${API_URL}/studio/academies/${academy.id}/bank-account`, {
    headers,
    data: { bankName: "테스트은행", bankAccount: "123-45-678901", bankHolder: "청구 테스트" },
  });
  const klass = await (
    await request.post(`${API_URL}/classes`, {
      headers,
      data: { academyId: academy.id, name: "U10", subject: "축구", maxStudents: 10, monthlyFee: 150000, schedules: [{ dayOfWeek: "SAT", startTime: "10:00", endTime: "11:00" }] },
    })
  ).json();
  for (const [name, phone] of [["김가온", "010-0000-0801"], ["이나래", "010-0000-0802"]]) {
    await request.post(`${API_URL}/studio/academies/${academy.id}/students`, { headers, data: { name, parentPhone: phone, classId: klass.id, startDate: STARTED } });
  }

  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "이메일로 로그인" }).click();
  await expect(page).toHaveURL(/\/studio$/);

  await page.getByRole("link", { name: "수납", exact: true }).click();
  await page.getByRole("tab", { name: /추가 청구/ }).click();
  await page.getByRole("button", { name: "추가 청구 만들기" }).click();

  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("항목 이름").fill("12월 대회 참가비");
  await sheet.getByLabel("금액(원)").fill("30000");
  await expect(sheet.getByText("이나래")).toBeVisible();
  // 한 명은 금액을 바꾼다
  await sheet.getByRole("button", { name: "이나래 금액 바꾸기" }).click();
  await sheet.getByLabel("이나래 금액").fill("20000");
  await sheet.getByLabel("이나래 금액").press("Enter");
  await expect(sheet.getByText("50,000원")).toBeVisible();
  await sheet.getByRole("button", { name: "2명에게 보내기" }).click();

  await expect(page.getByText(/12월 대회 참가비 · 2명에게 안내를 보냈어요/)).toBeVisible();
  await page.getByRole("button", { name: /12월 대회 참가비/ }).click();
  await expect(page.getByText("김가온")).toBeVisible();
  await expect(page.getByText("20,000원")).toBeVisible();

  // 학부모 결제 안내에 항목 이름이 보인다
  const charges = await (await request.get(`${API_URL}/studio/academies/${academy.id}/charges`, { headers })).json();
  const detail = await (await request.get(`${API_URL}/studio/charges/${charges[0].id}`, { headers })).json();
  const payUrl = detail.invoices.find((invoice: { student: { name: string } }) => invoice.student.name === "김가온").payUrl as string;
  const parent = await browser.newPage();
  await parent.goto(`/pay/${payUrl.split("/").pop()}`);
  await expect(parent.getByRole("heading", { name: "12월 대회 참가비 안내" })).toBeVisible();
  await expect(parent.getByText("30,000원")).toBeVisible();
  await parent.close();
});
