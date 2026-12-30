import { expect, newContext, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery, grantRoleDirect } from "../support/fixtures";
import { totp } from "../support/totp";

import type { Browser, Page } from "@playwright/test";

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

test("고객: 첫 화면에서 행사를 고르고, 웨딩에는 웨딩에 필요한 직군만 보인다 (DJ 없음)", async ({ browser }) => {
  const page = await (await newContext(browser)).newPage();
  await page.goto("/");
  const events = page.getByTestId("home-event");
  await expect(events).toHaveCount(6);
  await expect(page.locator('[data-testid=home-event][data-status="open"]')).toHaveCount(1);
  await expect(page.locator('[data-testid=home-event][data-slug="wedding"]').getByRole("link")).toHaveAttribute("href", "/events/wedding");
  const corporate = page.locator('[data-testid=home-event][data-slug="corporate"]');
  await expect(corporate).toContainText("준비 중");
  await expect(corporate.getByRole("link")).toHaveCount(0);
  // 첫 화면은 행사 고르기뿐이고, 스크롤 없이 6개가 모두 보인다
  await expect(page.getByTestId("home-search")).toHaveCount(0);
  const last = await events.nth(5).boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(page.viewportSize()!.height);

  // 이름을 누르면 그 행사 사진으로 바뀌기만 하고, 화살표를 눌러야 들어간다
  await page.waitForLoadState("networkidle");
  for (const slug of ["corporate", "wedding"]) {
    await page.locator(`[data-testid=home-event][data-slug="${slug}"]`).getByRole("button").click();
    await expect(page.locator(`[data-testid=home-events] [data-scene="${slug}"]`)).toHaveClass(/soft-in/);
  }
  await expect(page).toHaveURL(/\/$/);
  await page.locator('[data-testid=home-event][data-slug="wedding"]').getByRole("link").click();
  await expect(page).toHaveURL(/\/events\/wedding$/);
  const names = await page.getByTestId("event-service").allInnerTexts();
  expect(names).toHaveLength(12);
  for (const n of ["웨딩홀", "사회자", "축가·연주", "사진작가", "헤어·메이크업", "꽃·장식"]) expect(names).toContain(n);
  for (const n of ["DJ", "공연·마술", "바텐더", "모델", "여행 가이드", "무대·시공"]) expect(names).not.toContain(n);
  // 직군을 누르면 큰 사진과 이름이 바뀌고, 그 직군의 메이트로 갈 수 있다
  await page.getByTestId("event-service").filter({ hasText: "사회자" }).click();
  await expect(page.getByTestId("scene-name")).toHaveText("사회자");
  await expect(page.getByTestId("scene-link")).toHaveAttribute("href", "/providers?event=wedding&category=emcee");
  await page.goto("/events/wedding");
  await page.getByTestId("event-switch").getByRole("link", { name: "행사 바꾸기" }).click();
  await expect(page.getByTestId("home-title")).toBeVisible();
  await page.goto("/events/party"); // 준비 중인 행사는 주소로도 들어갈 수 없다
  await expect(page.getByTestId("home-title")).toBeVisible();

  await page.goto("/providers?category=dj"); // 웨딩에 없는 직군은 주소로도 고를 수 없다
  await expect(page.getByTestId("providers-title")).toHaveText("메이트 찾기");
  await page.goto("/providers?event=wedding");
  await page.getByTestId("providers-category-photographer").click();
  await expect(page).toHaveURL(/category=photographer/);
  await expect(page.getByTestId("providers-title")).toHaveText("사진작가");
  await expect(page.getByTestId("providers-category-photographer")).toHaveAttribute("aria-current", "page");
  // 준비 중인 행사는 주소로도 고를 수 없다
  await page.goto("/products?event=corporate");
  await expect(page.getByTestId("event-switch")).toContainText("웨딩");
  await page.goto(`/plan?day=${new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10)}&region=${encodeURIComponent("제주")}`);
  await expect(page.getByTestId("plan-categories")).toContainText("사회자");
  await expect(page.getByTestId("plan-categories")).not.toContainText("DJ");
});

test("메이트: 활동 행사를 고치고, 승인받은 직군 안에서 상품을 만들어 여러 직군·행사를 고른다", async ({ browser }) => {
  const m = await createMember("catmate");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '분류 시험 사회자')", [m.id]);
  await dbQuery("insert into public.provider_services (user_id, category_slug) values ($1, 'dj')", [m.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [m.id, number, `${m.id}/biz.pdf`],
  );
  const page = await loginPage(browser, m.email);
  await page.goto("/provider/profile");
  const box = page.getByTestId("provider-categories");
  await expect(box).toContainText("사회자, DJ");
  await box.getByText("웨딩", { exact: true }).click();
  await box.getByText("파티·모임").click();
  await box.getByRole("button", { name: "활동 행사 저장" }).click();
  await expect(box.getByTestId("form-success")).toContainText("활동할 행사 2개");

  await page.goto("/provider/products");
  await page.getByLabel("대표 직군").selectOption("dj");
  await page.getByTestId("product-create-form").getByRole("button").click();
  await expect(page).toHaveURL(/\/provider\/products\/[0-9a-f-]{36}$/);
  const services = page.getByTestId("product-service-checks");
  await expect(services.getByRole("checkbox", { name: /DJ/ })).toBeDisabled();
  await services.getByRole("checkbox", { name: /사회자/ }).check();
  await page.getByTestId("product-event-checks").getByText("웨딩", { exact: true }).click();
  await page.getByTestId("product-event-checks").getByText("파티·모임").click();
  await page.getByTestId("product-save").click();
  await expect(page.getByTestId("form-success")).toContainText("임시 저장");
  await page.reload();
  await expect(services.getByRole("checkbox", { name: /사회자/ })).toBeChecked();
  await expect(page.getByTestId("product-event-checks").getByRole("checkbox", { checked: true })).toHaveCount(2);
  await expect(page.getByTestId("product-event-mismatch")).toHaveCount(0); // 사회자를 함께 골라 웨딩에도 보인다
  await services.getByRole("checkbox", { name: /사회자/ }).uncheck();
  await page.getByTestId("product-save").click();
  await expect(page.getByTestId("product-event-mismatch")).toContainText("웨딩에서 보여 주지 않는 직군"); // DJ만 있으면 웨딩에서는 안 보인다고 알려 준다
});

test("관리자: 행사를 열고 닫고, 세부 직군을 추가하고, 메이트의 직군을 고친다", async ({ browser }) => {
  const a = await createMember("catadmin");
  await grantRoleDirect(a.id, "admin");
  const page = await loginPage(browser, a.email);
  await page.goto("/admin/categories");
  await page.waitForLoadState("networkidle");
  const secret = (await page.getByTestId("mfa-secret").textContent())!.trim();
  await page.getByLabel(/6자리 코드/).fill(totp(secret));
  await page.getByRole("button", { name: "확인" }).click();
  await expect(page).toHaveURL(/\/admin\/categories$/, { timeout: 15_000 });
  const guest = await (await newContext(browser)).newPage();
  const status = async (label: string) => {
    await page.goto("/admin/categories?kind=event&edit=brand");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("공개 상태").selectOption({ label });
    await page.getByTestId("category-form").getByRole("button", { name: "저장" }).click();
    await expect(page.getByTestId("form-success")).toContainText("저장했어요");
    await guest.goto("/");
    await expect(guest.locator('[data-testid=home-event][data-slug="brand"]')).toHaveAttribute("data-status", label === "열림" ? "open" : "coming_soon");
  };
  try {
    await status("열림");
    // 행사에 보여 줄 직군을 끄고 켜면 고객 화면이 바로 바뀐다
    const toggle = async (on: boolean) => {
      await page.goto("/admin/categories?kind=event&edit=brand");
      await page.waitForLoadState("networkidle");
      const form = page.getByTestId("event-services-form");
      await form.getByRole("checkbox", { name: "인플루언서" }).setChecked(on, { force: true });
      await form.getByRole("button", { name: "직군 저장" }).click();
      await expect(form.getByTestId("form-success")).toContainText("보여 줘요");
      await guest.goto("/events/brand");
      await expect(guest.getByTestId("event-service").filter({ hasText: "인플루언서" })).toHaveCount(on ? 1 : 0);
      await expect(guest.getByTestId("event-service").filter({ hasText: "모델" })).toHaveCount(1);
    };
    await toggle(false);
    await toggle(true);
  } finally {
    await status("준비 중");
  }

  const slug = `t_${Array.from({ length: 8 }, () => "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)]).join("")}`;
  await page.goto("/admin/categories?kind=service&add=1&parent=styling");
  await page.waitForLoadState("networkidle");
  const form = page.getByTestId("category-form");
  await form.getByLabel("주소용 영문 이름").fill(slug);
  await form.getByLabel("이름", { exact: true }).fill("시험 장식");
  await form.getByLabel("공개 상태").selectOption({ label: "숨김" }); // 다른 시험 화면에 보이지 않게
  await form.getByRole("button", { name: "저장" }).click();
  await expect(form.getByTestId("form-success")).toContainText("저장했어요");
  await page.goto("/admin/categories?kind=service");
  await expect(page.locator(`[data-testid=admin-category][data-slug="${slug}"]`)).toHaveAttribute("data-status", "hidden");
  await expect(page.getByTestId("category-list").getByRole("button", { name: /삭제/ })).toHaveCount(0);
});
