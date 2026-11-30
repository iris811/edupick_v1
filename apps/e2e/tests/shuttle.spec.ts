import { expect, test } from "@playwright/test";

/**
 * 차량 알림 1단계: 강사가 차량을 추가(운행 링크·PIN) → 인솔 선생님이 PIN으로 들어와 운행 시작·탔어요·내렸어요·운행 끝
 * (안 내린 아이 경고 포함) → 학부모 차량 알림 화면에 기록. 웹 푸시 도착은 API 검증 스크립트에서 확인한다.
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10); // 지난달(정가, 이번 달 청구 대상)
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DOW = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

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

  // 강사: 차량 추가 → 운행 링크·PIN
  await page.getByRole("link", { name: /차량 운행·승하차 알림/ }).click();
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
        { name: "해오름아파트 정문", time: "17:20", studentIds: [idOf("김가온")] },
        { name: "초록마을 앞", time: "17:30", studentIds: [idOf("이나래")] },
      ],
    },
  });
  await page.reload();
  await expect(page.getByText(/하원 · 하원 1코스/)).toBeVisible();

  // 알림 켜기 안내: 알림 안 켠 학부모 2명 → 카톡 안내(테스트 발송기)
  await expect(page.getByText("알림 안 켠 학부모 2명")).toBeVisible();
  await page.getByRole("button", { name: "안내 보내기 2명" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "2명에게 보내기" }).click();
  await expect(page.getByText(/알림 켜기 안내를 보냈어요/)).toBeVisible();
  await expect(page.getByRole("button", { name: /안내 보내기/ })).toHaveCount(0);

  // 알림 안 켠 학부모에게 ‘곧 도착’은 카톡으로
  await page.getByText("알림 안 켠 학부모에게 ‘곧 도착’은 카톡으로").click();
  await expect.poll(async () => (await (await request.get(`${API_URL}/studio/academies/${academy.id}/shuttle`, { headers })).json()).notify.kakaoFallback).toBe(true);

  // 인솔 선생님
  const guide = await browser.newPage();
  await guide.goto(new URL(guideUrl).pathname);
  await guide.getByLabel("PIN").fill(pin);
  await guide.getByRole("button", { name: "시작하기" }).click();
  await guide.getByRole("button", { name: /하원 · 하원 1코스/ }).click();
  await guide.getByRole("button", { name: "운행 시작" }).click();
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

  // 카톡: 안내 2건 + 곧 도착 1건(첫 정류장 김가온, 웹 푸시 없음)
  const after = await (await request.get(`${API_URL}/studio/academies/${academy.id}/shuttle`, { headers })).json();
  expect(after.setup.kakaoThisMonth).toBe(3);

  // 학부모: 김가온 차량 알림 화면
  const link = await (await request.get(`${API_URL}/studio/students/${idOf("김가온")}/shuttle-link`, { headers })).json();
  const parent = await browser.newPage();
  await parent.goto(new URL(link.url).pathname);
  await expect(parent.getByRole("heading", { name: "김가온 학생 차량" })).toBeVisible();
  await expect(parent.getByText("차에 탔어요")).toBeVisible();
  await expect(parent.getByText("곧 해오름아파트 정문에 도착해요")).toBeVisible();
  await expect(parent.getByText("해오름아파트 정문에서 내렸어요")).toBeVisible();
  await parent.close();
});
