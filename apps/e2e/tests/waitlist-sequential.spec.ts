import { expect, test } from "@playwright/test";

/**
 * 대기자 B단계: 오늘 요일 타임표에서 타임을 열고, 순서를 바꾼 뒤 ‘순번대로 한 명씩’ 안내.
 * 1번이 거절하면 2번에게 자동으로 넘어간다.
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10); // 지난달(정가, 이번 달 청구 대상)
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DOW = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

test("타임표와 순번대로 빈자리 안내", async ({ page, browser, request }) => {
  const email = `e2e-seq-${unique()}@edupick.test`;
  const password = "e2e-password-1";
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "순번 테스트", password, phone: "010-0000-0970", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  const academy = await (
    await request.post(`${API_URL}/academies`, { headers, data: { name: "물빛 수영", address: "서울 서초구 서초대로 1", categories: ["수영"] } })
  ).json();
  const dow = DOW[new Date(Date.now() + 9 * 3600e3).getUTCDay()];
  const klass = await (
    await request.post(`${API_URL}/classes`, {
      headers,
      data: { academyId: academy.id, name: "초급 A", subject: "수영", maxStudents: 2, monthlyFee: 200000, schedules: [{ dayOfWeek: dow, startTime: "14:00", endTime: "14:50" }] },
    })
  ).json();
  await request.post(`${API_URL}/studio/academies/${academy.id}/students`, { headers, data: { name: "재원생", parentPhone: "010-0000-0971", classId: klass.id, startDate: STARTED } });
  for (const [childName, parentPhone] of [["이서아", "010-0000-0981"], ["박도윤", "010-0000-0982"], ["최하준", "010-0000-0983"]]) {
    await request.post(`${API_URL}/studio/academies/${academy.id}/waitlist`, { headers, data: { classId: klass.id, childName, parentPhone } });
  }

  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "이메일로 로그인" }).click();
  await expect(page).toHaveURL(/\/studio$/);
  await page.goto("/studio/waitlist");

  // 타임표(기본): 오늘 요일의 타임이 보인다
  await expect(page.getByRole("tab", { name: "타임표" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: /14:00.*초급 A/ }).click();
  const sheet = page.getByRole("dialog");

  // 순서 바꾸기: 박도윤을 위로 → 1번 박도윤
  await sheet.getByRole("button", { name: "박도윤 순서 위로" }).click();
  await expect(sheet.locator("li").first()).toContainText("박도윤");

  await sheet.getByRole("button", { name: /빈자리 1자리 대기자에게 알리기/ }).click();
  await sheet.getByRole("tab", { name: "순번대로 한 명씩" }).click();
  await expect(sheet.getByText(/보내는 순서: 1번 박도윤 → 2번 이서아 → 3번 최하준/)).toBeVisible();
  await expect(sheet.getByText(/대기 순서에 따라 먼저 안내드립니다/)).toBeVisible();
  await sheet.getByRole("button", { name: "1번 박도윤부터 순서대로 알리기" }).click();
  await expect(page.getByText(/1번 박도윤 학부모에게 먼저 알렸어요/)).toBeVisible();

  // 1번이 거절 → 2번에게 자동으로
  const list = await (await request.get(`${API_URL}/studio/classes/${klass.id}/waitlist`, { headers })).json();
  const first = list.find((entry: { childName: string }) => entry.childName === "박도윤");
  const parent = await browser.newPage();
  await parent.goto(`/w/${first.lastOffer.token}`);
  await expect(parent.getByText(/박도윤 학생께 먼저/)).toBeVisible();
  await parent.getByRole("button", { name: "이번엔 괜찮아요" }).click();
  await expect(parent.getByText("이번 자리는 넘겼어요.")).toBeVisible();
  await parent.close();

  await page.reload();
  await page.getByRole("button", { name: /14:00.*초급 A/ }).click();
  await expect(page.getByRole("dialog").getByText(/지금 이서아 차례/)).toBeVisible();
  await expect(page.getByRole("dialog").getByText("1번 박도윤 · 거절")).toBeVisible();
});
