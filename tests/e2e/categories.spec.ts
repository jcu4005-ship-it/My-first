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
  // 첫 화면은 행사 고르기: 6개가 스크롤 없이 모두 보이고, 열린 웨딩만 사진과 이름 전체가 눌린다 (D-055)
  const tiles = page.getByTestId("home-event");
  await page.setViewportSize({ width: 390, height: 664 }); // 아이폰 사파리에서 주소창이 보일 때의 크기
  await expect(page.getByTestId("home-title")).toHaveText("어떤 행사를 준비하세요?");
  await expect(tiles).toHaveCount(6);
  const bar = (await page.locator("[data-tabbar]").boundingBox())!;
  const lastTile = (await tiles.nth(5).boundingBox())!;
  const banner = (await page.getByTestId("environment-banner").boundingBox())?.height ?? 0; // 시험 환경에만 있는 띠
  expect(lastTile.y + lastTile.height - banner).toBeLessThanOrEqual(bar.y);
  await expect(page.locator('[data-testid=home-event][data-slug="corporate"]')).toContainText("준비 중");
  await expect(page.locator('[data-testid=home-event][data-status="coming_soon"]').locator("a, button")).toHaveCount(0);
  await page.locator('[data-testid=home-event][data-slug="wedding"]').getByRole("link").click();
  await expect(page).toHaveURL(/\/events\/wedding$/);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.reload();
  // 행사 홈에서는 "웨딩"을 누르면 행사 6개가 아래에서 올라온다
  await expect(page.getByTestId("home-title")).toHaveText("누구를 찾으세요?");
  await expect(page.getByTestId("event-switch")).toHaveText("웨딩");
  const events = page.getByTestId("home-event");
  await expect(events.first()).toBeHidden();
  await page.getByTestId("event-switch").click();
  await expect(events).toHaveCount(6);
  await expect(page.locator('[data-testid=home-event][data-status="open"]')).toHaveCount(1);
  const corporate = page.locator('[data-testid=home-event][data-slug="corporate"]');
  await expect(corporate).toBeVisible();
  await expect(corporate).toContainText("준비 중");
  await expect(corporate.locator("a, button")).toHaveCount(0); // 준비 중인 행사는 누를 수 있는 것이 없다
  await expect(events.nth(5)).toBeInViewport({ ratio: 1 }); // 다 올라오면 6개가 스크롤 없이 모두 보인다
  await page.locator('[data-testid=home-event][data-slug="wedding"]').getByRole("link").click();
  await expect(page).toHaveURL(/\/events\/wedding$/);
  await expect(events.first()).toBeHidden();
  // 홈에는 정한 순서로 보이고, 나머지까지 모두 "전체 보기"에 묶음별로 있다 (D-056)
  await page.setViewportSize({ width: 390, height: 664 });
  await page.reload();
  const names = await page.getByTestId("event-service").allInnerTexts();
  expect(names).toEqual(["웨딩홀", "웨딩 플래너", "드레스·의상", "헤어·메이크업", "사진작가", "영상작가", "사회자", "축가·연주", "부케·꽃", "하객 버스·웨딩카", "청첩장·답례품"]);
  const more = page.getByTestId("services-all");
  const box = (await more.boundingBox())!;
  const trip = (await page.getByTestId("home-trip").boundingBox())!; // 승인된 날짜·지역 한 줄(아래 여백 18)만큼만 내려간다 (D-074)
  expect(box.y + box.height - trip.height - 18).toBeLessThanOrEqual((await page.locator("[data-tabbar]").boundingBox())!.y); // 그 줄을 빼면 주소창이 있어도 한 화면
  await more.click();
  const rows = page.getByTestId("services-all-sheet");
  await expect(rows).toContainText("장소와 식사");
  await expect(rows.getByTestId("service-row")).toHaveCount(14);
  const every = await rows.getByTestId("service-row").allInnerTexts();
  for (const n of names) expect(every).toContain(n);
  for (const n of ["피로연·출장 뷔페", "예물·주얼리", "케이크·디저트"]) expect(every).toContain(n);
  for (const n of ["DJ", "공연·마술", "바텐더", "모델", "여행 가이드", "무대·시공"]) expect(every).not.toContain(n);
  await rows.getByRole("button", { name: "닫기" }).click();
  // 직군을 한 번 누르면 그 직군의 메이트 목록으로 간다
  await page.getByTestId("event-service").filter({ hasText: "사회자" }).click();
  await expect(page).toHaveURL(/\/providers\?event=wedding&category=emcee$/);
  await expect(page.getByTestId("providers-title")).toHaveText("사회자");
  await page.goto("/events/party"); // 준비 중인 행사는 주소로도 들어갈 수 없다
  await expect(page.getByTestId("home-title").filter({ visible: true })).toHaveText("어떤 행사를 준비하세요?");
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/providers?category=dj"); // 웨딩에 없는 직군은 주소로도 고를 수 없다
  await expect(page.getByTestId("providers-title")).toHaveText("메이트 찾기");
  await page.goto("/providers?event=wedding");
  await page.getByTestId("providers-category-photographer").click();
  await expect(page).toHaveURL(/category=photographer/);
  await expect(page.getByTestId("providers-title")).toHaveText("사진작가");
  await page.getByTestId("back-link").click();
  await expect(page).toHaveURL(/\/events\/wedding$/);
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
  await page.waitForLoadState("networkidle");
  await box.getByTestId("event-types-open").click();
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
    await expect(page.getByTestId("form-success")).toContainText("저장했습니다");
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
      await expect(form.getByTestId("form-success")).toContainText("보여 줍니다");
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
  await expect(form.getByTestId("form-success")).toContainText("저장했습니다");
  await page.goto("/admin/categories?kind=service");
  await expect(page.locator(`[data-testid=admin-category][data-slug="${slug}"]`)).toHaveAttribute("data-status", "hidden");
  await expect(page.getByTestId("category-list").getByRole("button", { name: /삭제/ })).toHaveCount(0);
});
