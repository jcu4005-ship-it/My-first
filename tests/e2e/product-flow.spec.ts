import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery, grantRoleDirect } from "../support/fixtures";
import { totp } from "../support/totp";

test.beforeAll(requireTestEnv);
test.setTimeout(240_000);

// 1x1 PNG
const PNG = { name: "photo.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") };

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

/**
 * 한 흐름: 사업자 상품 등록 → 심사 요청 → (승인 전) 고객에게 안 보임 → 관리자 승인 → 비로그인 고객이 목록·상세에서 봄.
 * 각 단계의 세부 동작은 provider-products / admin-products / public-products 시험이 따로 확인한다.
 */
test("상품 한 흐름: 등록 → 심사 요청 → 승인 전 비공개 → 관리자 승인 → 비로그인 고객 조회", async ({ browser }) => {
  const title = `흐름시험 ${Date.now() % 100000}`;
  const provider = await createMember("flowprov");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '흐름 시험 사회자')", [provider.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [provider.id, number, `${provider.id}/biz.pdf`],
  );
  const customer = await (await newContext(browser)).newPage(); // 비로그인 고객
  const card = `[data-testid=product-card][data-title="${title}"]`;

  // 1) 사업자: 화면에서 등록하고 심사 요청
  const prov = await loginPage(browser, provider.email);
  await prov.goto("/provider/products");
  await prov.getByRole("button", { name: "새 상품 만들기" }).click();
  await prov.waitForURL(/\/provider\/products\/[0-9a-f-]{36}$/);
  await prov.locator("#title").fill(title);
  await prov.locator("#summary").fill("하객 눈높이에 맞춘 진행");
  await prov.locator("#description").fill("결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다. 사전 미팅 1회 포함.");
  await prov.getByTestId("product-event-checks").getByText("웨딩", { exact: true }).click();
  await prov.locator("#regions").fill("서울, 경기");
  await prov.locator("#startingPrice").fill("300000");
  await prov.locator("#cancellationPolicy").fill("행사 7일 전까지 무료 취소, 이후 협의");
  await prov.getByTestId("product-photos-input").setInputFiles(PNG);
  await expect(prov.getByTestId("product-photo-item")).toHaveCount(1, { timeout: 20_000 });
  await prov.getByTestId("product-save").click();
  await expect(prov.getByTestId("form-success")).toContainText("임시 저장했어요");
  await prov.getByTestId("product-submit").click();
  await expect(prov.getByTestId("product-submitted")).toBeVisible();

  const [{ slug, version_id }] = await dbQuery<{ slug: string; version_id: string }>(
    "select p.slug, v.id as version_id from public.products p join public.product_versions v on v.product_id = p.id where p.provider_id = $1", [provider.id]);

  // 2) 승인 전: 고객에게 보이지 않는다 (목록에도 없고, 상세 주소는 404)
  await customer.goto("/products");
  await expect(customer.locator(card)).toHaveCount(0);
  expect((await customer.goto(`/products/${slug}`))!.status()).toBe(404);

  // 3) 관리자: MFA 후 심사 목록에서 승인
  const adminUser = await createMember("flowadmin");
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
  await admin.locator(`[data-testid=product-review][data-title="${title}"]`).click();
  await expect(admin.getByTestId("product-review-detail")).toHaveAttribute("data-status", "submitted");
  await admin.getByTestId("product-approve").getByRole("button", { name: "승인" }).click();
  await expect(admin.getByTestId("product-review-detail")).toHaveAttribute("data-status", "approved");
  const [{ published_version_id }] = await dbQuery<{ published_version_id: string }>("select published_version_id from public.products where slug = $1", [slug]);
  expect(published_version_id).toBe(version_id);

  // 4) 승인 후: 비로그인 고객이 목록과 상세에서 본다
  await customer.goto("/products");
  await expect(customer.locator(card)).toBeVisible();
  // 검색: 상품명 일부로 찾고, 없는 말은 결과가 없다
  await customer.getByTestId("product-search-input").fill(title.slice(0, 6));
  await customer.getByTestId("product-search-form").getByRole("button", { name: "검색" }).click();
  await expect(customer).toHaveURL(/q=/);
  await expect(customer.locator(card)).toBeVisible();
  await customer.goto("/products?q=zzzz없는검색어");
  await expect(customer.locator(card)).toHaveCount(0);
  await customer.goto("/products");
  await customer.locator(card).click();
  await expect(customer).toHaveURL(new RegExp(`/products/${slug}$`));
  await expect(customer.getByTestId("product-title")).toHaveText(title);
  await expect(customer.getByTestId("product-price")).toContainText("300,000원");
  await expect(customer.getByTestId("product-verified")).toBeVisible();
  await expect(customer.getByTestId("product-detail")).not.toContainText("심사");

  // 4-1) 사업자 공개 프로필: 상세에서 이동 → 공개 상품·신뢰 지표가 보이고, 비공개 정보는 없다
  await customer.getByTestId("provider-profile-link").click();
  await expect(customer).toHaveURL(/\/providers\/[A-Za-z0-9_-]+$/);
  await expect(customer.getByTestId("provider-public-page")).toBeVisible();
  await expect(customer.getByTestId("provider-public-product")).toContainText(title);
  await expect(customer.getByTestId("provider-public-trust")).toBeVisible();
  await expect(customer.getByTestId("provider-public-page")).not.toContainText("사업자등록");
  const missing = await customer.goto("/providers/없는-사업자");
  expect(missing?.status()).toBe(404);

  // 5) 메이트는 공개 중 상태를 본다
  await prov.goto("/provider/products");
  await expect(prov.getByTestId("provider-product-item")).toContainText("공개 중");
});
