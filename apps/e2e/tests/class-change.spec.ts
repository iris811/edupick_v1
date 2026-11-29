import { expect, test } from "@playwright/test";

/** 우천 휴강: 홈에서 ‘휴강·수업 변경 알리기’ → 오늘 수업 있는 반에 공지 → 출결에 ‘휴강’ 표시 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10); // 지난달(정가, 이번 달 청구 대상)
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DOW = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

test("우천 휴강 공지와 출결 휴강 표시", async ({ page, request }) => {
  const email = `e2e-change-${unique()}@edupick.test`;
  const password = "e2e-password-1";
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "휴강 테스트", password, phone: "010-0000-0900", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  const academy = await (
    await request.post(`${API_URL}/academies`, { headers, data: { name: "해오름 FC", address: "서울 서초구 서초대로 1", categories: ["축구"] } })
  ).json();
  const today = new Date(Date.now() + 9 * 3600e3);
  const dow = DOW[today.getUTCDay()];
  const klass = await (
    await request.post(`${API_URL}/classes`, {
      headers,
      data: { academyId: academy.id, name: "U9 저학년", subject: "축구", maxStudents: 16, monthlyFee: 160000, schedules: [{ dayOfWeek: dow, startTime: "16:00", endTime: "17:00" }] },
    })
  ).json();
  for (const [name, phone] of [["김가온", "010-0000-0901"], ["이나래", "010-0000-0902"]]) {
    await request.post(`${API_URL}/studio/academies/${academy.id}/students`, { headers, data: { name, parentPhone: phone, classId: klass.id, startDate: STARTED } });
  }

  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "이메일로 로그인" }).click();
  await expect(page).toHaveURL(/\/studio$/);

  await page.getByRole("link", { name: /휴강·수업 변경 알리기/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("16:00 U9 저학년")).toBeVisible();
  await expect(sheet.getByText("알림톡 도착")).toBeVisible();
  await expect(sheet.getByText(/U9 저학년 수업이 변경되었어요[\s\S]*변경 내용: 휴강[\s\S]*사유: 우천/)).toBeVisible();
  await sheet.getByRole("button", { name: "1개 반 학부모에게 알리기" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "보내기" }).click();
  await expect(page.getByText("1개 반 휴강 공지를 2명에게 보냈어요")).toBeVisible();
  await expect(page.getByText(/\[휴강\] .* U9 저학년/)).toBeVisible();

  await page.getByRole("link", { name: "출결", exact: true }).click();
  await expect(page.getByText(/휴강: U9 저학년/)).toBeVisible();
  await expect(page.getByText("휴강", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "김가온 출석" })).toHaveCount(0);

  // 반이 많아도 가로 스크롤 없이: ‘반’ 버튼 → 목록에서 고르기(오늘 수업 있는 반 표시)
  await page.getByRole("button", { name: /^반\s*전체/ }).click();
  const picker = page.getByRole("dialog", { name: "출결 볼 반 고르기" });
  await expect(picker.getByText("오늘 수업")).toBeVisible();
  await picker.getByRole("button", { name: /U9 저학년/ }).click();
  await expect(page.getByRole("button", { name: /^반\s*U9 저학년/ })).toBeVisible();
  await page.getByRole("button", { name: "반 선택 풀기" }).click();
  await expect(page.getByRole("button", { name: /^반\s*전체/ })).toBeVisible();
});
