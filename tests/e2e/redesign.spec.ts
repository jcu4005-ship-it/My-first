import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery } from "../support/fixtures";

test.beforeAll(requireTestEnv);
test.setTimeout(120_000);

async function login(browser: Browser, email: string): Promise<Page> {
  const page = await (await newContext(browser)).newPage();
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
}

/** 공개 상품이 있는 메이트. 다른 시험과 겹치지 않게 세종에서만 활동한다 */
async function seed(tag: string, category: string, title: string, price: number, day: string) {
  const m = await createMember(tag);
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name, headline, regions) values ($1, $2, $3, '차분하게 이끄는 진행', '{세종}')", [m.id, category, `${title} 메이트`]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [m.id, String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999)), `${m.id}/biz.pdf`],
  );
  const [{ id, slug }] = await dbQuery<{ id: string; slug: string }>("insert into public.products (provider_id, category_slug) values ($1, $2) returning id, slug", [m.id, category]);
  const [{ id: v }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     values ($1, 1, $2, '한 줄 요약', '시험용 상품 설명입니다.', 'wedding', '{세종}', $3, '행사 7일 전까지 무료 취소') returning id`, [id, title, price]);
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [v]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [v]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [id, v]);
  await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open')", [id, day]);
  return { ...m, productId: id, slug };
}

test("예시 메이트도 고른 지역과 가격을 따르고, 맞는 예시가 없으면 없다고 알린다 (I1, I6)", async ({ page }) => {
  const list = "/providers?event=wedding&category=makeup"; // 다른 시험이 메이트를 만들지 않는 직군
  await page.goto(`${list}&region=${encodeURIComponent("제주")}`);
  await expect(page.getByTestId("example-none")).toContainText("제주에는 아직 메이트가 없습니다");
  await expect(page.getByTestId("example-mate")).toHaveCount(0);
  await expect(page.getByTestId("filter-region")).toHaveAttribute("data-on", /.*/);
  await expect(page.getByTestId("filter-price")).not.toHaveAttribute("data-on", /.*/);
  await page.getByRole("link", { name: "전국에서 보기" }).click();
  await expect(page.getByTestId("example-mate")).toHaveCount(2);
  await page.goto(`${list}&max=1`);
  await expect(page.getByTestId("example-none")).toContainText("이 가격에는 아직 메이트가 없습니다");
});

test("직군을 바꿔도 날짜와 지역이 따라가고, 지난 날짜는 버린다 (I2)", async ({ page }) => {
  const day = addDays(kstToday(), 90);
  await page.goto(`/providers?event=wedding&category=emcee&day=${day}&region=${encodeURIComponent("서울")}`);
  await page.waitForLoadState("networkidle");
  await page.getByTestId("service-switch").click();
  await page.getByRole("dialog").getByRole("link", { name: /사진작가/ }).click();
  await expect(page.getByTestId("providers-title")).toHaveText("사진작가");
  expect(new URL(page.url()).searchParams.get("day")).toBe(day);
  expect(new URL(page.url()).searchParams.get("region")).toBe("서울");
  const plan = new URL((await page.getByTestId("list-to-plan").getAttribute("href"))!, page.url()).searchParams;
  expect([plan.get("day"), plan.get("region"), plan.get("add")]).toEqual([day, "서울", "photographer"]);
  await page.goto("/providers?event=wedding&category=emcee&day=2020-01-01");
  await expect(page.getByTestId("filter-day")).not.toHaveAttribute("data-on", /.*/);
});

test("로그인 화면은 온 곳에 맞는 한 줄을 보여 주고, 받은 주소는 그대로 적지 않는다 (I3)", async ({ page }) => {
  await page.goto("/login?next=/me/favorites");
  await expect(page.getByTestId("login-why")).toHaveText("로그인하면 마음에 든 메이트를 모아 볼 수 있습니다.");
  await page.goto("/login?next=/me");
  await expect(page.getByTestId("login-why")).toHaveText("로그인하면 내 예약을 볼 수 있습니다.");
  await page.goto("/login?next=/anything-else-zzz");
  await expect(page.getByTestId("login-why")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("anything-else-zzz");
});

test("상품 검색의 뒤로는 바로 전 화면으로 (I4)", async ({ page }) => {
  await page.goto("/events/wedding");
  await page.waitForLoadState("networkidle");
  await page.locator('a[href^="/products"]').first().click();
  await expect(page).toHaveURL(/\/products/);
  await page.getByTestId("back-link").click();
  await expect(page).toHaveURL(/\/events\/wedding$/);
});

test("저장 → 나란히 비교 → 정해 둔 상품으로 행사 구성, 메이트 성과는 실제 기록만", async ({ browser }) => {
  const day = addDays(kstToday(), 300 + (Date.now() % 50));
  const tag = String(Date.now() % 100000).padStart(5, "0");
  const a = await seed("cmpa", "emcee", `비교사회A ${tag}`, 400_000, day);
  const b = await seed("cmpb", "emcee", `비교사회B ${tag}`, 655_000, day);
  const cust = await createMember("cmpcust");
  for (const p of [a, b]) await dbQuery("insert into public.product_favorites (user_id, product_id) values ($1, $2)", [cust.id, p.productId]);

  const anon = await (await newContext(browser)).newPage();
  await anon.goto(`/me/compare?service=emcee`); // 남의 저장 목록은 볼 수 없다
  await expect(anon).toHaveURL(/\/login/);

  const page = await login(browser, cust.email);
  await page.goto("/me/favorites");
  await expect(page.getByTestId("favorite-group")).toContainText("사회자 후보 2");
  await expect(page.getByTestId("favorites-page")).toContainText("655,000원부터"); // 만원으로 나누어떨어지지 않으면 원
  await page.getByTestId("compare-link").click();
  await expect(page.getByTestId("compare-item")).toHaveCount(2);
  await expect(page.getByTestId("compare-page")).toContainText("400,000원");
  await page.getByLabel(/행사 날짜에 예약/).fill(day);
  await page.getByRole("button", { name: "확인하기" }).click();
  await expect(page.getByRole("cell", { name: "예약 가능" })).toHaveCount(2);
  await page.getByRole("link", { name: new RegExp(`구성에 넣기.*비교사회B ${tag}`) }).click();
  await expect(page.getByTestId("plan-pinned")).toBeVisible();

  // 더 비싸도 고객이 정해 둔 상품이 구성에 남는다
  await page.goto(`/plan?event=wedding&day=${day}&region=${encodeURIComponent("세종")}&c=emcee&budget=300&pin=${b.slug}`);
  await expect(page.getByTestId("plan-item")).toHaveAttribute("data-title", `비교사회B ${tag}`);
  await expect(page.getByTestId("plan-total")).toHaveText("655,000원");
  // 그날 예약할 수 없는 상품을 정해 두었으면 뺐다고 알린다
  await page.goto(`/plan?event=wedding&day=${day}&region=${encodeURIComponent("세종")}&c=emcee&budget=300&pin=no-such-one`);
  await expect(page.getByTestId("plan-pin-lost")).toBeVisible();

  const mate = await login(browser, a.email);
  await mate.goto("/provider/performance");
  await expect(mate.getByTestId("provider-performance")).toContainText("아직 받은 예약 요청이 없습니다");
  await dbQuery("insert into public.product_reservations (product_id, version_id, customer_id, provider_id, event_day, status, product_title) select p.id, p.published_version_id, $2, p.provider_id, $3, 'requested', 'x' from public.products p where p.id = $1", [a.productId, cust.id, day]);
  await mate.reload();
  await expect(mate.getByTestId("performance-product")).toContainText("요청 1건, 확정 0건");
  await expect(mate.getByTestId("performance-note")).toContainText("아직 모으지 않습니다");
  await expect(mate.getByTestId("performance-product")).not.toContainText(b.slug);
});
