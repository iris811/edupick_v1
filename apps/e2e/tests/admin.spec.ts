import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * 운영자 화면: 강사가 ‘운영팀에 요청하기’ → 운영자가 요청을 열고 학원에서 원생 번호를 고침(이유 필수, 수정 기록)
 * → 답변하고 완료 → 강사 화면에 답변이 보인다. 운영자가 아닌 계정은 /admin을 볼 수 없다.
 * 운영자 이메일은 playwright.config.ts의 ADMIN_EMAILS와 같다.
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const ADMIN_EMAIL = "e2e-admin@edupick.test";
const PASSWORD = "e2e-password-1";
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10);
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

async function account(request: APIRequestContext, email: string, name: string, phone: string) {
  const reg = await request.post(`${API_URL}/auth/register`, { data: { email, name, password: PASSWORD, phone, agreeTerms: true, role: "INSTRUCTOR" } });
  if (reg.ok()) return (await reg.json()).accessToken as string;
  // 지난 실행에서 남은 운영자 계정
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

test("학원 요청 → 운영자가 고치고 답변 → 강사가 답변을 본다", async ({ browser, request }) => {
  const teacherEmail = `e2e-support-${unique()}@edupick.test`;
  const teacherToken = await account(request, teacherEmail, "요청 원장", "010-0000-0870");
  const adminToken = await account(request, ADMIN_EMAIL, "운영자", "010-0000-0879");
  const headers = { Authorization: `Bearer ${teacherToken}` };
  try {
    const academy = await (await request.post(`${API_URL}/academies`, { headers, data: { name: "요청 테스트 피아노", address: "서울 서초구 서초대로 1", categories: ["피아노"] } })).json();
    await request.post(`${API_URL}/studio/academies/${academy.id}/students`, { headers, data: { name: "김가온", parentPhone: "010-0000-0871", startDate: STARTED } });

    // 강사: 운영팀에 요청하기
    const teacher = await browser.newPage();
    await signIn(teacher, teacherEmail);
    await teacher.goto("/studio");
    await teacher.getByRole("link", { name: /운영팀에 요청하기/ }).click();
    await teacher.getByRole("button", { name: "데이터 수정" }).click();
    await teacher.getByLabel("내용").fill("김가온 학부모 번호가 바뀌었어요. 010-0000-0872로 고쳐 주세요.");
    await teacher.getByRole("button", { name: "운영팀에 보내기" }).click();
    await expect(teacher.getByText(/보냈어요\. 운영팀이 확인하고/)).toBeVisible();
    await expect(teacher.getByText("접수", { exact: true })).toBeVisible();

    // 운영자: 요청 열기 → 학원 열어서 고치기
    const admin = await browser.newPage();
    await signIn(admin, ADMIN_EMAIL);
    await admin.goto("/admin/requests");
    await admin.getByRole("button", { name: /요청 테스트 피아노/ }).click();
    await admin.getByRole("link", { name: /학원 열어서 고치기/ }).click();
    await expect(admin.getByRole("heading", { name: "요청 테스트 피아노" })).toBeVisible();
    await expect(admin.getByText(/요청을 처리하는 중이에요/)).toBeVisible();

    // 새 학원 확인(하루 발송 상한 해제)
    await expect(admin.getByText(/새 학원 · 운영팀 확인 전/)).toBeVisible();
    await admin.getByLabel("확인 이유").fill("원장 통화로 확인");
    await admin.getByRole("button", { name: "확인하기" }).click();
    await expect(admin.getByText(/확인된 학원 ·/)).toBeVisible();
    await admin.getByRole("button", { name: "고치기" }).first().click();
    const sheet = admin.getByRole("dialog");
    await sheet.getByLabel("학부모 휴대폰").fill("010-0000-0872");
    await expect(sheet.getByLabel("수정 이유")).toHaveValue("학원 요청 처리");
    await sheet.getByRole("button", { name: "저장" }).click();
    await expect(admin.getByText(/김가온 원생 정보를 고쳤어요\(학부모 번호\)/)).toBeVisible();
    await expect(admin.getByText("010-0000-0872")).toBeVisible();

    // 수정 기록(전·후)
    await admin.getByRole("tab", { name: "수정 기록" }).click();
    await expect(admin.getByText("원생 정보 수정")).toBeVisible();
    await expect(admin.getByText(/학부모 번호: 01000000871 → 01000000872/)).toBeVisible();

    // 답변하고 완료
    await admin.goto("/admin/requests");
    await admin.getByRole("button", { name: /요청 테스트 피아노/ }).click();
    await admin.getByRole("dialog").getByLabel("학원에 보낼 답변").fill("김가온 학부모 번호를 010-0000-0872로 고쳤어요.");
    await admin.getByRole("button", { name: "답변하고 완료" }).click();
    await expect(admin.getByText("처리할 요청이 없어요")).toBeVisible();
    await admin.close();

    // 강사: 답변 확인
    await teacher.reload();
    await expect(teacher.getByText("완료", { exact: true })).toBeVisible();
    await expect(teacher.getByText("김가온 학부모 번호를 010-0000-0872로 고쳤어요.")).toBeVisible();

    // 운영자가 아니면 /admin을 볼 수 없다
    await teacher.goto("/admin");
    await expect(teacher.getByText("운영자만 볼 수 있어요")).toBeVisible();
    await teacher.close();
  } finally {
    await request.delete(`${API_URL}/users/me`, { headers });
    await request.delete(`${API_URL}/users/me`, { headers: { Authorization: `Bearer ${adminToken}` } });
  }
});
