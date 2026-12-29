import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery, grantRoleDirect } from "../support/fixtures";
import { totp } from "../support/totp";

test.beforeAll(requireTestEnv);
test.setTimeout(180_000);

async function loginPage(browser: Browser, email: string): Promise<Page> {
  const page = await (await newContext(browser)).newPage();
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
}

/** 입점·사업자 확인이 끝난 사업자와, 심사 대기 상태의 상품 1개(버전 1)를 DB에 직접 만든다 (화면 흐름은 provider-products 시험이 확인) */
async function seedSubmittedProduct(title: string) {
  const provider = await createMember("pprov");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', $2)", [provider.id, `${title} 사업자`]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [provider.id, number, `${provider.id}/biz.pdf`],
  );
  const [{ id: productId }] = await dbQuery<{ id: string }>("insert into public.products (provider_id, category_slug) values ($1, 'emcee') returning id", [provider.id]);
  const [{ id: versionId }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     values ($1, 1, $2, '하객 눈높이에 맞춘 진행', '결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다.', 'wedding', '{서울,경기}', 300000, '행사 7일 전까지 무료 취소') returning id`,
    [productId, title],
  );
  await dbQuery("insert into public.product_version_options (version_id, position, name, extra_price) values ($1, 0, '리허설 추가', 50000)", [versionId]);
  await dbQuery("insert into public.product_version_photos (version_id, position, storage_path) values ($1, 0, $2)", [versionId, `${provider.id}/p1.jpg`]);
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [versionId]);
  return { provider, productId, versionId };
}

test("관리자 상품 심사: 승인 → 수정본 비교·수정 요청·반려(공개본 유지) → 판매 중지·해제", async ({ browser }) => {
  const title = `심사시험 ${Date.now() % 100000}`;
  const { provider, productId, versionId } = await seedSubmittedProduct(title);
  const adminUser = await createMember("padmin");
  await grantRoleDirect(adminUser.id, "admin");

  const admin = await loginPage(browser, adminUser.email);
  await admin.goto("/admin/products");
  await expect(admin).toHaveURL(/\/admin\/mfa/);
  await admin.waitForLoadState("networkidle");
  const secret = (await admin.getByTestId("mfa-secret").textContent())!.trim();
  await admin.getByLabel(/6자리 코드/).fill(totp(secret));
  await admin.getByRole("button", { name: "확인" }).click();
  await expect(admin).toHaveURL(/\/admin\/products$/, { timeout: 15_000 });
  await admin.waitForLoadState("networkidle");

  // 1) 심사 대기 목록 → 상세 → 승인
  await admin.locator(`[data-testid=product-review][data-title="${title}"]`).click();
  await expect(admin.getByTestId("product-review-detail")).toHaveAttribute("data-status", "submitted");
  await expect(admin.getByTestId("product-review-content")).toContainText("리허설 추가");
  await expect(admin.getByTestId("product-is-revision")).toHaveCount(0);
  await admin.getByTestId("product-approve").getByRole("button", { name: "승인" }).click();
  await expect(admin.getByTestId("product-review-detail")).toHaveAttribute("data-status", "approved");
  const [{ published_version_id }] = await dbQuery<{ published_version_id: string }>("select published_version_id from public.products where id = $1", [productId]);
  expect(published_version_id).toBe(versionId);

  // 2) 수정본(버전 2) 심사 대기 → 바뀐 항목 표시 → 수정 요청
  const [{ id: v2 }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     values ($1, 2, $2, '하객 눈높이에 맞춘 진행', '결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다.', 'wedding', '{서울,경기}', 250000, '행사 7일 전까지 무료 취소') returning id`,
    [productId, `${title} 수정본`],
  );
  await dbQuery("insert into public.product_version_photos (version_id, position, storage_path) values ($1, 0, $2)", [v2, `${provider.id}/p1.jpg`]);
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [v2]);
  await admin.goto(`/admin/products/${v2}`);
  await expect(admin.getByTestId("product-is-revision")).toBeVisible();
  await expect(admin.locator('[data-testid=product-review-content] [data-changed=true]')).toHaveCount(3); // 상품명, 시작가, 옵션(수정본에는 없음)
  await admin.getByTestId("product-request-revision").locator("input[name=note]").fill("가격 안내를 더 구체적으로 적어 주세요");
  await admin.getByTestId("product-request-revision").getByRole("button", { name: "수정 요청" }).click();
  await expect(admin.getByTestId("product-review-detail")).toHaveAttribute("data-status", "revision_requested");

  // 3) 수정본을 다시 요청 → 반려해도 공개본은 그대로
  await dbQuery("update public.product_versions set status = 'submitted' where id = $1", [v2]);
  await admin.reload();
  await admin.getByTestId("product-reject").locator("input[name=note]").fill("가격 정책이 맞지 않습니다");
  await admin.getByTestId("product-reject").getByRole("button", { name: "반려" }).click();
  await expect(admin.getByTestId("product-review-detail")).toHaveAttribute("data-status", "rejected");
  const [after] = await dbQuery<{ published_version_id: string; status: string }>(
    "select p.published_version_id, v.status from public.products p join public.product_versions v on v.id = p.published_version_id where p.id = $1", [productId]);
  expect(after.published_version_id).toBe(versionId);
  expect(after.status).toBe("approved");

  // 4) 판매 중지 → 해제
  await admin.goto(`/admin/products/${versionId}`);
  await admin.getByTestId("product-suspension-form").locator("input[name=note]").fill("허위 경력 신고 접수");
  await admin.getByTestId("product-suspension-form").getByRole("button", { name: "판매 중지" }).click();
  await expect(admin.getByTestId("product-review-detail")).toHaveAttribute("data-product-status", "suspended");
  await admin.getByTestId("product-suspension-form").locator("input[name=note]").fill("확인 완료");
  await admin.getByTestId("product-suspension-form").getByRole("button", { name: "판매 중지 풀기" }).click();
  await expect(admin.getByTestId("product-review-detail")).toHaveAttribute("data-product-status", "active");

  // 사업자에게 알림이 갔다
  const [{ n }] = await dbQuery<{ n: string }>("select count(*)::text as n from public.notifications where user_id = $1 and kind like 'product.%'", [provider.id]);
  expect(Number(n)).toBeGreaterThanOrEqual(4); // 승인·수정 요청·반려·중지(+해제)
});
