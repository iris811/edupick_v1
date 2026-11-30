import { expect, type Page, test } from "@playwright/test";

/**
 * 핵심 흐름: 강사 가입 → 학원 → 계좌 → 원생(한 명 + 엑셀 붙여넣기) → 청구서 보내기
 *           → 학부모가 링크에서 ‘입금했어요’ → 강사가 ‘입금 확인’ → 홈에 반영 → 회원 탈퇴로 정리
 * 화면에 보이는 글자와 라벨로 찾는다(디자인을 바꿔도 사용자가 보는 말이 같으면 통과).
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000/v1";
const STARTED = new Date(Date.now() + 9 * 3600e3 - 40 * 86400e3).toISOString().slice(0, 10);
const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

async function accessToken(page: Page) {
  return page.evaluate(() => localStorage.getItem("edupick_access_token"));
}

test.describe("강사 핵심 흐름", () => {
  test("가입부터 학부모 입금 알림, 입금 확인까지", async ({ page, browser, request }) => {
    const email = `e2e-${unique()}@edupick.test`;
    let token: string | null = null;

    try {
      // 1. 가입 (약관 동의 필수)
      await page.goto("/signup");
      await expect(page.getByRole("heading", { name: "강사 계정 만들기" }).first()).toBeVisible();
      await page.getByLabel("이름", { exact: true }).fill("자동 테스트 강사");
      await page.getByLabel("이메일").fill(email);
      // 숫자만 쳐도 대시가 붙는다
      await page.getByLabel("휴대폰").pressSequentially("01000000100");
      await expect(page.getByLabel("휴대폰")).toHaveValue("010-0000-0100");
      await page.getByLabel("비밀번호", { exact: true }).fill("e2e-password-1");
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "이메일로 회원가입" }).click();
      // 학원이 없으면 학원 시작 마법사로 간다
      await expect(page).toHaveURL(/\/studio\/start$/);
      token = await accessToken(page);

      // 2. 학원 시작 마법사: 1단계(학원 기본)만 하고 나머지는 건너뛴다
      await expect(page.getByRole("heading", { name: "어떤 학원인가요?" })).toBeVisible();
      await page.getByLabel("학원 이름").fill("자동 테스트 피아노");
      await page.getByRole("button", { name: "피아노", exact: true }).click();
      await page.getByLabel("주소").fill("서울 서초구 서초대로 1");
      await page.getByLabel("학원 대표 전화").fill(`02${String(Date.now()).slice(-8)}`);
      await page.getByRole("button", { name: "실장", exact: true }).click();
      await page.getByRole("button", { name: "학원 만들기" }).click();
      await expect(page.getByRole("heading", { name: "수강료는 언제 받나요?" })).toBeVisible();
      await page.getByRole("button", { name: "나중에 할게요" }).click();
      await expect(page.getByRole("heading", { name: "원생을 불러올까요?" })).toBeVisible();
      await page.getByRole("button", { name: "나중에 할게요" }).click();
      await expect(page.getByRole("heading", { name: "수강료 받을 계좌" })).toBeVisible();
      await page.getByRole("button", { name: "나중에 할게요" }).click();
      await expect(page.getByRole("heading", { name: "함께 쓸 선생님이 있나요?" })).toBeVisible();
      // 실장이 만들었으니 원장님 초대를 먼저 권한다
      await expect(page.getByText(/원장님도 초대해 보세요/)).toBeVisible();
      await page.getByRole("button", { name: "혼자 쓸게요" }).click();
      await expect(page).toHaveURL(/\/studio$/);
      // 새 학원은 운영팀 확인 전 하루 발송 상한 안내가 보인다
      await expect(page.getByText(/운영팀이 확인하기 전까지 학부모 메시지는 하루 50건까지/)).toBeVisible();

      // 3. 시작하기 체크리스트 → 입금 계좌
      await expect(page.getByText("시작하기 1/4")).toBeVisible();
      await page.getByRole("button", { name: "계좌 등록하기" }).click();
      const bankSheet = page.getByRole("dialog", { name: "수강료 입금 계좌" });
      await bankSheet.getByLabel("은행").fill("테스트은행");
      await bankSheet.getByLabel("계좌번호").fill("123-45-678901");
      await bankSheet.getByLabel("예금주").fill("자동 테스트");
      await bankSheet.getByRole("button", { name: "계좌 저장하기" }).click();
      await expect(page.getByText("시작하기 2/4")).toBeVisible();

      // 4. 원생 등록: 한 명씩
      await page.getByRole("link", { name: "원생 등록하기" }).click();
      await expect(page).toHaveURL(/\/studio\/roster$/);
      await page.getByRole("button", { name: "원생 추가하기" }).click();
      const addSheet = page.getByRole("dialog", { name: "원생 추가" });
      await addSheet.getByLabel("원생 이름").fill("김하린");
      await addSheet.getByLabel("학부모 휴대폰").fill("010-0000-0101");
      await addSheet.getByLabel("수업 시작일").fill(STARTED);
      await addSheet.getByLabel("월 수강료").fill("180000");
      await addSheet.getByRole("button", { name: "등록하기" }).click();
      await expect(page.getByText("1명을 등록했어요.")).toBeVisible();

      // 4-1. 엑셀 붙여넣기로 한 명 더
      await page.getByRole("button", { name: "원생 추가" }).click();
      const bulkSheet = page.getByRole("dialog", { name: "원생 추가" });
      await bulkSheet.getByRole("tab", { name: "엑셀 붙여넣기" }).click();
      await bulkSheet.getByLabel("붙여넣기").fill(`이서연\t010-0000-0102\t${STARTED.replaceAll("-", ".")}\t150000`);
      await bulkSheet.getByRole("button", { name: "1명 등록하기" }).click();
      await expect(page.getByText("이서연", { exact: true }).first()).toBeVisible();
      await expect(page.getByText("김하린", { exact: true }).first()).toBeVisible();

      // 5. 수납: 이달 청구서 보내기
      await page.getByRole("link", { name: "수납", exact: true }).click();
      await expect(page).toHaveURL(/\/studio\/billing$/);
      await page.getByRole("button", { name: /납부 안내 보내기 \(2명\)/ }).click();
      await page.getByRole("dialog").getByRole("button", { name: "2명에게 보내기" }).click();
      await expect(page.getByText("2명에게 납부 안내를 보냈어요")).toBeVisible();

      // 6. 학부모 결제 안내 링크 가져오기(더보기 시트)
      await page.getByRole("button", { name: "김하린 더보기" }).click();
      const payUrl = await page.getByRole("dialog").getByLabel("결제 안내 링크").inputValue();
      expect(payUrl).toContain("/pay/");
      await page.keyboard.press("Escape");

      // 7. 학부모: 로그인 없이 링크 열고 ‘입금했어요’
      const parentContext = await browser.newContext();
      const parent = await parentContext.newPage();
      await parent.goto(payUrl);
      await expect(parent.getByRole("heading", { name: /수강료 안내/ })).toBeVisible();
      await expect(parent.getByText("180,000원")).toBeVisible();
      await expect(parent.getByText("123-45-678901")).toBeVisible();
      // 입금자명은 학생 이름이 미리 들어가 있다
      await expect(parent.getByLabel("입금자명")).toHaveValue("김하린");
      await parent.getByRole("button", { name: "입금했어요" }).click();
      await expect(parent.getByText("입금 알림을 보냈어요.")).toBeVisible();
      await parentContext.close();

      // 8. 강사: 입금 알림 확인 → 입금 확인
      await page.reload();
      await expect(page.getByRole("tab", { name: /입금 알림\s*1/ })).toHaveAttribute("aria-selected", "true");
      await page.getByRole("button", { name: "입금 확인" }).click();
      // 누른 결과를 화면 아래에 알린다(학부모에게 메시지가 가지 않는다는 것까지)
      await expect(page.getByText(/입금 확인 완료 · ‘완납’으로 옮겼어요\. 학부모에게 메시지는 가지 않아요/)).toBeVisible();
      await expect(page.getByText(/2건 중\s*1건 완납/)).toBeVisible();
      await expect(page.getByRole("tab", { name: /완납\s*1/ })).toBeVisible();

      // 9. 홈: 설정이 끝나 ‘아직 받을 돈’과 할 일이 보인다
      await page.getByRole("link", { name: "홈", exact: true }).click();
      await expect(page.getByText(/아직 받을 돈/)).toBeVisible();
      await expect(page.getByText("150,000원")).toBeVisible();
    } finally {
      // 정리: 회원 탈퇴(학원·원생·청구서가 함께 지워진다)
      if (token) {
        const res = await request.delete(`${API_URL}/users/me`, { headers: { Authorization: `Bearer ${token}` } });
        expect(res.ok()).toBeTruthy();
      }
    }
  });
});

test.describe("막아야 하는 것", () => {
  test("약관에 동의하지 않으면 가입되지 않는다", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("이름", { exact: true }).fill("동의 안 함");
    await page.getByLabel("이메일").fill(`e2e-noconsent-${unique()}@edupick.test`);
    await page.getByLabel("휴대폰").fill("010-0000-0103");
    await page.getByLabel("비밀번호", { exact: true }).fill("e2e-password-1");
    await page.getByRole("button", { name: "이메일로 회원가입" }).click();
    await expect(page.getByText("이용약관과 개인정보처리방침에 동의해 주세요.")).toBeVisible();
    await expect(page).toHaveURL(/\/signup/);
  });

  test("없는 결제 안내 링크는 안내 문구를 보여 준다", async ({ page }) => {
    await page.goto("/pay/not-a-real-token");
    await expect(page.getByText("결제 안내를 찾을 수 없어요")).toBeVisible();
  });

  test("닫힌 학부모 앱 주소는 학부모 안내로 보낸다", async ({ page }) => {
    await page.goto("/discover");
    await expect(page).toHaveURL(/\/parents$/);
  });
});
