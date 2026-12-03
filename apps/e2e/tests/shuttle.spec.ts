import { expect, test } from "@playwright/test";

/**
 * 차량(PLUS 요금제): BASIC 학원은 요금제 안내 → 운영자가 PLUS로 바꿈 → 강사가 차량 추가(운행 링크·PIN)
 * → 인솔 선생님이 PIN으로 들어와 운행 시작·탔어요·곧 도착·내렸어요·운행 끝(안 내린 아이 경고 포함)
 * → 누를 때마다 학부모 카톡(테스트 발송기 기록), 되돌렸다 다시 눌러도 두 번 가지 않음 → 학부모 차량 현황 화면에 기록.
 * 운영자 이메일은 playwright.config.ts의 ADMIN_EMAILS와 같다.
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10); // 지난달(정가, 이번 달 청구 대상)
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DOW = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const ADMIN_EMAIL = "e2e-admin@edupick.test";

test("차량 운행과 학부모 승하차 현황", async ({ page, browser, request }) => {
  const email = `e2e-bus-${unique()}@edupick.test`;
  const password = "e2e-password-1";
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "차량 테스트", password, phone: "010-0000-0890", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  const academy = await (
    await request.post(`${API_URL}/academies`, { headers, data: { name: "해오름 FC", address: "서울 서초구 서초대로 1", categories: ["축구"] } })
  ).json();
  for (const [name, phone] of [["김가온", "010-0000-0891"], ["이나래", "010-0000-0892"]]) {
    await request.post(`${API_URL}/studio/academies/${academy.id}/students`, { headers, data: { name, parentPhone: phone, startDate: STARTED } });
  }
  const roster = await (await request.get(`${API_URL}/studio/academies/${academy.id}/students`, { headers })).json();
  const idOf = (name: string) => roster.find((s: { name: string }) => s.name === name).id as string;

  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "이메일로 로그인" }).click();
  await expect(page).toHaveURL(/\/studio$/);

  // BASIC 요금제: 차량은 요금제 안내와 신청만
  await page.getByRole("link", { name: /차량 운행·승하차 알림/ }).click();
  await expect(page.getByText(/요금제 기능/)).toBeVisible();
  expect((await request.get(`${API_URL}/studio/academies/${academy.id}/shuttle`, { headers })).status()).toBe(403);
  await page.getByRole("button", { name: /신청하기$/ }).click();
  await expect(page.getByText(/신청했어요\. 운영팀이/)).toBeVisible();

  // 운영자가 PLUS로 바꾼다(수정 기록에 남는다)
  const adminReg = await request.post(`${API_URL}/auth/register`, {
    data: { email: ADMIN_EMAIL, name: "운영자", password, phone: "010-0000-0879", agreeTerms: true, role: "INSTRUCTOR" },
  });
  const adminToken = adminReg.ok()
    ? (await adminReg.json()).accessToken
    : (await (await request.post(`${API_URL}/auth/login`, { data: { email: ADMIN_EMAIL, password } })).json()).accessToken;
  const upgrade = await request.patch(`${API_URL}/admin/academies/${academy.id}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { plan: "PLUS", reason: "e2e 요금제 신청 처리" },
  });
  expect(upgrade.ok()).toBeTruthy();
  // 신청 요청은 답변하고 완료(다른 테스트의 ‘처리할 요청 없음’에 남지 않게)
  const requests = await (await request.get(`${API_URL}/studio/academies/${academy.id}/support-requests`, { headers })).json();
  expect(requests[0].category).toBe("PLAN");
  const done = await request.patch(`${API_URL}/admin/requests/${requests[0].id}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { status: "DONE", reply: "차량 요금제로 바꿨어요." },
  });
  expect(done.ok()).toBeTruthy();
  await page.reload();

  // 강사: 차량 추가 → 운행 링크·PIN
  await page.getByRole("button", { name: "차량 추가" }).click();
  await page.getByRole("dialog").getByLabel("차량 이름").fill("1호차");
  await page.getByRole("dialog").getByRole("button", { name: "차량 추가" }).click();
  const pinText = (await page.getByText(/^PIN \d{4}$/).textContent())!;
  const pin = pinText.replace(/[^\d]/g, "");
  const guideUrl = (await page.getByText(/\/shuttle\//).first().textContent())!.trim();

  // 노선(오늘 요일, 하원): 정류장 2곳
  const overview = await (await request.get(`${API_URL}/studio/academies/${academy.id}/shuttle`, { headers })).json();
  const dow = DOW[new Date(Date.now() + 9 * 3600e3).getUTCDay()];
  await request.post(`${API_URL}/studio/academies/${academy.id}/bus-routes`, {
    headers,
    data: {
      vehicleId: overview.vehicles[0].id,
      name: "하원 1코스",
      direction: "DROPOFF",
      days: [dow],
      departTime: "17:10",
      stops: [
        { name: "해오름아파트 정문", time: "17:20", studentIds: [idOf("김가온")], lat: 37.4921, lng: 127.0123, address: "서울 서초구 서초대로 10" },
        { name: "초록마을 앞", time: "17:30", studentIds: [idOf("이나래")] },
      ],
    },
  });
  await page.reload();
  await expect(page.getByText(/하원 · 하원 1코스/)).toBeVisible();

  await expect(page.getByText(/지도 위치 1\/2곳/)).toBeVisible();
  const saved = await (await request.get(`${API_URL}/studio/academies/${academy.id}/shuttle`, { headers })).json();
  expect(saved.routes[0].stops[0]).toMatchObject({ lat: 37.4921, lng: 127.0123, address: "서울 서초구 서초대로 10" });
  expect(saved.routes[0].stops[1].lat).toBeNull();

  // 인솔 선생님
  const guide = await browser.newPage();
  await guide.goto(new URL(guideUrl).pathname);
  await guide.getByLabel("PIN").fill(pin);
  await guide.getByRole("button", { name: "시작하기" }).click();
  await guide.getByRole("button", { name: /하원 · 하원 1코스/ }).click();
  await guide.getByRole("button", { name: "운행 시작" }).click();
  await guide.getByRole("button", { name: "김가온 탔어요" }).click();
  await expect(guide.getByRole("button", { name: "김가온 탔어요" })).toHaveAttribute("aria-pressed", "true");
  // 잘못 눌렀다 되돌리고 다시 눌러도 카톡은 한 번
  await guide.getByRole("button", { name: "김가온 탔어요" }).click();
  await expect(guide.getByRole("button", { name: "김가온 탔어요" })).toHaveAttribute("aria-pressed", "false");
  await guide.getByRole("button", { name: "김가온 탔어요" }).click();
  await expect(guide.getByRole("button", { name: "김가온 탔어요" })).toHaveAttribute("aria-pressed", "true");
  await guide.getByRole("button", { name: "이나래 탔어요" }).click();
  await guide.getByRole("button", { name: "곧 도착" }).first().click();
  await guide.getByRole("button", { name: "김가온 내렸어요" }).click();
  await expect(guide.getByRole("button", { name: "김가온 내렸어요" })).toHaveAttribute("aria-pressed", "true");
  // 이나래를 안 내린 채로 끝내면 경고
  await guide.getByRole("button", { name: "운행 끝" }).click();
  await expect(guide.getByRole("dialog").getByText(/이나래/)).toBeVisible();
  await guide.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).last().click();
  await guide.getByRole("button", { name: "이나래 내렸어요" }).click();
  await expect(guide.getByRole("button", { name: "이나래 내렸어요" })).toHaveAttribute("aria-pressed", "true");
  await guide.getByRole("button", { name: "운행 끝" }).click();
  await expect(guide.getByText(/^운행 끝 · /)).toBeVisible();
  await guide.close();

  // 카톡: 탔어요 2(김가온은 되돌렸다 다시 눌러도 1) + 곧 도착 1(첫 정류장 김가온) + 내렸어요 2 = 5
  const after = await (await request.get(`${API_URL}/studio/academies/${academy.id}/shuttle`, { headers })).json();
  expect(after.kakao.thisMonth).toBe(5);

  // 학부모: 김가온 차량 알림 화면
  const link = await (await request.get(`${API_URL}/studio/students/${idOf("김가온")}/shuttle-link`, { headers })).json();
  const parent = await browser.newPage();
  await parent.goto(new URL(link.url).pathname);
  await expect(parent.getByRole("heading", { name: "김가온 학생 차량" })).toBeVisible();
  await expect(parent.getByText(/카카오톡으로 알려 드려요/)).toBeVisible();
  await expect(parent.getByText("차에 탔어요")).toBeVisible();
  await expect(parent.getByText("곧 해오름아파트 정문에 도착해요")).toBeVisible();
  await expect(parent.getByText("해오름아파트 정문에서 내렸어요")).toBeVisible();
  await parent.close();
});
