import { expect, newContext, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { createMember, dbQuery } from "../support/fixtures";

test.beforeAll(requireTestEnv);
test.setTimeout(120_000);

type Seed = { slug: string; productId: string; versionId: string };

/** 사업자(입점·사업자 확인 완료)와 상품 1개를 DB에 직접 만든다. approved=true 면 승인·공개 상태까지 */
async function seedProduct(opts: { title: string; category: "emcee" | "singer"; price: number; approved: boolean }): Promise<Seed> {
  const provider = await createMember("pubprov");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, $2, $3)", [provider.id, opts.category, `${opts.title} 사업자`]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [provider.id, number, `${provider.id}/biz.pdf`],
  );
  const [{ id: productId, slug }] = await dbQuery<{ id: string; slug: string }>("insert into public.products (provider_id, category_slug) values ($1, $2) returning id, slug", [provider.id, opts.category]);
  const [{ id: versionId }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, inclusions, cancellation_policy)
     values ($1, 1, $2, '하객 눈높이에 맞춘 진행', '결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다.', 'wedding', '{서울,경기}', $3, '{사전 미팅 1회}', '행사 7일 전까지 무료 취소') returning id`,
    [productId, opts.title, opts.price],
  );
  await dbQuery("insert into public.product_version_options (version_id, position, name, extra_price) values ($1, 0, '리허설 추가', 50000)", [versionId]);
  if (opts.approved) {
    await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [versionId]);
    await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now(), review_note = '내부 심사 메모' where id = $1", [versionId]);
    await dbQuery("update public.products set published_version_id = $2 where id = $1", [productId, versionId]);
  }
  return { slug, productId, versionId };
}

test("고객 상품 조회: 공개 상품만 보이고, 필터·정렬·상세가 동작하며, 비공개는 404", async ({ browser }) => {
  const tag = String(Date.now() % 100000).padStart(5, "0");
  const a = await seedProduct({ title: `공개사회 ${tag}`, category: "emcee", price: 300000, approved: true });
  const b = await seedProduct({ title: `공개축가 ${tag}`, category: "singer", price: 450000, approved: true });
  const c = await seedProduct({ title: `초안상품 ${tag}`, category: "emcee", price: 100000, approved: false });
  const card = (page: import("@playwright/test").Page, title: string) => page.locator(`[data-testid=product-card][data-title="${title}"]`);

  const page = await (await newContext(browser)).newPage(); // 비로그인
  await page.goto("/products");
  await expect(card(page, `공개사회 ${tag}`)).toBeVisible();
  await expect(card(page, `공개축가 ${tag}`)).toBeVisible();
  await expect(card(page, `초안상품 ${tag}`)).toHaveCount(0); // 심사 전 상품은 안 보인다

  // 분야 필터
  await page.goto("/products?category=emcee");
  await expect(card(page, `공개사회 ${tag}`)).toBeVisible();
  await expect(card(page, `공개축가 ${tag}`)).toHaveCount(0);
  // 지역 필터 (다른 지역에는 안 나옴)
  await page.goto("/products?region=" + encodeURIComponent("부산"));
  await expect(card(page, `공개사회 ${tag}`)).toHaveCount(0);
  await page.goto("/products?region=" + encodeURIComponent("서울"));
  await expect(card(page, `공개사회 ${tag}`)).toBeVisible();

  // 가격 정렬: 높은 가격순이면 축가(45만)가 사회(30만)보다 앞
  await page.goto("/products?sort=price_desc");
  const titles = await page.locator("[data-testid=product-card]").evaluateAll((els) => els.map((e) => e.getAttribute("data-title")));
  expect(titles.indexOf(`공개축가 ${tag}`)).toBeGreaterThanOrEqual(0);
  expect(titles.indexOf(`공개축가 ${tag}`)).toBeLessThan(titles.indexOf(`공개사회 ${tag}`));

  // 상세
  await page.goto(`/products/${a.slug}`);
  await expect(page.getByTestId("product-title")).toHaveText(`공개사회 ${tag}`);
  await expect(page.getByTestId("product-verified")).toBeVisible();
  await expect(page.getByTestId("product-price")).toContainText("300,000원");
  await expect(page.getByTestId("product-options")).toContainText("리허설 추가");
  await expect(page.getByTestId("product-detail")).not.toContainText("내부 심사 메모");

  // 비공개·없는 주소는 404
  expect((await page.goto(`/products/${c.slug}`))!.status()).toBe(404);
  expect((await page.goto("/products/g-nothing000"))!.status()).toBe(404);

  // 판매 중지하면 목록과 상세에서 사라진다
  await dbQuery("update public.products set status = 'suspended' where id = $1", [b.productId]);
  await page.goto("/products");
  await expect(card(page, `공개축가 ${tag}`)).toHaveCount(0);
  expect((await page.goto(`/products/${b.slug}`))!.status()).toBe(404);
});
