import { expect, test } from "@playwright/test";

/**
 * 여러 선생님: 원장이 강사 초대 링크를 만든다 → 강사가 로그인 후 링크에서 들어온다 → 원장이 담당 반을 정한다
 * → 강사는 담당 반 원생만 보고, 수납은 볼 수 없다(탭 숨김·화면 안내·API 403).
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10);
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

test("선생님 초대, 담당 반 배정, 강사는 담당 반만", async ({ page, browser, request }) => {
  const password = "e2e-password-1";
  const ownerEmail = `e2e-owner-${unique()}@edupick.test`;
  const teacherEmail = `e2e-teacher-${unique()}@edupick.test`;
  const ownerReg = await request.post(`${API_URL}/auth/register`, {
    data: { email: ownerEmail, name: "원장 테스트", password, phone: "010-0000-0950", agreeTerms: true, role: "INSTRUCTOR" },
  });
  const ownerHeaders = { Authorization: `Bearer ${(await ownerReg.json()).accessToken}` };
  // 강사는 학부모로 가입해도 초대를 받으면 선생님 계정이 된다
  const teacherReg = await request.post(`${API_URL}/auth/register`, {
    data: { email: teacherEmail, name: "박강사", password, phone: "010-0000-0951", agreeTerms: true, role: "PARENT" },
  });
  const teacherHeaders = { Authorization: `Bearer ${(await teacherReg.json()).accessToken}` };

  try {
    const academy = await (
      await request.post(`${API_URL}/academies`, { headers: ownerHeaders, data: { name: "함께 발레", address: "서울 서초구 서초대로 1", categories: ["발레"] } })
    ).json();
    const makeClass = async (name: string) =>
      (
        await request.post(`${API_URL}/classes`, {
          headers: ownerHeaders,
          data: { academyId: academy.id, name, subject: "발레", maxStudents: 10, monthlyFee: 160000, schedules: [{ dayOfWeek: "MON", startTime: "15:00", endTime: "16:00" }] },
        })
      ).json();
    const classA = await makeClass("유아반");
    const classB = await makeClass("초등반");
    await request.post(`${API_URL}/studio/academies/${academy.id}/students`, {
      headers: ownerHeaders,
      data: { name: "유아원생", parentPhone: "010-0000-0952", classId: classA.id, startDate: STARTED },
    });
    await request.post(`${API_URL}/studio/academies/${academy.id}/students`, {
      headers: ownerHeaders,
      data: { name: "초등원생", parentPhone: "010-0000-0953", classId: classB.id, startDate: STARTED },
    });

    // 원장: 선생님 화면에서 강사 초대 링크 만들기
    await page.goto("/login");
    await page.getByLabel("이메일").fill(ownerEmail);
    await page.getByLabel("비밀번호", { exact: true }).fill(password);
    await page.getByRole("button", { name: "이메일로 로그인" }).click();
    await expect(page).toHaveURL(/\/studio$/);
    await page.getByRole("link", { name: /선생님 초대·담당 반/ }).click();
    await page.getByRole("button", { name: "선생님 초대 링크 만들기" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "강사 초대 링크 만들기" }).click();
    await expect(page.getByText(/강사 초대 링크를 만들었어요/)).toBeVisible();
    const inviteUrl = (await page.getByText(/\/team\//).first().textContent())!.trim();
    const invitePath = new URL(inviteUrl).pathname;

    // 원장이 자기 휴대폰에서 링크를 눌러 보면: 아무도 추가되지 않고, 다른 계정으로 들어가라고 알려 준다
    await page.goto(invitePath);
    await expect(page.getByText(/이미 이 학원의 학원 관리자예요/)).toBeVisible();
    await expect(page.getByRole("button", { name: "로그아웃하고 다른 계정으로 들어가기" })).toBeVisible();
    await page.goto("/studio/team");

    // 강사: 로그인하지 않은 채 링크를 열고 → 로그인 → 다시 초대 화면 → 들어가기
    const teacherContext = await browser.newContext();
    const teacher = await teacherContext.newPage();
    await teacher.goto(invitePath);
    await expect(teacher.getByText("함께 발레")).toBeVisible();
    await teacher.getByRole("link", { name: "로그인하고 들어가기" }).click();
    await teacher.getByLabel("이메일").fill(teacherEmail);
    await teacher.getByLabel("비밀번호", { exact: true }).fill(password);
    await teacher.getByRole("button", { name: "이메일로 로그인" }).click();
    await expect(teacher).toHaveURL(new RegExp(`${invitePath}$`));
    await teacher.getByRole("button", { name: /계정으로 들어가기/ }).click();
    await expect(teacher).toHaveURL(/\/studio$/);
    await expect(teacher.getByText("아직 담당 반이 없어요")).toBeVisible();

    // 원장: 박강사 담당 반 = 유아반
    await page.reload();
    await page.getByRole("button", { name: /박강사/ }).click();
    await page.getByRole("button", { name: "유아반", exact: true }).click();
    await page.getByRole("button", { name: "담당 반 저장" }).click();
    await expect(page.getByText("박강사 선생님 담당 반: 유아반")).toBeVisible();

    // 강사: 담당 반 원생만, 수납 탭 없음
    await teacher.reload();
    await expect(teacher.getByText("담당 반 1개")).toBeVisible();
    await expect(teacher.getByRole("link", { name: "수납", exact: true })).toHaveCount(0);
    await teacher.getByRole("link", { name: "원생", exact: true }).click();
    await expect(teacher.getByText("유아원생", { exact: true })).toBeVisible();
    await expect(teacher.getByText("초등원생", { exact: true })).toHaveCount(0);
    await teacher.goto("/studio/billing");
    await expect(teacher.getByText("학원 관리자·관리자가 쓰는 화면이에요")).toBeVisible();
    const forbidden = await request.get(`${API_URL}/studio/academies/${academy.id}/invoices`, { headers: teacherHeaders, params: { month: STARTED.slice(0, 7) } });
    expect(forbidden.status()).toBe(403);
    // 담당 반이 아닌 반에는 공지를 보낼 수 없다
    const otherClass = await request.post(`${API_URL}/studio/academies/${academy.id}/broadcasts`, {
      headers: teacherHeaders,
      data: { title: "안내", content: "내용", classId: classB.id },
    });
    expect(otherClass.status()).toBe(403);
    // 원장 넘기기: 박강사가 원장, 원래 원장은 관리자
    const teacherMe = await (await request.get(`${API_URL}/users/me`, { headers: teacherHeaders })).json();
    const transfer = await request.post(`${API_URL}/studio/academies/${academy.id}/transfer-owner`, { headers: ownerHeaders, data: { userId: teacherMe.id } });
    expect(transfer.ok()).toBeTruthy();
    const roleOf = async (headers: Record<string, string>) =>
      ((await (await request.get(`${API_URL}/studio/academies`, { headers })).json()) as Array<{ id: string; myRole: string }>).find((item) => item.id === academy.id)?.myRole;
    expect(await roleOf(teacherHeaders)).toBe("OWNER");
    expect(await roleOf(ownerHeaders)).toBe("MANAGER");
    // 이제 관리자가 된 원래 원장은 다시 넘길 수 없다
    const again = await request.post(`${API_URL}/studio/academies/${academy.id}/transfer-owner`, { headers: ownerHeaders, data: { userId: teacherMe.id } });
    expect(again.status()).toBe(403);
    await teacherContext.close();
  } finally {
    await request.delete(`${API_URL}/users/me`, { headers: teacherHeaders });
    await request.delete(`${API_URL}/users/me`, { headers: ownerHeaders });
  }
});
