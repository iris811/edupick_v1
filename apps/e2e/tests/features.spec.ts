import { type APIRequestContext, expect, type Page, test } from "@playwright/test";

/**
 * 파일럿 기능: 청구 금액 조정(형제 할인·이번 달 금액), 발송 실패 → 번호 고치고 다시 보내기, 출결과 결석 알림.
 * 준비는 API로 빠르게 하고, 확인은 화면에서 한다. 테스트 모드(mock)에서는 9999로 끝나는 번호가 일부러 실패한다.
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10); // 지난달(정가, 이번 달 청구 대상)
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

async function setupTeacher(request: APIRequestContext, students: Array<Record<string, unknown>>) {
  const email = `e2e-feat-${unique()}@edupick.test`;
  const password = "e2e-password-1";
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: { email, name: "기능 테스트", password, phone: "010-0000-0500", agreeTerms: true, role: "INSTRUCTOR" },
  });
  expect(reg.ok()).toBeTruthy();
  const token = (await reg.json()).accessToken as string;
  const headers = { Authorization: `Bearer ${token}` };
  const academy = await (
    await request.post(`${API_URL}/academies`, { headers, data: { name: "기능 테스트 학원", address: "서울 서초구 서초대로 1", categories: ["피아노"] } })
  ).json();
  await request.patch(`${API_URL}/studio/academies/${academy.id}/bank-account`, {
    headers,
    data: { bankName: "테스트은행", bankAccount: "123-45-678901", bankHolder: "기능 테스트" },
  });
  for (const student of students) {
    await request.post(`${API_URL}/studio/academies/${academy.id}/students/bulk`, { headers, data: { students: [{ startDate: STARTED, ...student }] } });
  }
  return { email, password, token, academyId: academy.id as string, headers };
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "이메일로 로그인" }).click();
  await expect(page).toHaveURL(/\/studio$/);
}

test("청구 금액 조정과 발송 실패 다시 보내기", async ({ page, request }) => {
  const t = await setupTeacher(request, [
    { name: "김하린", parentPhone: "010-0000-0501", parentName: "김지은", monthlyFee: 200000 },
    { name: "김하준", parentPhone: "010-0000-0501", parentName: "김지은", monthlyFee: 200000 },
    { name: "번호오류", parentPhone: "010-0000-9999", monthlyFee: 100000 },
  ]);
  try {
    await request.patch(`${API_URL}/studio/academies/${t.academyId}/sibling-discount`, {
      headers: t.headers,
      data: { type: "AMOUNT", value: 20000 },
    });
    await login(page, t.email, t.password);

    // 미리보기: 형제 할인이 보이고, 한 명은 이번 달만 금액을 바꾼다
    await page.getByRole("link", { name: "수납", exact: true }).click();
    await expect(page.getByText("둘째부터 20,000원")).toBeVisible();
    await page.getByRole("button", { name: /납부 안내 보내기 \(3명\)/ }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText(/형제 할인 -20,000원/)).toBeVisible();
    await sheet.getByRole("button", { name: "김하린 금액 바꾸기" }).click();
    await sheet.getByLabel("김하린 이번 달 금액").fill("150000");
    await sheet.getByLabel("김하린 이번 달 금액").press("Enter");
    await expect(sheet.getByText(/합계\s*430,000원/)).toBeVisible();
    await sheet.getByRole("button", { name: "3명에게 보내기" }).click();

    // 한 명은 보내지 못함 → 목록에 ‘발송 실패’
    await expect(page.getByText(/2명에게 납부 안내를 보냈어요. 1건은 보내지 못했어요/)).toBeVisible();
    await expect(page.getByText("발송 실패", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /보내지 못한 1건 다시 보내기/ })).toBeVisible();
    // 안내를 보낸 원생은 납부일 전이면 ‘납부 전’ 탭에 있다(미납은 납부일이 지난 뒤)
    await page.getByRole("tab", { name: /납부 전/ }).click();
    await expect(page.getByText("150,000원")).toBeVisible();

    // 실패 시트에서 누구에게 무엇이 실패했는지 보고, 그 자리에서 번호를 고쳐 다시 보낸다
    await page.getByRole("button", { name: /보내지 못한 1건 다시 보내기/ }).click();
    const failedSheet = page.getByRole("dialog", { name: "보내지 못한 1건" });
    await expect(failedSheet.getByText(/번호오류/).first()).toBeVisible();
    await expect(failedSheet.getByText(/실패 이유: 없는 번호/)).toBeVisible();
    await failedSheet.getByRole("button", { name: "보낼 메시지 보기" }).click();
    await expect(failedSheet.getByText("알림톡 도착")).toBeVisible();
    await failedSheet.getByRole("button", { name: "번호오류 학부모 번호 고치기" }).click();
    await failedSheet.getByLabel("번호오류 학부모 새 번호").fill("010-0000-0502");
    await failedSheet.getByRole("button", { name: "저장" }).click();
    await expect(failedSheet.getByText(/번호오류 학부모 번호를 010-0000-0502\(으\)로 고쳤어요/)).toBeVisible();
    await failedSheet.getByRole("button", { name: "1건 다시 보내기" }).click();
    await expect(page.getByText(/번호오류 학부모 한 명에게만 납부 안내를 보냈어요/)).toBeVisible();
    await expect(page.getByText("발송 실패", { exact: true })).toHaveCount(0);

    // 납부일 전 원생에게 안내를 다시 보낼 때도 누구 한 명에게 가는지 확인을 받는다
    await page.getByRole("tab", { name: /납부 전/ }).click();
    await page.getByRole("button", { name: "김하린 더보기" }).click();
    await page.getByRole("button", { name: "납부 안내 다시 보내기" }).click();
    const resendConfirm = page.getByRole("dialog", { name: /김하린 학부모에게만 납부 안내를 보낼까요/ });
    await expect(resendConfirm.getByRole("button", { name: "납부 안내 1건 보내기" })).toBeVisible();
    await resendConfirm.getByRole("button", { name: "닫기" }).click();
    await expect(resendConfirm).toHaveCount(0);

    // 학부모가 원생·학부모 이름과 다른 입금자명으로 알리면 ‘이름 다름’ → 입금 확인 전에 한 번 더 묻는다
    const board = await (
      await request.get(`${API_URL}/studio/academies/${t.academyId}/invoices`, { headers: t.headers, params: { month: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7) } })
    ).json();
    const target = board.invoices.find((invoice: { student: { name: string } }) => invoice.student.name === "번호오류");
    await request.post(`${API_URL}/public/invoices/${target.payUrl.split("/pay/")[1]}/report`, { data: { depositorName: "박전혀다른" } });
    await page.reload();
    await expect(page.getByText("이름 다름", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "입금 확인" }).click();
    const confirm = page.getByRole("dialog", { name: "입금자명이 이름과 달라요" });
    await expect(confirm.getByText("박전혀다른")).toBeVisible();
    await confirm.getByRole("button", { name: "확인했어요, 입금 확인" }).click();
    await expect(page.getByText(/3건 중\s*1건 완납/)).toBeVisible();
  } finally {
    await request.delete(`${API_URL}/users/me`, { headers: t.headers });
  }
});

test("출결 체크와 결석 알림", async ({ page, request }) => {
  const t = await setupTeacher(request, [
    { name: "김하린", parentPhone: "010-0000-0511", monthlyFee: 200000 },
    { name: "이서연", parentPhone: "010-0000-0512", monthlyFee: 200000 },
  ]);
  try {
    await login(page, t.email, t.password);
    await page.getByRole("link", { name: "출결", exact: true }).click();
    await expect(page.getByText("오늘", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "김하린 결석" }).click();
    await expect(page.getByRole("button", { name: "김하린 결석" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: /미체크 1명 모두 출석/ }).click();
    await expect(page.getByRole("button", { name: "이서연 출석" })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: /결석 1명 학부모에게 알리기/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "보내기" }).click();
    await expect(page.getByText("결석 알림을 1명에게 보냈어요")).toBeVisible();
    await expect(page.getByText(/결석 알림 보냄/)).toBeVisible();

    // 원생 정보에서 이번 달 출결 요약
    await page.getByRole("link", { name: "원생", exact: true }).click();
    await page.getByRole("button", { name: /김하린/ }).first().click();
    await expect(page.getByRole("dialog").getByText(/결석\s*1/)).toBeVisible();
  } finally {
    await request.delete(`${API_URL}/users/me`, { headers: t.headers });
  }
});
