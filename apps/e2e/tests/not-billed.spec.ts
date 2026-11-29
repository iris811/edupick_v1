import { expect, test } from "@playwright/test";

/**
 * 이번 달 청구서가 없는 원생을 할 일에 따라 나눠 보여 준다.
 * - 지금 보낼 원생 → 홈 할 일 → 수납에서 바로 ‘납부 안내 보내기’ 시트
 * - 다음 달부터 수업 → 할 일 아님(홈에 안 뜸), 수납에 ‘할 일 없음’으로
 * - 수강료 없음 → 홈 할 일(원생 화면으로)
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10); // 지난달(정가, 이번 달 청구 대상)
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

test("청구서가 없는 원생: 지금 보낼 원생·다음 달 시작·수강료 없음", async ({ page, request }) => {
  const email = `e2e-nb-${unique()}@edupick.test`;
  const password = "e2e-password-1";
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "청구 테스트", password, phone: "010-0000-0870", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  const academy = await (
    await request.post(`${API_URL}/academies`, { headers, data: { name: "해오름 피아노", address: "서울 서초구 서초대로 1", categories: ["피아노"] } })
  ).json();
  await request.patch(`${API_URL}/studio/academies/${academy.id}/bank-account`, {
    headers,
    data: { bankName: "테스트은행", bankAccount: "123-45-678901", bankHolder: "청구 테스트" },
  });
  const kst = new Date(Date.now() + 9 * 3600e3);
  const month = kst.toISOString().slice(0, 7);
  const next = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
  // 이번 달 청구를 이미 한 원생(설정 완료 상태)
  await request.post(`${API_URL}/studio/academies/${academy.id}/students`, { headers, data: { name: "기존원생", parentPhone: "010-0000-0871", monthlyFee: 170000, startDate: STARTED } });
  await request.post(`${API_URL}/studio/academies/${academy.id}/invoices/generate`, { headers, data: { month, send: false } });
  // 그 뒤 등록한 원생 셋
  await request.post(`${API_URL}/studio/academies/${academy.id}/students`, { headers, data: { name: "지금보낼", parentPhone: "010-0000-0872", monthlyFee: 170000, startDate: STARTED } });
  await request.post(`${API_URL}/studio/academies/${academy.id}/students`, { headers, data: { name: "다음달시작", parentPhone: "010-0000-0873", monthlyFee: 170000, startDate: next } });
  await request.post(`${API_URL}/studio/academies/${academy.id}/students`, { headers, data: { name: "수강료없음", parentPhone: "010-0000-0874", startDate: STARTED } });

  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "이메일로 로그인" }).click();
  await expect(page).toHaveURL(/\/studio$/);

  // 홈: 지금 보낼 1명, 수강료 없음 1명. 다음 달 시작은 할 일이 아니다
  await expect(page.getByRole("link", { name: /납부 안내 안 보낸 원생 1명/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /수강료가 없는 원생 1명/ })).toBeVisible();

  // 할 일을 누르면 수납에서 바로 보내기 시트
  await page.getByRole("link", { name: /납부 안내 안 보낸 원생 1명/ }).click();
  const sheet = page.getByRole("dialog", { name: /납부 안내 보내기/ });
  await expect(sheet.getByText("지금보낼", { exact: true }).first()).toBeVisible();
  await expect(sheet.getByText(/다음 달부터 수업이라 이번 달에는 청구하지 않아요: 다음달시작/)).toBeVisible();
  // 납부기한이 이미 지난 10일이면 오늘부터 7일 뒤로 잡힌다
  // 납부일은 원생마다(학원 방식) 정해지고 미리보기 줄에 보인다
  await expect(sheet.getByText(/납부일 \d+월 \d+일/).first()).toBeVisible();
  await expect(sheet.getByText("알림톡 도착")).toBeVisible();
  await sheet.getByRole("button", { name: "1명에게 보내기" }).click();
  await expect(page.getByText(/1명에게 납부 안내를 보냈어요/)).toBeVisible();

  // 수납: 남은 두 묶음은 할 일이 다르게 보인다
  await expect(page.getByText(/부터 수업 시작 1명 · 할 일 없음/)).toBeVisible();
  await expect(page.getByText(/청구서를 보낼 때 자동으로 함께 들어가요/)).toBeVisible();
  await expect(page.getByText("수강료가 없어 청구할 수 없는 원생 1명")).toBeVisible();
  await expect(page.getByRole("link", { name: "원생 화면에서 수강료 넣기" })).toBeVisible();
});
