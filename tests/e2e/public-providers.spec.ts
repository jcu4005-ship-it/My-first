import { expect, newContext, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { createMember, dbQuery, giveProduct } from "../support/fixtures";

test.beforeAll(requireTestEnv);
test.setTimeout(120_000);

/** 사업자 확인이 끝난 메이트(verified=true) 또는 확인 전 메이트를 DB에 직접 만든다 */
async function seedProvider(name: string, category: "emcee" | "singer" | "photographer" | "planner", verified: boolean, photo?: string) {
  const m = await createMember("lstprov");
  const [{ slug }] = await dbQuery<{ slug: string }>(
    "insert into public.provider_profiles (user_id, category_slug, display_name, headline) values ($1, $2, $3, '따뜻하고 차분한 진행') returning slug",
    [m.id, category, name],
  );
  if (verified) {
    const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
    await dbQuery(
      `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
       values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
      [m.id, number, `${m.id}/biz.pdf`],
    );
  }
  await giveProduct(m.id, category, 600_000);
  if (photo) await dbQuery("insert into public.provider_portfolio_items (provider_id, kind, url, title) values ($1, 'photo', $2, '대표')", [m.id, photo]);
  return slug;
}

test("메이트 찾기: 분야를 누르면 그 분야 메이트 프로필만 모이고, 확인 전 메이트는 안 보인다", async ({ browser }) => {
  const tag = String(Date.now() % 100000);
  await seedProvider(`시험사회자 ${tag}`, "emcee", true);
  await seedProvider(`시험작가 ${tag}`, "photographer", true);
  await seedProvider(`미확인사회자 ${tag}`, "emcee", false);
  const card = (page: import("@playwright/test").Page, name: string) => page.getByTestId("providers-list").locator(`[data-testid=provider-card][data-name="${name}"]`);

  const page = await (await newContext(browser)).newPage(); // 로그인 없이
  await page.goto("/providers");
  await expect(card(page, `시험사회자 ${tag}`)).toBeVisible();
  await expect(card(page, `시험작가 ${tag}`)).toBeVisible();
  await expect(card(page, `미확인사회자 ${tag}`)).toHaveCount(0);

  await page.getByTestId("providers-category-emcee").click();
  await expect(page).toHaveURL(/category=emcee/);
  await expect(page.getByTestId("providers-title")).toHaveText("사회자");
  await expect(card(page, `시험사회자 ${tag}`)).toBeVisible();
  await expect(card(page, `시험작가 ${tag}`)).toHaveCount(0);

  await card(page, `시험사회자 ${tag}`).click();
  await expect(page).toHaveURL(/\/providers\/[a-z0-9-]+$/);

  // 홈의 분야 탭도 같은 목록으로 이어진다
  await page.goto("/events/wedding");
  await page.getByTestId("event-service").filter({ hasText: "사진작가" }).click();
  await expect(page).toHaveURL(/\/providers\?event=wedding&category=photographer/);
  await expect(card(page, `시험작가 ${tag}`)).toBeVisible();
  // 시작 가격이 60만원인 메이트는 50만원 이하 조건에서 빠지고, 조건을 지우면 다시 나온다
  await page.setViewportSize({ width: 390, height: 844 }); // 휴대폰: 누르면 올라오는 판. PC에서는 늘 펼쳐져 있다 (D-072)
  await page.getByTestId("filter-price").click();
  await page.getByLabel("최대 (만원)").fill("50");
  await page.getByRole("button", { name: "가격 적용하기" }).click();
  await expect(page).toHaveURL(/max=50/);
  await expect(page.getByTestId("filter-price")).toHaveText("50만원 이하");
  await expect(card(page, `시험작가 ${tag}`)).toHaveCount(0);
  await page.getByTestId("filter-price").click();
  await page.getByRole("link", { name: "가격 조건 지우기" }).click();
  await expect(card(page, `시험작가 ${tag}`)).toBeVisible();
  await page.getByTestId("filter-region").click();
  await page.getByTestId("filter-region-sheet").getByRole("link", { name: "제주" }).click();
  await expect(page.getByTestId("filter-region")).toHaveText("제주");
  await expect(page.getByTestId("filter-region-sheet")).toBeHidden();
  await expect(card(page, `시험작가 ${tag}`)).toHaveCount(0);
});
