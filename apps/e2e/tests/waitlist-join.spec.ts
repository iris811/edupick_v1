import { expect, test } from "@playwright/test";

/**
 * 대기자 C단계: 강사가 대기 신청 링크를 켜고, 학부모가 링크로 직접 신청 → 강사 화면에 ‘새 신청’ →
 * 학부모가 ‘내 대기 확인’에서 취소. (카카오 확인은 실제 로그인이 필요해서, 설정에서 ‘카카오로 확인한 신청만 받기’를 끄고 확인 없이 받는다)
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DOW = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

test("대기 신청 링크로 학부모 직접 신청", async ({ page, browser, request }) => {
  const email = `e2e-join-${unique()}@edupick.test`;
  const password = "e2e-password-1";
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "신청 테스트", password, phone: "010-0000-0995", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  const academy = await (
    await request.post(`${API_URL}/academies`, { headers, data: { name: "물빛 수영", address: "서울 서초구 서초대로 1", categories: ["수영"] } })
  ).json();
  const dow = DOW[new Date(Date.now() + 9 * 3600e3).getUTCDay()];
  await request.post(`${API_URL}/classes`, {
    headers,
    data: { academyId: academy.id, name: "초급 A", subject: "수영", ageGroup: "초1~3", maxStudents: 6, monthlyFee: 200000, schedules: [{ dayOfWeek: dow, startTime: "14:00", endTime: "14:50" }] },
  });

  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "이메일로 로그인" }).click();
  await expect(page).toHaveURL(/\/studio$/);
  await page.goto("/studio/waitlist");

  // 강사: 링크 켜기
  await page.getByRole("button", { name: /대기 신청 링크·QR/ }).click();
  const sheet = page.getByRole("dialog", { name: "대기 신청 링크" });
  await sheet.getByRole("button", { name: "대기 신청 받기 시작" }).click();
  await expect(sheet.getByText("신청 받는 중")).toBeVisible();
  await expect(sheet.getByRole("img", { name: "대기 신청 QR 코드" })).toBeVisible();
  const link = (await sheet.getByText(/\/join\/[a-z2-9]{8}$/).textContent())!.trim();
  // 카카오 키가 있는 환경에서도 같게: ‘카카오로 확인한 신청만 받기’를 끄고 저장
  const kakaoOnly = sheet.getByRole("checkbox", { name: /카카오로 확인한 신청만 받기/ });
  if (await kakaoOnly.isChecked()) {
    await kakaoOnly.uncheck();
    await sheet.getByRole("button", { name: "설정 저장" }).click();
    await expect(sheet.getByRole("button", { name: "설정 저장" })).toBeDisabled();
  }

  // 학부모: 링크로 신청
  const parent = await browser.newPage();
  await parent.goto(new URL(link).pathname);
  await expect(parent.getByRole("heading", { name: "수업 대기 신청" })).toBeVisible();
  await parent.getByText("초급 A").click();
  await parent.getByLabel("아이 이름").fill("김하린");
  await parent.getByLabel(/출생연도/).fill("2019");
  await parent.getByLabel("보호자 이름").fill("김지은");
  await parent.getByLabel("보호자 휴대폰").fill("010-0000-0996");
  await parent.getByText("(필수) 개인정보 수집·이용에 동의해요").click();
  await parent.getByRole("button", { name: "1개 타임 대기 신청하기" }).click();
  await expect(parent.getByText("김하린 학생 대기 신청이 접수됐어요")).toBeVisible();
  await expect(parent.getByText("대기 1번째")).toBeVisible();
  const statusUrl = (await parent.getByText(/\/waitlist\//).textContent())!.trim();

  // 강사: 홈에 새 신청, 목록에 링크 신청 표시
  await page.goto("/studio/waitlist");
  await expect(page.getByText(/새 신청 1건/)).toBeVisible();
  await page.getByRole("tab", { name: "목록" }).click();
  await page.getByRole("button", { name: /초급 A/ }).click();
  await expect(page.getByRole("dialog").getByText("새 신청")).toBeVisible();
  await expect(page.getByRole("dialog").getByText(/링크 신청 · 카카오 미확인 · 2019년생/)).toBeVisible();

  // 학부모: 내 대기 확인 → 취소
  await parent.goto(new URL(statusUrl).pathname);
  await expect(parent.getByText("대기 1번째")).toBeVisible();
  await parent.getByRole("button", { name: "대기 취소" }).click();
  await parent.getByRole("dialog").getByRole("button", { name: "대기 취소" }).click();
  await expect(parent.getByText("취소됨")).toBeVisible();
  await parent.close();
});
