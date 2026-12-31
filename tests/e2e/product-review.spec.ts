import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery, grantRoleDirect } from "../support/fixtures";
import { totp } from "../support/totp";

test.beforeAll(requireTestEnv);
test.setTimeout(240_000);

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

test("후기: 행사일이 지난 확정 예약만 작성 → 상품 페이지에 표시 → 메이트 답글 → 관리자 숨김", async ({ browser }) => {
  const tag = String(Date.now() % 100000);
  const title = `후기시험 ${tag}`;
  const provider = await createMember("revprov");
  const customer = await createMember("revcust");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '후기 시험 사회자')", [provider.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [provider.id, number, `${provider.id}/biz.pdf`],
  );
  const [{ id: productId, slug }] = await dbQuery<{ id: string; slug: string }>("insert into public.products (provider_id, category_slug) values ($1, 'emcee') returning id, slug", [provider.id]);
  const [{ id: versionId }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     values ($1, 1, $2, '하객 눈높이에 맞춘 진행', '결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다.', 'wedding', '{서울}', 300000, '행사 7일 전까지 무료 취소') returning id`,
    [productId, title],
  );
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [versionId]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [versionId]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [productId, versionId]);
  // 확정+행사일 지남(후기 가능) 1건, 확정+행사일 미래(후기 불가) 1건
  const past = addDays(kstToday(), -3);
  const future = addDays(kstToday(), 20);
  const [{ id: pastRes }] = await dbQuery<{ id: string }>(
    `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
     values ($1, $2, $3, $4, $5, $6, 'accepted', now()) returning id`, [productId, versionId, provider.id, customer.id, past, title]);
  const [{ id: futureRes }] = await dbQuery<{ id: string }>(
    `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
     values ($1, $2, $3, $4, $5, $6, 'accepted', now()) returning id`, [productId, versionId, provider.id, customer.id, future, title]);

  // 고객: 행사일이 지난 예약에만 "후기 쓰기"가 보인다
  const cust = await loginPage(browser, customer.email);
  await cust.goto("/me/reservations");
  await expect(cust.getByTestId("write-review-link")).toHaveCount(1);
  await cust.goto(`/me/reservations/${futureRes}/review`);
  await expect(cust.getByTestId("not-found")).toBeVisible(); // 행사일 전에는 쓸 수 없다
  await cust.goto(`/me/reservations/${pastRes}/review`);
  await cust.waitForLoadState("networkidle");
  await cust.locator('[data-testid=review-rating][data-rating="4"]').click();
  await cust.locator("#review-body").fill("차분하고 매끄럽게 진행해 주셨어요. 하객 반응이 좋았습니다.");
  await cust.getByTestId("review-submit").click();
  await cust.waitForURL(/\/me\/reservations\?reviewed=1/);
  await expect(cust.getByTestId("review-posted")).toBeVisible();
  await expect(cust.getByTestId("write-review-link")).toHaveCount(0); // 이미 썼다
  await cust.goto(`/me/reservations/${pastRes}/review`);
  await expect(cust.getByTestId("not-found")).toBeVisible(); // 두 번 쓸 수 없다

  // 비로그인 고객이 상품 페이지에서 후기와 신뢰도를 본다 (작성자는 첫 글자만)
  const anon = await (await newContext(browser)).newPage();
  await anon.goto(`/products/${slug}`);
  await expect(anon.getByTestId("product-review")).toHaveCount(1);
  await expect(anon.getByTestId("product-reviews")).toContainText("4점");
  await expect(anon.getByTestId("product-reviews")).toContainText("차분하고 매끄럽게 진행");
  await expect(anon.getByTestId("provider-trust")).toContainText("진행한 예약 1건");
  await expect(anon.getByTestId("product-reviews")).not.toContainText(customer.email);

  // 사업자: 답글
  const prov = await loginPage(browser, provider.email);
  await prov.goto("/provider/reviews");
  await expect(prov.getByTestId("provider-review")).toHaveCount(1);
  await prov.getByTestId("review-reply-form").locator("input[name=reply]").fill("감사합니다. 또 뵙겠습니다");
  await prov.getByTestId("review-reply-form").getByRole("button", { name: "답글 등록하기" }).click();
  await expect(prov.getByTestId("provider-review-reply")).toContainText("감사합니다");
  await anon.reload();
  await expect(anon.getByTestId("product-review-reply")).toContainText("감사합니다");

  // 관리자: 후기를 숨기면 상품 페이지에서 사라진다
  const adminUser = await createMember("revadmin");
  await grantRoleDirect(adminUser.id, "admin");
  const admin = await loginPage(browser, adminUser.email);
  await admin.goto("/admin/product-reviews");
  await expect(admin).toHaveURL(/\/admin\/mfa/);
  await admin.waitForLoadState("networkidle");
  const secret = (await admin.getByTestId("mfa-secret").textContent())!.trim();
  await admin.getByLabel(/6자리 코드/).fill(totp(secret));
  await admin.getByRole("button", { name: "확인" }).click();
  await expect(admin).toHaveURL(/\/admin\/product-reviews$/, { timeout: 15_000 });
  await admin.waitForLoadState("networkidle");
  const row = admin.locator('[data-testid=admin-product-review]').filter({ hasText: "차분하고 매끄럽게 진행" });
  await expect(row).toHaveCount(1);
  await row.getByTestId("admin-review-hide-form").locator("input[name=note]").fill("부적절한 표현 신고");
  await row.getByTestId("admin-review-hide-form").getByRole("button", { name: "숨기기" }).click();
  await expect(row).toHaveCount(0); // 공개 중 목록에서 사라진다
  const [{ is_hidden }] = await dbQuery<{ is_hidden: boolean }>("select is_hidden from public.product_reviews where product_id = $1", [productId]);
  expect(is_hidden).toBe(true);
  await anon.reload();
  await expect(anon.getByTestId("product-review")).toHaveCount(0);
  await expect(anon.getByTestId("provider-trust")).not.toContainText("후기 평균");
});
