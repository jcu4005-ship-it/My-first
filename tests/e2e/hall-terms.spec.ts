import { expect, newContext, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery } from "../support/fixtures";

test.beforeAll(requireTestEnv);

test("웨딩홀 상품: 정보와 항목별 조건을 적고, 고객에게 그대로 보이고, 하트로 저장한다", async ({ browser }) => {
  const member = await createMember("hall");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'wedding_hall', '시험 웨딩홀')", [member.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [member.id, number, `${member.id}/biz.pdf`],
  );
  const page = await (await newContext(browser)).newPage();
  await page.goto("/login");
  await page.getByLabel("이메일").fill(member.email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto("/provider/products");
  await page.getByRole("button", { name: "상품 만들기" }).click();
  await page.waitForURL(/\/provider\/products\/[0-9a-f-]{36}$/);
  const productId = page.url().split("/").pop()!;
  const terms = page.getByTestId("product-hall-terms");
  await expect(terms.locator("select")).toHaveCount(8);
  await expect(page.getByTestId("hall-missing")).toContainText("대관료, 식대, 최소 보증 인원");
  await page.locator("#title").fill("시험 웨딩홀 대관");
  await page.locator("#hallRegion").selectOption("서울");
  await page.locator("#hallDistrict").fill("구로구");
  await page.locator("#hallSeats").fill("600");
  await page.locator("#hallMaxGuests").fill("500");
  await page.locator("#hallMealType").selectOption({ label: "뷔페" });
  await page.locator("#hallMealPrice").fill("70,000");
  await page.locator("#hallInterval").fill("120");
  await page.locator("#hallPolicy_meal").selectOption({ label: "포함" });
  await expect(page.locator("#hallPrice_meal")).toHaveCount(0); // 포함이면 금액을 적지 않는다
  await page.locator("#hallPolicy_photo").selectOption({ label: "지정 업체만" });
  await page.locator("#hallPolicy_emcee").selectOption({ label: "외부 업체 가능" });
  await page.locator("#hallPrice_emcee").fill("200000");
  await page.locator("#hallPolicy_flower").selectOption({ label: "추가 비용" });
  await page.getByTestId("product-save").click();
  await expect(page.locator("#hallPrice_flower-error")).toContainText("금액을 입력"); // 추가 비용은 금액이 있어야 한다
  await expect(page.locator("#hallMaxGuests-error")).toContainText("좌석 수보다 적을 수 없습니다");
  await page.locator("#hallSeats").fill("220");
  await page.locator("#hallPrice_flower").fill("500,000");
  await page.getByTestId("product-save").click();
  await expect(page.getByTestId("form-success")).toContainText("임시 저장했습니다");
  await page.reload();
  await expect(page.locator("#hallPolicy_photo")).toHaveValue("partner_only");
  await expect(page.locator("#hallPrice_emcee")).toHaveValue("200000");
  await expect(page.locator("#hallDistrict")).toHaveValue("구로구");
  await expect(page.locator("#hallMealPrice")).toHaveValue("70000");

  await dbQuery("update public.product_versions set summary = '한 줄 소개', description = '상세 설명', regions = '{서울}', starting_price = 3000000, event_type_slug = 'wedding' where product_id = $1", [productId]);
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where product_id = $1", [productId]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where product_id = $1", [productId]);
  const [{ slug }] = await dbQuery<{ slug: string }>("update public.products p set published_version_id = (select id from public.product_versions where product_id = p.id) where id = $1 returning slug", [productId]);
  const guest = await (await newContext(browser)).newPage();
  await guest.goto(`/products/${slug}`);
  await expect(guest.getByTestId("hall-line")).toHaveText("서울 구로구, 좌석\u00a0220명, 예식 간격\u00a0120분");
  // 대관료와 최소 보증을 적지 않았으면 총액을 지어내지 않는다
  await expect(guest.getByTestId("hall-no-total")).toBeVisible();
  await expect(guest.getByTestId("hall-guests")).toHaveCount(0);
  await expect(guest.getByTestId("hall-quote")).toContainText("70,000원");
  await expect(guest.getByTestId("hall-quote").locator("[data-item=rental]")).toHaveCount(0);
  const group = (policy: string) => guest.getByTestId("hall-terms").locator(`[data-policy=${policy}]`);
  await expect(group("included")).toContainText("식사뷔페");
  await expect(group("partner_only")).toContainText("본식 사진");
  await expect(group("extra")).toContainText("꽃장식500,000원");
  await expect(group("outside_ok")).toContainText("사회자 찾기추가 비용 200,000원");
  await expect(group("outside_ok").getByRole("link")).toHaveAttribute("href", "/providers?event=wedding&category=emcee");
  await expect(guest.getByTestId("hall-unknown")).toHaveText("예식장에 확인할 항목: 영상, 축가, 폐백, 음향·조명"); // 적지 않은 항목은 지어내지 않는다
  await guest.goto("/providers?event=wedding&category=wedding_hall");
  await expect(guest.locator(`[data-testid=provider-card][href="/products/${slug}"]`)).toContainText("가격 상담");

  // 세 값이 다 있으면 하객 수에 따라 바로 계산한다. 계약금(기본 가격)과는 섞이지 않는다
  await dbQuery(`set session_replication_role = replica; update public.product_version_hall_info set rental_price = 3000000, min_guarantee = 200, max_guests = 220 where version_id = (select id from public.product_versions where product_id = '${productId}')`); // 확정된 버전은 바꿀 수 없어서, 이 연결에서만 막는 장치를 끄고 값을 넣는다
  await guest.goto(`/products/${slug}`);
  await guest.waitForLoadState("networkidle");
  const total = guest.getByTestId("product-sticky-cta").getByTestId("hall-total");
  await expect(guest.getByTestId("hall-guests")).toHaveText("200명");
  await expect(total).toContainText("17,000,000원");
  await guest.getByLabel("10명 줄이기").click();
  await expect(guest.getByTestId("hall-guests")).toHaveText("190명");
  await expect(total).toContainText("17,000,000원");
  for (let i = 0; i < 3; i++) await guest.getByLabel("10명 늘리기").click();
  await expect(total).toContainText("18,400,000원");
  await expect(guest.getByLabel("10명 늘리기")).toBeDisabled(); // 최대 인원
  await expect(guest.getByTestId("product-price")).toContainText("예약할 때 결제하는 계약금3,000,000원");

  // 목록: 구까지 보이고, 하트는 로그인 전이면 로그인으로, 로그인하면 저장된다
  const list = "/providers?event=wedding&category=wedding_hall";
  await dbQuery("update public.provider_profiles set display_name = $2 where user_id = $1", [member.id, `하트홀 ${number}`]);
  await guest.goto(list);
  const card = (p: typeof guest) => p.locator("li").filter({ has: p.locator(`[data-name="하트홀 ${number}"]`) }).filter({ visible: true });
  await expect(card(guest)).toContainText("서울 구로구, 좌석\u00a0220명");
  await expect(card(guest)).toContainText("하객 200명 기준 1,700만원");
  await guest.goto(`${list}&guests=300`); // 최대 220명이라 빠진다
  await expect(card(guest)).toHaveCount(0);
  await guest.goto(`${list}&max=1600`); // 가격 조건은 계약금이 아니라 예상 총액으로 거른다
  await expect(card(guest)).toHaveCount(0);
  await guest.goto(`${list}&max=1700&guests=200`);
  await expect(card(guest)).toHaveCount(1);
  await guest.goto(list);
  await card(guest).getByTestId("heart-login").click();
  await expect(guest).toHaveURL(/\/login\?next=%2Fproviders/);
  await page.goto(list);
  await page.waitForLoadState("networkidle");
  const heart = card(page).getByTestId("heart");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await page.goto("/me/favorites");
  await expect(page.locator("main")).toContainText("시험 웨딩홀 대관");
  await page.goto(list);
  await page.waitForLoadState("networkidle");
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await dbQuery("update public.products set status = 'archived' where id = $1", [productId]);
});
