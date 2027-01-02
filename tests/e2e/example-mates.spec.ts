import { expect, newContext, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { createMember, dbQuery, giveProduct } from "../support/fixtures";

test.beforeAll(requireTestEnv);

test("메이트가 없는 직군은 예시를 보여 주고, 실제 메이트가 생기면 예시가 사라진다", async ({ browser }) => {
  // 다른 시험이 쓰지 않는 직군으로 확인한다
  await dbQuery("delete from public.provider_business where user_id in (select user_id from public.provider_profiles where category_slug = 'jewelry')");
  const page = await (await newContext(browser)).newPage();
  const list = "/providers?event=wedding&category=jewelry";
  await page.goto(list);
  const examples = page.getByTestId("example-mates");
  await expect(examples).toContainText("실제 메이트가 아닙니다");
  await expect(page.getByTestId("example-mate")).toHaveCount(2);
  await expect(page.getByTestId("provider-card")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await page.getByTestId("example-mate").first().click();
  await expect(page.getByTestId("example-note").first()).toContainText("예약할 수 없습니다");
  await page.goto("/plan?event=wedding&day=2099-01-01&region=%EC%84%9C%EC%9A%B8"); // 예산 구성에는 섞이지 않는다
  await expect(page.locator("main")).not.toContainText("예시 귀금속");

  const m = await createMember("example");
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name, regions) values ($1, 'jewelry', '실제 메이트', '{서울}')", [m.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [m.id, String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999)), `${m.id}/biz.pdf`],
  );
  await page.goto(list); // 승인되면 상품이 없어도 목록에 나온다 (D-083)
  await expect(page.locator('[data-name="실제 메이트"]')).toContainText("상품 준비 중");
  await expect(examples).toHaveCount(0);
  await giveProduct(m.id, "jewelry");
  await page.goto(list);
  await expect(page.locator('[data-name="실제 메이트"]')).toBeVisible();
  await expect(page.locator('[data-name="실제 메이트"]')).not.toContainText("상품 준비 중");
  await expect(examples).toHaveCount(0);
  await page.goto(`${list}&region=${encodeURIComponent("제주")}`); // 조건 때문에 빈 것이면 예시를 보여 주지 않는다
  await expect(page.getByTestId("providers-empty")).toBeVisible();
  await expect(examples).toHaveCount(0);
  await dbQuery("delete from public.provider_business where user_id = $1", [m.id]);
});
