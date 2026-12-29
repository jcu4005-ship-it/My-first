import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery } from "../support/fixtures";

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

async function seedProvider(prefix: string, category: "emcee" | "singer", title: string, day: string) {
  const provider = await createMember(prefix);
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, $2, $3)", [provider.id, category, `${title} 사업자`]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [provider.id, number, `${provider.id}/biz.pdf`],
  );
  const [{ id: productId }] = await dbQuery<{ id: string }>("insert into public.products (provider_id, category_slug) values ($1, $2) returning id", [provider.id, category]);
  const [{ id: versionId }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     values ($1, 1, $2, '하객 눈높이에 맞춘 진행', '결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다.', 'wedding', '{서울}', 300000, '행사 7일 전까지 무료 취소') returning id`,
    [productId, title],
  );
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [versionId]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [versionId]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [productId, versionId]);
  await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open')", [productId, day]);
  return provider;
}

test("패키지 요청: 두 사업자에게 한 번에 요청 → 사업자별 응답 → 일부 확정이면 고객에게 안내", async ({ browser }) => {
  // 다른 시험과 날짜가 겹치지 않도록 날짜를 흩뿌린다 (상품은 이 시험에서 새로 만든 것만 해당 날짜가 열려 있다)
  const day = addDays(kstToday(), 30 + (Date.now() % 40));
  const tag = String(Date.now() % 100000);
  const tSa = `패키지사회 ${tag}`;
  const tSi = `패키지축가 ${tag}`;
  const pa = await seedProvider("pkga", "emcee", tSa, day);
  const pb = await seedProvider("pkgb", "singer", tSi, day);
  const cust = await createMember("pkgcust");

  // 비로그인: 상품은 보이지만 요청 폼 대신 로그인 안내
  const anon = await (await newContext(browser)).newPage();
  await anon.goto(`/packages?day=${day}`);
  await expect(anon.getByTestId("package-login")).toBeVisible();
  await expect(anon.getByTestId("package-form")).toHaveCount(0);
  // 아무도 열지 않은 날짜
  await anon.goto(`/packages?day=${addDays(kstToday(), 364)}`);
  await expect(anon.getByTestId("package-empty")).toBeVisible();

  // 고객: 두 상품을 골라 한 번에 요청
  const c = await loginPage(browser, cust.email);
  await c.goto(`/packages?day=${day}`);
  await c.waitForLoadState("networkidle");
  await c.locator(`[data-testid=package-item][data-title="${tSa}"]`).click();
  await c.locator(`[data-testid=package-item][data-title="${tSi}"]`).click();
  await c.locator("#package-note").fill("봄 야외 결혼식이에요");
  await c.getByTestId("package-submit").click();
  await c.waitForURL(/\/me\/reservations\?ordered=1/);
  await expect(c.getByTestId("order-requested")).toBeVisible();
  const order = c.getByTestId("my-order");
  await expect(order).toHaveAttribute("data-status", "pending");
  await expect(order.getByTestId("my-order-item")).toHaveCount(2);

  // 상품을 하나도 고르지 않으면 막힌다
  await c.goto(`/packages?day=${day}`);
  await c.waitForLoadState("networkidle");
  await c.getByTestId("package-submit").click();
  await expect(c.getByTestId("package-form")).toContainText("하나 이상 골라 주세요");

  // 사업자 A는 수락, B는 거절 (각자 자기 요청만 보인다)
  const a = await loginPage(browser, pa.email);
  await a.goto("/provider/reservations");
  await expect(a.getByTestId("provider-reservation")).toHaveCount(1);
  await expect(a.getByTestId("package-badge")).toContainText("2개");
  await a.getByTestId("reservation-accept-form").getByRole("button", { name: "수락" }).click();
  await expect(a.locator("[data-testid=provider-reservation][data-status=accepted]")).toHaveCount(1);

  await c.goto("/me/reservations");
  await expect(c.getByTestId("my-order")).toHaveAttribute("data-status", "pending"); // 한 곳이 아직 응답 전

  const b = await loginPage(browser, pb.email);
  await b.goto("/provider/reservations");
  await expect(b.getByTestId("provider-reservation")).toHaveCount(1);
  await b.getByTestId("reservation-decline-form").locator("input[name=note]").fill("그날은 어려워요");
  await b.getByTestId("reservation-decline-form").getByRole("button", { name: "거절" }).click();
  await expect(b.locator("[data-testid=provider-reservation][data-status=declined]")).toHaveCount(1);

  // 고객: 일부 확정 안내, 확정된 예약은 자동 취소되지 않는다
  await c.goto("/me/reservations");
  await expect(c.getByTestId("my-order")).toHaveAttribute("data-status", "partial");
  await expect(c.getByTestId("order-partial-notice")).toBeVisible();
  await expect(c.locator("[data-testid=my-order-item][data-status=accepted]")).toHaveCount(1);
  await expect(c.locator("[data-testid=my-order-item][data-status=declined]")).toHaveCount(1);
});
