import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { isValidBusinessNumber } from "../../src/lib/business/business-number";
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

/** 검증식에 맞는 시험용 사업자번호 (같은 DB에서 다시 돌려도 중복 사업자로 막히지 않게 매번 새로 만든다. 앞자리 100은 가림 표시 확인용) */
function testBusinessNumber(): string {
  const base = `100${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
  return [..."0123456789"].map((d) => base + d).find(isValidBusinessNumber)!;
}
const withDashes = (n: string) => `${n.slice(0, 3)}-${n.slice(3, 5)}-${n.slice(5)}`;
const BUSINESS_NUMBER = testBusinessNumber();
const CHANGED_BUSINESS_NUMBER = testBusinessNumber();

/** 그림 한 장 (사진은 화면에서 다시 그려 올리므로 진짜 그림이어야 한다) */
const PNG = { name: "work.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };
/** 촬영 위치가 적힌 아주 작은 영상 파일 */
const box = (kind: string, body: string) => { const b = Buffer.alloc(8 + body.length); b.writeUInt32BE(b.length, 0); b.write(kind + body, 4, "latin1"); return b; };
const MP4 = { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.concat([box("ftyp", "isom0000"), box("moov", "udta+37.5665+126.9780/")]) };
const PDF = { name: "biz.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% e2e test document\n") };

/**
 * 제출 준비 상태 진단용 (항목 이름과 "입력 여부"만 기록한다. 입력값·번호·파일 경로 같은 실제 값은 절대 기록하지 않는다)
 */
async function readiness(page: Page): Promise<string> {
  const info = await page.evaluate(() => {
    const form = document.querySelector('[data-testid="provider-application-form"]');
    if (!form) return { form: "없음" };
    const items: string[] = [];
    form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input[name], select[name], textarea[name]").forEach((el) => {
      if (el.name === "intent") return;
      const type = (el as HTMLInputElement).type;
      const ok = type === "checkbox" ? (el as HTMLInputElement).checked : el.value.trim().length > 0;
      items.push(`${el.name}=${type === "checkbox" ? (ok ? "체크됨" : "체크 안 됨") : ok ? "입력됨" : "비어 있음"}`);
    });
    const alerts = Array.from(form.querySelectorAll('[role="alert"]')).map((a) => (a.textContent ?? "").trim());
    return {
      form: "있음",
      items,
      fileStatus: document.querySelector('[data-testid="business-document-status"]') ? "표시됨" : "표시 안 됨",
      status: document.querySelector('[data-testid="provider-application-status"]')?.getAttribute("data-status") ?? "없음",
      alerts,
      submitDisabled: Array.from(form.querySelectorAll("button")).filter((b) => /제출/.test(b.textContent ?? "")).map((b) => (b as HTMLButtonElement).disabled),
    };
  });
  return JSON.stringify(info);
}

/** 입점 지원서 필수 항목 (항목 이름만 다룬다. 값은 읽어도 "입력 여부"만 계산하고 어디에도 기록하지 않는다) */
const REQUIRED_FIELDS = [
  "category", "displayName", "regions", "works", "bio", "productTitle", "productPrice", "productPolicy", "businessNumber", "legalName", "representativeName", "businessAddress", "documentPath",
] as const;

/** 필수 항목 중 지금 비어 있는 항목 이름 목록 (동의는 체크 여부). 값 자체는 반환하지 않는다 */
async function missingRequired(page: Page): Promise<string[]> {
  return page.evaluate((names) => {
    const form = document.querySelector('[data-testid="provider-application-form"]');
    if (!form) return ["(폼 없음)"];
    const missing: string[] = [];
    for (const n of names) {
      const el = form.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[name="${n}"]`);
      if (!el || el.value.trim().length === 0) missing.push(n);
    }
    const consent = form.querySelector<HTMLInputElement>('[data-testid="consent"] input[type="checkbox"]');
    if (!consent || !consent.checked) missing.push("consent");
    return missing;
  }, [...REQUIRED_FIELDS]);
}

/** "저장하고 다음"으로 단계를 옮긴다. 넘어갈 때마다 임시 저장된다 (J11) */
async function nextStep(page: Page, to: number) {
  await page.getByTestId("application-next").click();
  await expect(page.getByTestId("application-step")).toHaveAttribute("data-step", String(to));
}

/** 지정한 항목이 지금 채워져 있어야 한다. 비어 있으면 항목 이름과 시점만 알리고 실패시킨다 (값은 기록하지 않는다) */
async function expectFilled(page: Page, names: string[], stage: string) {
  const missing = await page.evaluate((list) => {
    const form = document.querySelector('[data-testid="provider-application-form"]');
    if (!form) return ["(폼 없음)"];
    return list.filter((n) => {
      const el = form.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[name="${n}"]`);
      return !el || el.value.trim().length === 0;
    });
  }, names);
  expect(missing, `[진단] ${stage}: 비어 있는 항목 = ${missing.join(", ") || "(없음)"}`).toEqual([]);
}

/** 필수 항목이 모두 남아 있어야 한다. 비어 있으면 어느 항목이 어느 시점에 비었는지 알리고 실패시킨다 */
async function expectRequiredPresent(page: Page, stage: string) {
  const missing = await missingRequired(page);
  expect(missing, `[진단] ${stage}: 비어 있는 필수 항목 = ${missing.join(", ") || "(없음)"}`).toEqual([]);
}

/** 제출 뒤 "제출 완료" 상태가 될 때까지 기다린다. 실패하면 제출 직전·직후 준비 상태와 화면 오류(항목별)를 함께 알린다 */
async function expectSubmitted(page: Page, before: string, missingBefore: string[]) {
  try {
    await expect(page.getByTestId("provider-application-status")).toHaveAttribute("data-status", "submitted", { timeout: 20_000 });
  } catch (e) {
    const shown = await page.getByTestId("form-error").allTextContents();
    const after = await readiness(page).catch(() => "(읽기 실패)");
    const kind = missingBefore.length > 0
      ? `입력 누락(제출 직전에 이미 비어 있던 필수 항목: ${missingBefore.join(", ")})`
      : "필수 입력은 모두 있었는데 제출이 거절됨 (제출 요청 이후 서버 검사·처리 단계 문제)";
    throw new Error(
      `제출이 완료되지 않았어요.\n[진단] 분류: ${kind}\n[진단] 화면 오류: ${shown.join(" | ") || "(없음)"}\n[진단] 제출 직전 준비 상태: ${before}\n[진단] 제출 실패 후 상태: ${after}\n${String(e)}`,
    );
  }
}

test("메이트 입점: 지원(사진·영상·사업자등록증·임시 저장·검사·제출) → 관리자 수정 요청 → 재제출 → 사업자 확인 4항목 → 승인 → 검증 수준 변경 → 사업자 정보 변경 신청", async ({ browser }) => {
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
    await expect(form.getByLabel("하는 일")).toContainText("사회자");
    await form.getByLabel("활동 이름", { exact: true }).fill(name);
    await page.getByTestId("application-next").click(); // 빠진 칸이 있으면 저장만 하고 넘어가지 않는다 (받은함 8차 M1)
    await expect(form.getByTestId("form-error")).toContainText("적은 내용은 저장했습니다");
    await expect(page.getByTestId("application-step")).toHaveAttribute("data-step", "1");
    await expect(form.getByLabel("하는 일")).toBeFocused(); // 첫 빈칸으로 간다
    await expect(form.getByText("하는 일을 선택해 주세요")).toBeVisible();
    for (const t of ["소개를 20자 이상", "작업 사진이나 영상을 하나 이상", "활동 지역을 하나 이상"]) await expect(form.getByText(t)).toBeVisible();
    for (const t of ["한 줄 소개", "포트폴리오 링크", "인스타그램"]) await expect(form.getByLabel(t)).toHaveCount(0); // 꼭 필요하지 않은 칸은 묻지 않는다 (D-081)

    await form.getByLabel("하는 일").selectOption("emcee");
    for (const x of ["서울", "경기"]) await form.getByTestId("application-regions").getByLabel(x, { exact: true }).check();
    await form.getByLabel("소개", { exact: true }).fill("결혼식 사회 8년 경력의 사회자입니다. 하객 눈높이에 맞춘 진행을 합니다.");
    // 작업 사진·영상: 허용하지 않는 파일은 이유를 알리고, 사진 두 장과 영상 하나를 한 번에 올린다
    await form.getByTestId("works-input").setInputFiles({ name: "a.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
    await expect(form.getByTestId("works-error")).toContainText("jpg, png, webp");
    await form.getByTestId("works-input").setInputFiles({ name: "song.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("ID3") });
    await expect(form.getByTestId("works-error")).toContainText("노래하는 영상을 올려 주세요"); // M5
    await expect(form.getByTestId("works-ask")).toContainText("진행하는 모습"); // 사회자에게 맞춘 안내
    await form.getByTestId("works-input").setInputFiles([PNG, PNG, MP4]);
    await expect(form.getByTestId("works-list").locator("li")).toHaveCount(3, { timeout: 20_000 });
    await expect(form.getByTestId("works-list").locator("video")).toHaveCount(1);
    await form.getByTestId("works-input").setInputFiles([MP4, MP4, MP4]);
    await expect(form.getByTestId("works-error")).toContainText("영상은 3개까지", { timeout: 20_000 });
    await expect(form.getByTestId("works-list").locator("video")).toHaveCount(3);
    for (const left of [2, 1]) {
      await form.getByRole("button", { name: "영상 빼기" }).last().click();
      await expect(form.getByTestId("works-list").locator("video")).toHaveCount(left);
    }
    await form.getByRole("button", { name: "사진 2 빼기" }).click();
    await expect(form.getByTestId("works-list").locator("li")).toHaveCount(2);
    // 올린 영상에서 촬영 위치가 지워졌다
    const clip = await form.getByTestId("works-list").locator("video").getAttribute("src");
    expect(await (await page.request.get(clip!.split("#")[0])).text()).toContain("+00.0000+000.0000/");
    await nextStep(page, 2);

    // 첫 상품 (D-084): 세 칸만 적는다. "30만원"을 30원으로 읽지 않는다
    await expect(form.getByTestId("application-photo-note")).toHaveCount(0);
    await form.getByLabel("시작 가격 (원)").fill("30만원");
    await page.getByTestId("application-next").click();
    await expect(form.getByText("숫자로만 적어 주세요")).toBeVisible();
    await form.getByLabel("시작 가격 (원)").fill("300,000");
    await page.getByTestId("application-next").click();
    for (const t of ["상품 이름을 2자 이상", "취소·변경 정책을 10자 이상"]) await expect(form.getByText(t)).toBeVisible();
    await expect(page.getByTestId("application-step")).toHaveAttribute("data-step", "2");
    await expect(form.getByText("300,000원부터로 보입니다")).toBeVisible();
    await form.getByLabel("상품 이름").fill(`${name} 사회`);
    await form.getByLabel("취소·변경 정책").fill("행사 7일 전까지 무료 취소, 그 뒤에는 협의합니다.");
    await nextStep(page, 3);

    // 마지막 단계에서 빠진 칸은 그 자리에서 알린다
    await form.getByRole("button", { name: "입점 지원서 제출하기" }).click();
    for (const t of ["동의해 주세요", "사업자등록증 파일을 올려 주세요", "상호를 적어 주세요", "대표자 이름을 적어 주세요", "시·도부터"]) await expect(form.getByText(t)).toBeVisible();
    await expect(page.getByTestId("application-step")).toHaveAttribute("data-step", "3");
    await form.getByLabel("상호", { exact: true }).fill(`${name} 스튜디오`);
    await form.getByLabel("대표자 이름", { exact: true }).fill("김대표");
    await form.getByLabel("사업장 주소", { exact: true }).fill("서울특별시 강남구 테헤란로 1");

    // 사업자 확인: 잘못된 번호는 거부 → 올바른 번호와 사업자등록증 업로드 후 임시 저장
    await form.getByTestId("consent").getByRole("checkbox").check();
    await form.getByLabel("사업자등록번호", { exact: true }).fill("1000000010");
    await form.getByRole("button", { name: "임시 저장" }).click();
    await expect(form.getByText("사업자등록번호를 확인해 주세요")).toBeVisible();
    await expect(page.getByTestId("application-step")).toHaveAttribute("data-step", "3");
    // 오류가 난 뒤에도 입력한 값이 그대로 남아 있어야 한다
    await expectFilled(page, ["category", "displayName", "regions", "works", "bio", "productTitle", "productPrice", "productPolicy", "businessNumber"], "오류 화면이 다시 그려진 직후");
    await form.getByLabel("사업자등록번호", { exact: true }).fill(withDashes(BUSINESS_NUMBER));
    await form.getByTestId("business-document-input").setInputFiles(PDF);
    await expect(form.getByTestId("business-document-status")).toBeVisible({ timeout: 20_000 });
    // 저장 직전: 필수 입력이 실제로 모두 남아 있어야 한다 (사라졌다면 입력 직후 폼 초기화 단계의 문제)
    await expectRequiredPresent(page, "저장 직전");
    await form.getByRole("button", { name: "임시 저장" }).click();
    await expect(form.getByTestId("form-success")).toContainText("임시 저장");
    await page.reload();
    await expect(page.getByTestId("provider-application-status")).toHaveAttribute("data-status", "draft");
    // 새로고침 뒤에도 저장한 선택값이 그대로 보여야 한다 (저장된 값이 복원되는지)
    const reloaded = page.getByTestId("provider-application-form");
    await expect(reloaded.getByLabel("하는 일"), "새로고침 뒤 하는 일이 복원되지 않았습니다").toHaveValue("emcee");
    // 새로고침 뒤: 저장 직전에는 있었던 필수 입력이 저장된 값으로 복원되어야 한다 (여기서 비면 저장·복원 단계의 문제)
    await expectRequiredPresent(page, "새로고침 뒤(저장된 값 복원)");
    await expect(reloaded.getByTestId("works-list").locator("li")).toHaveCount(2);
    await expect(page.getByTestId("provider-application-form").getByLabel("사업자등록번호", { exact: true })).toHaveValue(BUSINESS_NUMBER);
    await page.waitForLoadState("networkidle");
    await nextStep(page, 2);
    await nextStep(page, 3);
    await expect(page.getByTestId("business-document-status")).toBeVisible();
    const before1 = await readiness(page);
    const missing1 = await missingRequired(page);
    await page.getByTestId("provider-application-form").getByRole("button", { name: "입점 지원서 제출하기" }).click();
    await expectSubmitted(page, before1, missing1);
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
    await expect(detail.getByTestId("provider-application-works").locator("li")).toHaveCount(2); // 올린 사진과 영상을 바로 본다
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
    await page.waitForLoadState("networkidle");
    await form2.getByTestId("application-regions").getByLabel("인천", { exact: true }).check();
    await nextStep(page, 2);
    await nextStep(page, 3);
    const before2 = await readiness(page);
    const missing2 = await missingRequired(page);
    await form2.getByRole("button", { name: "입점 지원서 제출하기" }).click();
    await expectSubmitted(page, before2, missing2);

    // 4. 관리자: 사업자 확인 4항목 없이는 승인 불가 → 번호 열람(사유 필수) → 4항목 확인 → 승인 → 검증 수준 변경(사유 필수)
    await admin.reload();
    const detail2 = admin.getByTestId("provider-application-detail");
    await expect(detail2.getByTestId("provider-approve-off")).toBeDisabled(); // 저장하기 전에는 누를 수 없고 이유가 보인다 (J7). DB의 거절은 41번 pgTAP이 확인한다
    await expect(detail2.getByTestId("approve-why")).toContainText("4항목을 모두 확인하고 저장");
    const reveal = detail2.getByTestId("provider-reveal-business-number");
    await reveal.getByRole("button", { name: "번호 원문 보기" }).click();
    await expect(reveal.getByRole("alert")).toContainText("5자 이상");
    await reveal.getByRole("textbox").fill("사업자등록증과 대조하기 위해 열람");
    await reveal.getByRole("button", { name: "번호 원문 보기" }).click();
    await expect(reveal.getByTestId("form-success")).toContainText(BUSINESS_NUMBER);
    const check = detail2.getByTestId("business-check-form");
    await expect(detail2.getByTestId("provider-business-info")).toContainText(`${name} 스튜디오`); // 메이트가 적은 내용이 그대로 보인다 (D-083)
    await expect(detail2.getByTestId("provider-business-info")).toContainText("개인사업자"); // 유형은 번호로 안다
    await expect(check.getByLabel("사업장 주소", { exact: true })).toBeHidden(); // 다시 적지 않는다. 틀렸을 때만 펼친다
    await check.getByText("틀린 곳 고치기").click();
    await check.getByLabel("사업장 주소", { exact: true }).fill("강남구 테헤란로 1");
    await check.getByTestId("business-check-numberMatches").check();
    await check.getByTestId("business-check-nameMatches").check();
    await check.getByTestId("business-check-documentOk").check();
    await check.getByTestId("business-check-save").click();
    await expect(check.getByTestId("form-error")).toContainText("시·도부터");
    await check.getByLabel("사업장 주소", { exact: true }).fill("서울특별시 강남구 테헤란로 1");
    await check.getByTestId("business-check-save").click();
    await expect(check.getByTestId("form-success")).toContainText("승인할 수 없습니다"); // 한 항목이 비어 있으면 승인 불가
    await expect(detail2.getByTestId("provider-approve-off")).toBeDisabled(); // 저장하기 전에는 누를 수 없고 이유가 보인다 (J7). DB의 거절은 41번 pgTAP이 확인한다
    await expect(detail2.getByTestId("approve-why")).toContainText("4항목을 모두 확인하고 저장");
    await check.getByTestId("business-check-statusOk").check();
    await check.getByTestId("business-check-save").click();
    await expect(check.getByTestId("form-success")).toContainText("이제 승인할 수 있습니다");
    await expect(detail2.getByTestId("approve-product")).toContainText("300,000원부터"); // 승인 전에 함께 공개될 상품을 본다
    await detail2.getByTestId("provider-approve").getByRole("button", { name: "승인" }).click();
    await expect(admin.getByTestId("provider-application-detail")).toHaveAttribute("data-status", "approved");
    await expect(admin.getByTestId("provider-business")).toContainText("사업자 확인 완료");
    await expect(admin.getByTestId("provider-verification-events")).toContainText("승인 (사업자 확인 완료)");
    await expect(admin.getByTestId("provider-application-history")).toContainText("수정 요청");
    const manage = admin.getByTestId("provider-manage");
    await expect(manage.getByTestId("provider-verification-current")).toContainText("사업자 확인");
    await manage.getByTestId("provider-verify-documents").getByRole("button").click();
    await expect(manage.getByRole("alert")).toContainText("5자 이상");
    await manage.getByTestId("provider-verify-documents").getByRole("textbox").fill("사업자등록증과 경력 증빙을 확인했습니다");
    await manage.getByTestId("provider-verify-documents").getByRole("button").click();
    // 처리가 끝났다는 결과가 화면에 나온 뒤에 새로고침한다 (저장이 끝나기 전에 새로고침하면 옛 값이 보인다)
    await expect(manage.getByTestId("provider-verify-documents").getByTestId("form-success")).toContainText("검증 수준을 바꿨습니다");
    await admin.reload();
    await expect(admin.getByTestId("provider-verification-current")).toContainText("서류 확인");

    // 5. 지원자: 메이트 공간에서 공개 프로필 요약 확인
    await page.goto("/provider/profile");
    await expect(page.getByTestId("provider-profile-summary")).toContainText(name);
    await expect(page.getByTestId("provider-profile-summary")).toContainText("서류 확인");
    await expect(page.getByTestId("mate-work").getByTestId("work-video")).toHaveCount(1); // 지원서에 올린 사진과 영상이 그대로 작업 사진이 된다
    await expect(page.getByTestId("mate-work")).toContainText("작업 사진 1장");
    await expect(page.getByTestId("provider-business-summary")).toContainText("사업자 확인 완료");
    await page.goto("/provider/apply");
    await expect(page).toHaveURL(/\/provider$/); // 이미 입점했으면 지원 화면 대신 메이트 공간

    // 한 번의 승인으로 첫 상품까지 공개되어 목록과 상품 화면에 바로 나온다 (D-084). 날짜를 열기 전에는 예약할 수 없다
    await page.goto("/provider/products");
    await expect(page.getByText(`${name} 사회`).first()).toBeVisible();
    const guest = await (await newContext(browser)).newPage();
    await guest.goto("/providers?event=wedding&category=emcee");
    const card = guest.getByTestId("provider-card").filter({ hasText: name });
    await expect(card).toContainText("30만원");
    await expect(card).not.toContainText("상품 준비 중");
    await card.click();
    await expect(guest.getByTestId("provider-public-page")).toContainText(`${name} 사회`);
    await guest.getByText(`${name} 사회`).first().click();
    await expect(guest).toHaveURL(/\/products\//);
    await expect(guest.getByText("행사 7일 전까지 무료 취소").first()).toBeVisible();
    await expect(guest.locator("[data-testid=reservation-day]")).toHaveCount(0);
    await guest.context().close();

    // 6. 사업자 정보 변경 신청: 심사 중에는 새 판매가 멈춘다는 안내
    await page.goto("/provider/business");
    await expect(page.getByTestId("provider-business-current")).toContainText("100-**-*****");
    const change = page.getByTestId("business-change-form");
    await change.getByLabel("사업자 유형").selectOption("corporate");
    await change.getByLabel("사업자등록번호", { exact: true }).fill(withDashes(CHANGED_BUSINESS_NUMBER));
    await change.getByLabel("상호(법인명)").fill(`${name} 주식회사`);
    await change.getByLabel("대표자명").fill("김대표");
    await change.getByLabel("사업장 주소").fill("서울특별시 서초구 서초대로 1");
    await change.getByLabel("사업장 지역(시·도)").selectOption("서울");
    await change.getByLabel("업태·종목").fill("서비스업 / 행사 진행");
    await change.getByTestId("business-document-input").setInputFiles(PDF);
    await expect(change.getByTestId("business-document-status")).toBeVisible({ timeout: 20_000 });
    await change.getByRole("button", { name: "변경 신청하기" }).click();
    // 신청되면 화면이 "심사 중" 안내로 바뀌고 입력 폼은 사라진다 (심사 중에는 또 신청할 수 없다)
    await expect(page.getByTestId("provider-business-change-status")).toHaveAttribute("data-status", "submitted");
    await expect(page.getByTestId("provider-business-change-status")).toContainText("새 판매는 멈춰 있습니다");
    await expect(page.getByTestId("business-change-form")).toHaveCount(0);
    await page.goto("/provider/profile");
    await expect(page.getByTestId("provider-change-pending")).toBeVisible();
  } finally {
    // 테스트용 관리자 권한은 남기지 않음
    await revokeRoleDirect(adminUser.id, "admin");
  }
});
