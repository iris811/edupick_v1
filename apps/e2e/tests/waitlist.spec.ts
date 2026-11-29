import { expect, test } from "@playwright/test";

/**
 * 대기자 관리: 원생이 퇴원해 빈자리가 생기면 대기자에게 한 번에 알리고,
 * 학부모가 링크에서 먼저 수락하면 강사가 원생으로 등록한다.
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10);
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

test("빈자리 안내, 학부모 수락, 원생 등록", async ({
  page,
  browser,
  request,
}) => {
  const email = `e2e-wait-${unique()}@edupick.test`;
  const password = "e2e-password-1";
  const reg = await request.post(`${API_URL}/auth/register`, {
    data: {
      email,
      name: "대기 테스트",
      password,
      phone: "010-0000-0600",
      agreeTerms: true,
      role: "INSTRUCTOR",
    },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  {
    const academy = await (
      await request.post(`${API_URL}/academies`, {
        headers,
        data: {
          name: "해오름 수영",
          address: "서울 서초구 서초대로 1",
          categories: ["수영"],
        },
      })
    ).json();
    await request.patch(
      `${API_URL}/studio/academies/${academy.id}/bank-account`,
      {
        headers,
        data: {
          bankName: "테스트은행",
          bankAccount: "123-45-678901",
          bankHolder: "대기 테스트",
        },
      },
    );
    const klass = await (
      await request.post(`${API_URL}/classes`, {
        headers,
        data: {
          academyId: academy.id,
          name: "초급",
          subject: "수영",
          maxStudents: 2,
          monthlyFee: 200000,
          schedules: [
            { dayOfWeek: "TUE", startTime: "14:00", endTime: "15:00" },
          ],
        },
      })
    ).json();

    for (const [name, phone] of [
      ["원생가", "010-0000-0601"],
      ["원생나", "010-0000-0602"],
    ]) {
      await request.post(`${API_URL}/studio/academies/${academy.id}/students`, {
        headers,
        data: { name, parentPhone: phone, classId: klass.id, monthlyFee: 200000, startDate: STARTED },
      });
    }
    for (const [childName, parentPhone] of [
      ["이서아", "010-0000-0611"],
      ["박도윤", "010-0000-0612"],
    ]) {
      await request.post(`${API_URL}/studio/academies/${academy.id}/waitlist`, {
        headers,
        data: { classId: klass.id, childName, parentPhone },
      });
    }
    // 이달 청구를 만들어 두면 홈의 ‘오늘 할 일’이 보인다(설정 완료 상태)
    await request.post(
      `${API_URL}/studio/academies/${academy.id}/invoices/generate`,
      {
        headers,
        data: {
          month: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7),
          send: false,
        },
      },
    );
    const roster = await (await request.get(`${API_URL}/studio/academies/${academy.id}/students`, { headers })).json();
    const leaving = roster.find((student: { name: string }) => student.name === "원생가");
    await request.patch(`${API_URL}/studio/students/${leaving.id}`, {
      headers,
      data: { status: "LEFT" },
    });

    await page.goto("/login");
    await page.getByLabel("이메일").fill(email);
    await page.getByLabel("비밀번호", { exact: true }).fill(password);
    await page.getByRole("button", { name: "이메일로 로그인" }).click();
    await expect(page).toHaveURL(/\/studio$/);

    // 홈: 빈자리 할 일 → 타임·대기자 화면
    await page.getByRole("link", { name: /초급\(화 14:00\) 빈자리 1/ }).click();
    await expect(page).toHaveURL(/\/studio\/waitlist$/);
    await page.getByRole("tab", { name: "목록" }).click();
    await expect(page.getByText("1/2명")).toBeVisible();
    await page.getByRole("button", { name: /초급\(화 14:00\)/ }).click();

    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("이서아")).toBeVisible();
    await sheet
      .getByRole("button", { name: /빈자리 1자리 대기자에게 알리기/ })
      .click();
    await sheet.getByRole("button", { name: "대기자 2명에게 알리기" }).click();
    await expect(
      page.getByText(/대기자 2명에게 빈자리를 알렸어요/),
    ).toBeVisible();

    // 학부모(로그인 없음): 카카오톡 안내의 버튼으로 들어와 수락
    const list = await (
      await request.get(`${API_URL}/studio/classes/${klass.id}/waitlist`, {
        headers,
      })
    ).json();
    const token = list.find(
      (entry: { childName: string }) => entry.childName === "박도윤",
    ).lastOffer.token as string;
    const parent = await browser.newPage();
    await parent.goto(`/w/${token}`);
    await expect(parent.getByText("초급(화 14:00)")).toBeVisible();
    await parent.getByRole("button", { name: "등록할게요" }).click();
    await expect(parent.getByText("자리를 잡았어요")).toBeVisible();
    await parent.close();

    // 강사: 수락한 대기자를 원생으로 등록
    await page.reload();
    await expect(page.getByText("수락한 대기자")).toBeVisible();
    await page.getByRole("button", { name: "원생으로 등록" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "등록하고 확정 안내 보내기" })
      .click();
    await expect(
      page.getByText(
        /박도윤 학생을 원생으로 등록했어요 · 확정 안내를 보냈어요/,
      ),
    ).toBeVisible();
    await expect(page.getByText("2/2명")).toBeVisible();
  }
});
