import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery, grantRoleDirect, revokeRoleDirect } from "../support/fixtures";
import { totp } from "../support/totp";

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
  await page.goto("/login?next=%2Fprovider%2Fapply"); // 입점 신청에서 왔으면 가입한 뒤에도 입점 신청으로 돌아온다 (받은함 8차 M3)
  await expect(page.getByTestId("login-why")).toHaveText("로그인하면 입점 신청을 이어서 할 수 있습니다.");
  await page.getByRole("main").getByRole("link", { name: "회원가입" }).click();
  await expect(page).toHaveURL(/\/signup\?next=%2Fprovider%2Fapply/);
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

test("PC 목록은 조건을 늘 펼쳐 두고, 휴대폰은 눌러서 연다 (D-072)", async ({ page }) => {
  for (const path of ["/providers?event=wedding&category=makeup", "/products?event=wedding"]) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(path);
    await expect(page.getByTestId("filter-price")).toBeHidden();
    await page.getByLabel("최대 (만원)").fill("70");
    await page.getByRole("button", { name: "가격 적용하기" }).click();
    await expect(page).toHaveURL(/max=70/);
    await page.getByTestId("filter-region-sheet").getByRole("link", { name: "제주" }).click();
    await expect(page).toHaveURL(/region=/);
    expect(new URL(page.url()).searchParams.get("max")).toBe("70");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId("filter-region-sheet")).toBeHidden();
    await expect(page.getByTestId("filter-region")).toHaveText("제주");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
});

test("예산 구성: 남으면 더할 직군을, 넘으면 줄일 방법을 알려 주고, 저장한 구성은 예약과 이어진다 (D-072)", async ({ browser }) => {
  const day = addDays(kstToday(), 200 + (Date.now() % 50)), tag = String(Date.now() % 100000).padStart(5, "0");
  const low = await seed("plana", "emcee", `낮은사회 ${tag}`, 300_000, day), high = await seed("planb", "emcee", `높은사회 ${tag}`, 900_000, day), photo = await seed("planc", "photographer", `사진 ${tag}`, 1_000_000, day);
  const cust = await createMember("plancust"), page = await login(browser, cust.email);
  const url = (budget: number, rest = "") => `/plan?event=wedding&day=${day}&region=${encodeURIComponent("세종")}&c=emcee&budget=${budget}${rest}`;
  await page.goto(url(200, `&pin=${low.slug}`));
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("plan-can-add")).toContainText("170만원 안에서 더할 수 있는 직군");
  await page.getByTestId("plan-can-add").locator("[data-slug=photographer]").click();
  await expect(page.getByTestId("plan-item")).toHaveCount(2);
  await page.goto(url(100, `&pin=${high.slug}&c=photographer`));
  await page.waitForLoadState("networkidle");
  await page.getByTestId("plan-cheaper").getByRole("button").first().click();
  await expect(page.locator(`[data-testid=plan-item][data-title="낮은사회 ${tag}"]`)).toBeVisible();
  await page.getByTestId("plan-lowest").getByRole("button").click(); // 더 줄일 수 없으면 예산을 올린다
  await expect(page.getByTestId("plan-lowest")).toHaveCount(0);
  await expect(page.getByTestId("plan-left")).toHaveText("잔여 없음");

  const [{ id: order }] = await dbQuery<{ id: string }>("insert into public.product_orders (customer_id, event_day) values ($1, $2) returning id", [cust.id, day]);
  const [{ id: plan }] = await dbQuery<{ id: string }>("insert into public.event_plans (customer_id, event_type_slug, event_day, region, categories, selection, status, order_id, created_at) values ($1, 'wedding', $2, '세종', '{emcee,photographer}', $3, 'booked', $4, now() - interval '1 hour') returning id", [cust.id, day, JSON.stringify([low, photo].map((x) => ({ slug: x.slug, options: [] }))), order]);
  for (const [p, st] of [[low, "declined"], [photo, "accepted"]] as const) await dbQuery("insert into public.product_reservations (product_id, version_id, customer_id, provider_id, event_day, status, product_title, responded_at) select p.id, p.published_version_id, $2, p.provider_id, $3, $4, 'x', now() from public.products p where p.id = $1", [p.productId, cust.id, day, st]);
  await page.goto(`/me/plans/${plan}`);
  await expect(page.getByTestId("plan-progress")).toContainText("2건 가운데 1건 확정, 거절·취소 1건");
  const again = new URL((await page.getByTestId("plan-replace").getAttribute("href"))!, page.url()).searchParams;
  expect([again.get("category"), again.get("day"), again.get("region")]).toEqual(["emcee", day, "세종"]);

  // 메이트: 날짜를 모두 닫으면 다음 할 일로 알린다
  await dbQuery("update public.product_availability set state = 'closed' where product_id = $1", [high.productId]);
  const mate = await login(browser, high.email);
  await mate.goto("/provider/performance");
  await expect(mate.locator("[data-testid=next-step][data-key=closed]")).toHaveAttribute("href", `/provider/products/${high.productId}/schedule`);
});

test("관리자: 심사를 마치지 않고 다음 심사로 넘어가고, 문의와 신고를 검색한다 (D-072)", async ({ browser }) => {
  const day = addDays(kstToday(), 120), tag = String(Date.now() % 100000).padStart(5, "0");
  const m = await seed("revq", "emcee", `심사줄 ${tag}`, 300_000, day), cust = await createMember("revcust"), admin = await createMember("revadm");
  for (const s of [`찾을 문의 ${tag}`, `다른 문의 ${tag}`]) await dbQuery("insert into public.support_tickets (user_id, category, subject) values ($1, 'other', $2)", [cust.id, s]);
  const ids: string[] = [];
  for (const n of [2, 3]) {
    const product = n === 2 ? m.productId : (await seed("revq2", "emcee", `심사줄둘 ${tag}`, 300_000, day)).productId;
    const [{ id }] = await dbQuery<{ id: string }>("insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy) values ($1, 2, $2, '한 줄 요약', '시험용 상품 설명입니다.', 'wedding', '{세종}', 1000, '행사 7일 전까지 무료 취소') returning id", [product, `대기 ${n} ${tag}`]);
    await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() - interval '300 days' where id = $1", [id]);
    ids.push(id);
  }
  await grantRoleDirect(admin.id, "admin");
  try {
    const page = await login(browser, admin.email);
    await page.goto("/admin/mfa");
    await page.getByLabel(/6자리 코드/).fill(totp((await page.getByTestId("mfa-secret").textContent())!.trim()));
    await page.getByRole("button", { name: "확인" }).click();
    await page.waitForURL(/\/admin$/);
    await page.goto(`/admin/products/${ids[0]}`);
    await page.getByTestId("next-review").click();
    await expect(page).toHaveURL(new RegExp(ids[1]));
    await page.goto(`/admin/support?status=all&q=${encodeURIComponent(`찾을 ${tag}`)}`);
    await expect(page.getByTestId("admin-ticket-row")).toHaveCount(1);
    await page.goto("/admin/disputes?q=zzzz-none");
    await expect(page.getByTestId("admin-disputes-empty")).toContainText("맞는 신고가 없습니다");
    await page.goto(`/admin/members?q=${cust.nickname}`);
    await expect(page.getByTestId("member-row")).toHaveCount(1);
    await page.goto("/admin/members?page=1000");
    await expect(page.getByTestId("empty-state")).toContainText("이 쪽에는 회원이 없습니다");
  } finally { await revokeRoleDirect(admin.id, "admin"); }
});

test("고른 날짜와 지역이 목록, 메이트, 상품, 예약까지 이어지고, 메이트와 상품 목록을 오간다 (D-073)", async ({ browser }) => {
  const day = addDays(kstToday(), 290 + (Date.now() % 40)), tag = String(Date.now() % 100000).padStart(5, "0");
  const m = await seed("tripm", "emcee", `이어짐 ${tag}`, 300_000, day), cust = await createMember("tripc"), page = await login(browser, cust.email);
  await page.goto(`/providers?event=wedding&category=emcee&day=${day}&region=${encodeURIComponent("세종")}&max=40`);
  await page.getByTestId("find-products").click();
  await page.waitForURL(/\/products\?/);
  const q = new URL(page.url()).searchParams;
  expect([q.get("category"), q.get("day"), q.get("region"), q.get("max")]).toEqual(["emcee", day, "세종", "40"]);
  await expect(page.locator(`[data-testid=product-card][data-title="이어짐 ${tag}"]`)).toBeVisible();
  await page.getByTestId("products-page").getByTestId("find-mates").click();
  await page.waitForURL(/\/providers\?/);
  await page.locator(`[data-testid=provider-card][data-name="이어짐 ${tag} 메이트"]`).click();
  await page.getByTestId("provider-public-product").click();
  await expect(page.getByTestId("trip-day")).toHaveAttribute("data-open", "true");
  await page.waitForLoadState("networkidle");
  await expect(page.locator(`[data-testid=reservation-day][data-day="${day}"] input`)).toBeChecked();
  await expect(page.getByTestId("before-request")).toContainText("없음");
  await page.getByTestId("reservation-submit").click();
  await page.waitForURL(/requested=1/);
  expect(await dbQuery("select 1 from public.product_reservations where customer_id = $1 and event_day = $2", [cust.id, day])).toHaveLength(1);

  // 웨딩홀의 가격 조건은 두 목록에서 뜻이 달라 넘기지 않는다
  await page.goto("/providers?event=wedding&category=wedding_hall&max=3000");
  await expect(page.getByTestId("find-products")).toHaveAttribute("href", "/products?event=wedding&category=wedding_hall");

  // 받지 않는 날짜로 오면 알리고, 그 날짜에 되는 목록으로 돌려보낸다
  const no = addDays(day, 1);
  await page.goto(`/products/${m.slug}?day=${no}`);
  await expect(page.getByTestId("trip-day")).toHaveAttribute("data-open", "false");
  await expect(page.getByTestId("trip-day").getByRole("link")).toHaveAttribute("href", new RegExp(`day=${no}`));
  await expect(page.getByTestId("reservation-submit")).toBeDisabled();
  // 열린 날짜가 하나도 없으면 신청할 수 없다고 알린다
  await dbQuery("update public.product_availability set state = 'closed' where product_id = $1", [m.productId]);
  await page.goto(`/products/${m.slug}`);
  await expect(page.getByTestId("no-open-days")).toContainText("신청할 수 없습니다");
  // 로그인하지 않은 사람도 로그인 뒤 같은 날짜로 돌아온다
  await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open')", [m.productId, addDays(day, 2)]);
  const guest = await (await newContext(browser)).newPage();
  await guest.goto(`/products/${m.slug}?day=${addDays(day, 2)}`);
  expect(new URL((await guest.getByTestId("reservation-login").getAttribute("href"))!, guest.url()).searchParams.get("next")).toContain(`day=${addDays(day, 2)}`);
});

test("달력은 먼저 세 달, 더 늦은 날짜도 찾을 수 있다 (D-073)", async ({ browser }) => {
  const day = addDays(kstToday(), 30), late = addDays(kstToday(), 300), tag = String(Date.now() % 100000).padStart(5, "0");
  const m = await seed("latem", "emcee", `먼날 ${tag}`, 300_000, day);
  for (const d of [addDays(day, 35), addDays(day, 70), addDays(day, 105), late]) await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open')", [m.productId, d]);
  const page = await login(browser, (await createMember("latec")).email);
  await page.goto(`/products/${m.slug}`);
  await page.waitForLoadState("networkidle");
  const cell = page.locator(`[data-testid=reservation-day][data-day="${late}"]`);
  await expect(cell).toHaveCount(0);
  await page.locator(`[data-testid=reservation-day][data-day="${day}"]`).click();
  await page.getByTestId("days-after").click();
  await expect(page.locator(`[data-testid=reservation-day][data-day="${day}"] input`)).toBeChecked(); // 더 펼쳐도 고른 날짜가 남는다
  await cell.click();
  await expect(page.getByTestId("reservation-submit")).toBeEnabled();
});

test("예약과 일정이 함께 움직이고, 저장한 구성은 거절된 금액을 뺀다 (D-073)", async ({ browser }) => {
  const day = addDays(kstToday(), 150 + (Date.now() % 40)), moved = addDays(day, 1), tag = String(Date.now() % 100000).padStart(5, "0");
  const a = await seed("syna", "emcee", `맞춤사회 ${tag}`, 300_000, day), b = await seed("synb", "photographer", `맞춤사진 ${tag}`, 1_000_000, day);
  await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open')", [a.productId, moved]);
  const cust = await createMember("sync"), c = await login(browser, cust.email), mate = await login(browser, a.email);
  const [{ id: plan }] = await dbQuery<{ id: string }>("insert into public.event_plans (customer_id, event_type_slug, event_day, region, budget, categories, selection, created_at) values ($1, 'wedding', $2, '세종', 2000000, '{emcee,photographer}', $3, now() - interval '1 minute') returning id", [cust.id, day, JSON.stringify([a, b].map((x) => ({ slug: x.slug, options: [] })))]);
  await c.goto(`/me/plans/${plan}`);
  await expect(c.getByTestId("plan-detail")).toContainText("예상 합계");
  await c.waitForLoadState("networkidle");
  await c.getByTestId("plan-book-form").getByRole("button").click();
  await c.waitForURL(/ordered=1/);

  const at = async (d: string) => { await mate.goto(`/provider/schedule?month=${d.slice(0, 7)}`); return mate.locator(`[data-testid=schedule-day][data-day="${d}"]`).getAttribute("data-tone"); };
  const res = async (slug: string) => (await dbQuery<{ id: string; status: string; day: string }>("select r.id, r.status::text, r.event_day::text as day from public.product_reservations r join public.products p on p.id = r.product_id where p.slug = $1 and r.customer_id = $2", [slug, cust.id]))[0];
  expect(await at(day)).toBe("wait");
  await mate.goto("/provider/reservations");
  await mate.waitForLoadState("networkidle");
  await mate.getByTestId("reservation-accept-form").getByRole("button").click();
  await expect.poll(async () => (await res(a.slug)).status).toMatch(/accepted|awaiting_payment/);
  if ((await res(a.slug)).status === "awaiting_payment") await dbQuery("update public.product_reservations set status = 'accepted' where id = $1", [(await res(a.slug)).id]); // 테스트 결제가 켜진 환경
  expect(await at(day)).toBe("ok");
  await dbQuery("update public.product_reservations set status = 'declined', responded_at = now() where id = $1", [(await res(b.slug)).id]);

  // 상품 가격이 바뀐 것과 상관없이 예약 금액으로, 거절된 것은 빼고
  await c.goto(`/me/plans/${plan}`);
  await expect(c.getByTestId("plan-detail-total")).toHaveText("300,000원");
  await expect(c.getByTestId("plan-money")).toContainText("1,000,000원");

  // 날짜 변경을 요청하면 양쪽에 보이고, 승인하면 일정도 옮겨진다
  const id = (await res(a.slug)).id;
  await dbQuery("insert into public.reservation_change_requests (reservation_id, requested_by, kind, new_day) values ($1, $2, 'reschedule', $3)", [id, cust.id, moved]);
  await c.goto("/me/reservations");
  await expect(c.getByTestId("my-order-item").filter({ hasText: `맞춤사회 ${tag}` })).toContainText("날짜 변경 확인 중");
  await mate.goto("/provider/reservations?tab=confirmed");
  await expect(mate.getByTestId("change-asked")).toContainText("날짜 변경을 요청했습니다");
  await mate.getByTestId("change-asked").getByRole("link").click();
  await mate.waitForLoadState("networkidle");
  await mate.getByTestId("change-approve-form").getByRole("button").click();
  await expect.poll(async () => (await res(a.slug)).day).toBe(moved);
  expect(await at(moved)).toBe("ok");
  expect(await at(day)).not.toBe("ok");
  await c.goto(`/me/plans/${plan}`);
  await expect(c.getByTestId("plan-moved")).toContainText(`${Number(moved.slice(8))}일`);

  // 취소하면 일정에서도 빠진다
  await dbQuery("update public.product_reservations set status = 'cancelled' where id = $1", [id]);
  expect(await at(moved)).not.toBe("ok");
});

test("관리자: 지난 심사 의견과 사진 수를 보며 다시 심사한다 (D-073)", async ({ browser }) => {
  const tag = String(Date.now() % 100000).padStart(5, "0"), m = await seed("again", "emcee", `재심사 ${tag}`, 300_000, addDays(kstToday(), 60)), admin = await createMember("againadm");
  const [{ id }] = await dbQuery<{ id: string }>("insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy) values ($1, 2, $2, '한 줄 요약', '시험용 상품 설명입니다.', 'wedding', '{세종}', 1000, '행사 7일 전까지 무료 취소') returning id", [m.productId, `다시 ${tag}`]);
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [id]);
  await dbQuery("insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after, reason) values ($1, 'admin', 'product_version.request_revision', 'product_version', $2, $3, $4)", [admin.id, id, JSON.stringify({ product_id: m.productId }), `사진을 바꿔 주세요 ${tag}`]);
  await grantRoleDirect(admin.id, "admin");
  try {
    const page = await login(browser, admin.email);
    await page.goto("/admin/mfa");
    await page.getByLabel(/6자리 코드/).fill(totp((await page.getByTestId("mfa-secret").textContent())!.trim()));
    await page.getByRole("button", { name: "확인" }).click();
    await page.waitForURL(/\/admin$/);
    await page.goto(`/admin/products/${id}`);
    await expect(page.getByTestId("past-reviews")).toContainText(`사진을 바꿔 주세요 ${tag}`);
    await expect(page.getByTestId("photo-few")).toContainText("사진이 없습니다");
  } finally { await revokeRoleDirect(admin.id, "admin"); }
});
