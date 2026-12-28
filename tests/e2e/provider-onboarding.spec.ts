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

const PDF = { name: "biz.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% e2e test document\n") };

/** 제출 뒤 "제출 완료" 상태가 될 때까지 기다린다. 실패하면 화면에 뜬 오류 문구를 함께 알려 원인을 바로 볼 수 있게 한다 */
async function expectSubmitted(page: Page) {
  try {
    await expect(page.getByTestId("provider-application-status")).toHaveAttribute("data-status", "submitted", { timeout: 20_000 });
  } catch (e) {
    const shown = await page.getByTestId("form-error").allTextContents();
    throw new Error(`제출이 완료되지 않았어요. 화면 오류: ${shown.join(" | ") || "(없음)"}\n${String(e)}`);
  }
}

test("전문가 입점: 지원(사업자 정보·증빙·임시 저장·검사·제출) → 관리자 수정 요청 → 재제출 → 사업자 확인 4항목 → 승인 → 검증 수준 변경 → 사업자 정보 변경 신청", async ({ browser }) => {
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
    await expect(form.getByText("개인사업자인지 법인사업자인지")).toBeVisible();
    await expect(form.getByText("사업자등록증 파일을 올려 주세요")).toBeVisible();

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

    // 사업자 정보: 잘못된 번호는 거부 → 올바른 번호와 사업자등록증 업로드 후 임시 저장
    await form.getByLabel("사업자 유형").selectOption("individual");
    await form.getByLabel("사업자등록번호", { exact: true }).fill("1000000010");
    await form.getByRole("button", { name: "임시 저장" }).click();
    await expect(form.getByText("사업자등록번호를 확인해 주세요")).toBeVisible();
    await form.getByLabel("사업자등록번호", { exact: true }).fill("100-00-00009");
    await form.getByLabel("상호(법인명)").fill(`${name} 스튜디오`);
    await form.getByLabel("대표자명").fill("김대표");
    await form.getByLabel("사업장 주소").fill("서울특별시 강남구 테헤란로 1");
    await form.getByLabel("사업장 지역(시·도)").selectOption("서울");
    await form.getByLabel("업태·종목").fill("서비스업 / 행사 진행");
    await form.getByTestId("business-document-input").setInputFiles(PDF);
    await expect(form.getByTestId("business-document-status")).toBeVisible({ timeout: 20_000 });
    await form.getByRole("button", { name: "임시 저장" }).click();
    await expect(form.getByTestId("form-success")).toContainText("임시 저장");
    await page.reload();
    await expect(page.getByTestId("provider-application-status")).toHaveAttribute("data-status", "draft");
    await expect(page.getByTestId("provider-application-form").getByLabel("한 줄 소개")).toHaveValue("따뜻하고 단정한 진행");
    await expect(page.getByTestId("provider-application-form").getByLabel("사업자등록번호", { exact: true })).toHaveValue("1000000009");
    await expect(page.getByTestId("business-document-status")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.getByTestId("provider-application-form").getByRole("button", { name: "입점 지원서 제출하기" }).click();
    await expectSubmitted(page);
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
    await expect(detail.getByTestId("provider-business-masked")).toHaveText("100-**-*****"); // 번호는 가려서 보인다
    await expect(detail.getByTestId("provider-business-document")).toBeVisible();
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
    await expectSubmitted(page);

    // 4. 관리자: 사업자 확인 4항목 없이는 승인 불가 → 번호 열람(사유 필수) → 4항목 확인 → 승인 → 검증 수준 변경(사유 필수)
    await admin.reload();
    const detail2 = admin.getByTestId("provider-application-detail");
    await detail2.getByTestId("provider-approve").getByRole("button", { name: "승인" }).click();
    await expect(detail2.getByTestId("provider-approve")).toContainText("사업자 확인 항목 4개");
    const reveal = detail2.getByTestId("provider-reveal-business-number");
    await reveal.getByRole("button", { name: "번호 원문 보기" }).click();
    await expect(reveal.getByRole("alert")).toContainText("5자 이상");
    await reveal.getByRole("textbox").fill("사업자등록증과 대조하기 위해 열람");
    await reveal.getByRole("button", { name: "번호 원문 보기" }).click();
    await expect(reveal.getByTestId("form-success")).toContainText("1000000009");
    const check = detail2.getByTestId("business-check-form");
    await check.getByTestId("business-check-numberMatches").check();
    await check.getByTestId("business-check-nameMatches").check();
    await check.getByTestId("business-check-documentOk").check();
    await check.getByTestId("business-check-save").click();
    await expect(check.getByTestId("form-success")).toContainText("승인할 수 없어요"); // 한 항목이 비어 있으면 승인 불가
    await detail2.getByTestId("provider-approve").getByRole("button", { name: "승인" }).click();
    await expect(detail2.getByTestId("provider-approve")).toContainText("사업자 확인 항목 4개");
    await check.getByTestId("business-check-statusOk").check();
    await check.getByTestId("business-check-save").click();
    await expect(check.getByTestId("form-success")).toContainText("이제 승인할 수 있어요");
    await detail2.getByTestId("provider-approve").getByRole("button", { name: "승인" }).click();
    await expect(admin.getByTestId("provider-application-detail")).toHaveAttribute("data-status", "approved");
    await expect(admin.getByTestId("provider-business")).toContainText("사업자 확인 완료");
    await expect(admin.getByTestId("provider-verification-events")).toContainText("승인 (사업자 확인 완료)");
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
    await expect(page.getByTestId("provider-business-summary")).toContainText("사업자 확인 완료");
    await page.goto("/provider/apply");
    await expect(page).toHaveURL(/\/provider$/); // 이미 입점했으면 지원 화면 대신 전문가 공간

    // 6. 사업자 정보 변경 신청: 심사 중에는 새 판매가 멈춘다는 안내
    await page.goto("/provider/business");
    await expect(page.getByTestId("provider-business-current")).toContainText("100-**-*****");
    const change = page.getByTestId("business-change-form");
    await change.getByLabel("사업자 유형").selectOption("corporate");
    await change.getByLabel("사업자등록번호", { exact: true }).fill("100-00-00014");
    await change.getByLabel("상호(법인명)").fill(`${name} 주식회사`);
    await change.getByLabel("대표자명").fill("김대표");
    await change.getByLabel("사업장 주소").fill("서울특별시 서초구 서초대로 1");
    await change.getByLabel("사업장 지역(시·도)").selectOption("서울");
    await change.getByLabel("업태·종목").fill("서비스업 / 행사 진행");
    await change.getByTestId("business-document-input").setInputFiles(PDF);
    await expect(change.getByTestId("business-document-status")).toBeVisible({ timeout: 20_000 });
    await change.getByRole("button", { name: "사업자 정보 변경 신청" }).click();
    // 신청되면 화면이 "심사 중" 안내로 바뀌고 입력 폼은 사라진다 (심사 중에는 또 신청할 수 없다)
    await expect(page.getByTestId("provider-business-change-status")).toHaveAttribute("data-status", "submitted");
    await expect(page.getByTestId("provider-business-change-status")).toContainText("새 판매는 멈춰 있어요");
    await expect(page.getByTestId("business-change-form")).toHaveCount(0);
    await page.goto("/provider");
    await expect(page.getByTestId("provider-change-pending")).toBeVisible();
  } finally {
    // 테스트용 관리자 권한은 남기지 않음
    await revokeRoleDirect(adminUser.id, "admin");
  }
});
