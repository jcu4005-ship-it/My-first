import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, grantRoleDirect, revokeRoleDirect, uniqueNickname } from "../support/fixtures";
import { totp } from "../support/totp";

test.beforeAll(requireTestEnv);
test.setTimeout(180_000);

async function loginPage(browser: Browser, email: string): Promise<Page> {
  const page = await (await newContext(browser)).newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
}

test("전문가 입점: 지원(임시 저장·검사·제출) → 관리자 수정 요청 → 재제출 → 승인 → 검증 수준 변경", async ({ browser }) => {
  const applicant = await createMember("provap");
  const adminUser = await createMember("provad");
  await grantRoleDirect(adminUser.id, "admin");
  try {
    const name = `테스트사회${uniqueNickname("").slice(0, 5)}`;

    // 1. 지원자: 로그인 필요 → 지원서 작성 (필수 검사 → 임시 저장 → 제출)
    const anon = await (await newContext(browser)).newPage();
    await anon.goto("/provider/apply");
    await expect(anon).toHaveURL(/\/login/);
    await anon.context().close();

    const page = await loginPage(browser, applicant.email);
    await page.goto("/provider/apply");
    const form = page.getByTestId("provider-application-form");
    await expect(form.getByLabel("지원 분야")).toContainText("웨딩 사회자");
    await form.getByLabel("활동 이름", { exact: true }).fill(name);
    await form.getByRole("button", { name: "입점 지원서 제출하기" }).click();
    await expect(form.getByText("지원 분야를 선택해 주세요")).toBeVisible();
    await expect(form.getByText("자기소개를 20자 이상")).toBeVisible();
    await expect(form.getByText("동의해 주세요")).toBeVisible();

    await form.getByLabel("지원 분야").selectOption("emcee");
    await form.getByLabel("한 줄 소개").fill("따뜻하고 단정한 진행");
    await form.getByLabel("활동 지역 (쉼표로 구분)").fill("서울, 경기");
    await form.getByLabel("자기소개").fill("결혼식 사회 8년 경력의 사회자입니다. 하객 눈높이에 맞춘 진행을 합니다.");
    await form.getByLabel("경력", { exact: true }).fill("웨딩홀 사회 300회, 야외 웨딩 50회 진행 경력");
    await form.getByLabel("어떤 서비스를 제공하나요?").fill("기본 진행, 2부 진행, 레크리에이션 진행 서비스를 제공합니다.");
    await form.getByTestId("consent").getByRole("checkbox").check();
    await form.getByRole("button", { name: "입점 지원서 제출하기" }).click();
    await expect(form.getByText("작품을 볼 수 있는 링크")).toBeVisible();

    await form.getByLabel("포트폴리오 링크").fill("https://example.com/portfolio");
    await form.getByRole("button", { name: "임시 저장" }).click();
    await expect(form.getByTestId("form-success")).toContainText("임시 저장");
    await page.reload();
    await expect(page.getByTestId("provider-application-status")).toHaveAttribute("data-status", "draft");
    await expect(page.getByTestId("provider-application-form").getByLabel("한 줄 소개")).toHaveValue("따뜻하고 단정한 진행");
    await page.getByTestId("provider-application-form").getByRole("button", { name: "입점 지원서 제출하기" }).click();
    await expect(page.getByTestId("provider-application-status")).toHaveAttribute("data-status", "submitted");
    await expect(page.getByTestId("provider-application-summary")).toBeVisible(); // 심사 중에는 읽기 전용

    // 2. 관리자(2단계 인증): 수정 요청
    const admin = await loginPage(browser, adminUser.email);
    await admin.goto("/admin/providers");
    await expect(admin).toHaveURL(/\/admin\/mfa/);
    await admin.waitForLoadState("networkidle");
    const secret = (await admin.getByTestId("mfa-secret").textContent())!.trim();
    await admin.getByLabel(/6자리 코드/).fill(totp(secret));
    await admin.getByRole("button", { name: "확인" }).click();
    await expect(admin).toHaveURL(/\/admin\/providers$/, { timeout: 15_000 });
    await admin.waitForLoadState("networkidle");
    await admin.locator(`[data-testid=provider-application][data-name="${name}"]`).click();
    const detail = admin.getByTestId("provider-application-detail");
    await expect(detail).toContainText("https://example.com/portfolio");
    await detail.getByTestId("provider-start-review").getByRole("button").click();
    await expect(detail.getByTestId("provider-start-review")).toHaveCount(0);
    await detail.getByTestId("provider-request-revision").getByRole("textbox").fill("활동 지역을 더 구체적으로 적어 주세요");
    await detail.getByTestId("provider-request-revision").getByRole("button").click();
    await expect(admin.getByTestId("provider-application-detail")).toHaveAttribute("data-status", "revision_requested");

    // 3. 지원자: 수정 요청 확인 → 고쳐서 재제출
    await page.goto("/provider/apply");
    await expect(page.getByTestId("provider-revision-note")).toContainText("활동 지역");
    const form2 = page.getByTestId("provider-application-form");
    await form2.getByLabel("활동 지역 (쉼표로 구분)").fill("서울 강남, 경기 성남");
    await form2.getByRole("button", { name: "입점 지원서 제출하기" }).click();
    await expect(page.getByTestId("provider-application-status")).toHaveAttribute("data-status", "submitted");

    // 4. 관리자: 승인 → 검증 수준 변경(사유 필수)
    await admin.reload();
    await admin.getByTestId("provider-application-detail").getByTestId("provider-approve").getByRole("button", { name: "승인" }).click();
    await expect(admin.getByTestId("provider-application-detail")).toHaveAttribute("data-status", "approved");
    await expect(admin.getByTestId("provider-application-history")).toContainText("수정 요청");
    const manage = admin.getByTestId("provider-manage");
    await expect(manage.getByTestId("provider-verification-current")).toContainText("단순 입점");
    await manage.getByTestId("provider-verify-documents").getByRole("button").click();
    await expect(manage.getByRole("alert")).toContainText("5자 이상");
    await manage.getByTestId("provider-verify-documents").getByRole("textbox").fill("사업자등록증과 경력 증빙을 확인했습니다");
    await manage.getByTestId("provider-verify-documents").getByRole("button").click();
    await admin.reload();
    await expect(admin.getByTestId("provider-verification-current")).toContainText("서류 확인");

    // 5. 지원자: 전문가 공간에서 공개 프로필 요약 확인
    await page.goto("/provider");
    await expect(page.getByTestId("provider-profile-summary")).toContainText(name);
    await expect(page.getByTestId("provider-profile-summary")).toContainText("서류 확인");
    await expect(page.getByTestId("provider-portfolio-list")).toContainText("포트폴리오");
    await page.goto("/provider/apply");
    await expect(page).toHaveURL(/\/provider$/); // 이미 입점했으면 지원 화면 대신 전문가 공간
  } finally {
    // 테스트용 관리자 권한은 남기지 않음
    await revokeRoleDirect(adminUser.id, "admin");
  }
});
