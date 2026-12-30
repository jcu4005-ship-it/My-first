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

test("고객: 행사 6개 중 웨딩만 열려 있고, 직군은 12개로 묶여 세부 직군까지 좁혀진다", async ({ browser }) => {
  const page = await (await newContext(browser)).newPage();
  await page.goto("/");
  const events = page.getByTestId("home-event");
  await expect(events).toHaveCount(6);
  await expect(page.locator('[data-testid=home-event][data-status="open"]')).toHaveCount(1);
  await expect(page.locator('[data-testid=home-event][data-slug="wedding"]').getByRole("link")).toHaveAttribute("href", "/products?event=wedding");
  const corporate = page.locator('[data-testid=home-event][data-slug="corporate"]');
  await expect(corporate).toContainText("준비 중");
  await expect(corporate.getByRole("link")).toHaveCount(0);
  await expect(page.getByTestId("home-categories").getByRole("link")).toHaveCount(12);

  await page.goto("/providers?category=media");
  await expect(page.getByTestId("providers-title")).toHaveText("사진·영상");
  await page.getByTestId("providers-category-photographer").click();
  await expect(page).toHaveURL(/category=photographer/);
  await expect(page.getByTestId("providers-title")).toHaveText("사진작가");
  await expect(page.getByTestId("providers-category-media")).toHaveAttribute("aria-current", "page");
  // 준비 중인 행사는 주소로도 고를 수 없다
  await page.goto("/products?event=corporate");
  await expect(page.getByTestId("product-events").getByRole("link", { name: "전체 행사" })).toHaveAttribute("aria-current", "page");
  await page.goto("/plan");
  await expect(page.getByTestId("plan-event-soon")).toHaveCount(5);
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
  await page.goto("/provider");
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
