import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test, unfold } from "./fixtures";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv, testEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery, grantRoleDirect } from "../support/fixtures";
import { totp } from "../support/totp";

test.beforeAll(requireTestEnv);
test.setTimeout(150_000);

async function login(browser: Browser, email: string): Promise<Page> {
  const page = await (await newContext(browser)).newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
}
async function seed(tag: string) {
  const title = `신뢰시험 ${tag} ${Date.now() % 1000000}`, provider = await createMember(`${tag}p`), number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '신뢰 시험 사회자')", [provider.id]);
  await dbQuery(`insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`, [provider.id, number, `${provider.id}/biz.pdf`]);
  const [{ id, slug }] = await dbQuery<{ id: string; slug: string }>("insert into public.products (provider_id, category_slug) values ($1, 'emcee') returning id, slug", [provider.id]);
  const [{ id: version }] = await dbQuery<{ id: string }>(`insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     values ($1, 1, $2, '하객 눈높이에 맞춘 진행', '결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다.', 'wedding', '{서울}', 300000, '행사 7일 전까지 무료 취소') returning id`, [id, title]);
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [version]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [version]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [id, version]);
  for (const n of [20, 25]) await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open')", [id, addDays(kstToday(), n)]);
  const book = async (customer: string, day: number, status: string) => (await dbQuery<{ id: string }>(`insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
     values ($1, $2, $3, $4, $5, $6, $7, now()) returning id`, [id, version, provider.id, customer, addDays(kstToday(), day), title, status]))[0].id;
  return { title, provider, id, slug, book };
}

test("상품 문의: 로그인 전 → 질문 → 답변 → 예약하러 가기. 조회 수도 한 번만 오른다", async ({ browser }) => {
  const { title, provider, id, slug } = await seed("inq"), customer = await createMember("inqc");
  const views = async () => Number((await dbQuery<{ n: string }>("select coalesce(sum(views), 0)::text as n from public.product_view_days where product_id = $1", [id]))[0].n);

  // 로그인 전에 누르면 로그인한 뒤 같은 상품의 문의 화면으로 돌아온다
  const cust = await (await newContext(browser)).newPage();
  await cust.goto(`/products/${slug}`);
  await cust.getByTestId("product-ask").click();
  await cust.waitForURL(/\/login/);
  await cust.getByLabel("이메일").fill(customer.email);
  await cust.getByLabel("비밀번호").fill(PASSWORD);
  await cust.getByRole("button", { name: "로그인" }).click();
  await cust.waitForURL(new RegExp(`/me/inquiries/new\\?product=${slug}`));
  await cust.waitForLoadState("networkidle");
  const form = cust.getByTestId("inquiry-form");
  await form.locator("textarea").fill("010-1234-5678로 연락 주세요");
  await form.getByRole("button").click();
  await expect(form).toContainText("전화번호로 보이는 숫자가 있습니다");
  await form.locator("textarea").fill("야외 예식도 진행하시나요?");
  await form.getByRole("button").click();
  await cust.waitForURL(/\/me\/inquiries\?sent=1/);
  await expect(cust.getByTestId("my-inquiry")).toHaveAttribute("data-status", "waiting");

  const mate = await login(browser, provider.email);
  await mate.goto("/provider/reservations");
  await expect(mate.getByTestId("tab-inquiries")).toHaveText("문의 1");
  await mate.getByTestId("tab-inquiries").click();
  await expect(mate.getByTestId("provider-inquiry")).toContainText(title);
  await mate.waitForLoadState("networkidle");
  await mate.getByTestId("inquiry-answer-form").locator("textarea").fill("네, 야외 예식도 진행합니다");
  await mate.getByTestId("inquiry-answer-form").getByRole("button").click();
  await expect(mate.getByTestId("provider-inquiry")).toHaveAttribute("data-status", "answered");
  await expect(mate.getByTestId("inquiry-answer-form")).toHaveCount(0);

  await cust.goto("/me/inquiries");
  await expect(cust.getByTestId("inquiry-answer")).toContainText("야외 예식도 진행합니다");
  await cust.getByTestId("inquiry-to-booking").click();
  await cust.waitForURL(new RegExp(`/products/${slug}`));
  await expect(cust.getByTestId("reservation-form")).toBeVisible();

  // 자동 점검 도구는 세지 않으므로 사람의 브라우저처럼 직접 부른다
  const agent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
  expect(await views()).toBe(0);
  const guest = await newContext(browser, { userAgent: agent });
  const hit = (ctx: typeof guest, headers = {}) => ctx.request.post(`${testEnv.appUrl}/api/view`, { data: slug, headers: { "content-type": "text/plain", ...headers } });
  await hit(guest); await hit(guest);
  expect(await views()).toBe(1);
  await hit(await newContext(browser, { userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)" }));
  await hit(await newContext(browser, { userAgent: agent }), { "sec-fetch-site": "cross-site" });
  await mate.context().request.post(`${testEnv.appUrl}/api/view`, { data: slug, headers: { "user-agent": agent, "content-type": "text/plain" } }); // 메이트 본인
  expect(await views()).toBe(1);
  await mate.goto("/provider/performance");
  await expect(mate.getByTestId("product-views")).toContainText("최근 7일 1회");
});

test("날짜 변경을 승인해 마감되면 기다리던 고객에게 사유가 보이고, 메이트가 취소한 예약은 신고할 수 있다", async ({ browser }) => {
  const { provider, book } = await seed("dec"), [a, b] = await Promise.all([createMember("deca"), createMember("decb")]);
  const held = await book(a.id, 20, "accepted"); await book(b.id, 25, "requested");
  await dbQuery("insert into public.reservation_change_requests (reservation_id, requested_by, kind, new_day) values ($1, $2, 'reschedule', $3)", [held, a.id, addDays(kstToday(), 25)]);
  const mate = await login(browser, provider.email);
  await mate.goto("/provider/reservations?tab=requests");
  const change = mate.getByTestId("provider-change");
  await unfold(change);
  await expect(change.getByTestId("reschedule-note")).toContainText("자동으로 거절");
  await change.getByTestId("change-approve-form").getByRole("button").click();
  await expect(change).toHaveCount(0);
  const waiting = await login(browser, b.email);
  await waiting.goto("/me/reservations");
  const gone = waiting.locator("[data-testid=my-reservation][data-status=declined]");
  await expect(gone.getByTestId("my-reservation-provider-note")).toContainText("다른 예약의 날짜가 바뀌면서");

  await mate.context().close();
  await dbQuery("select set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', $1::text, true), public.provider_cancel_reservation($2, '개인 사정으로 취소합니다')", [provider.id, held]);
  const cust = await login(browser, a.email);
  await cust.goto("/me/reservations");
  const mine = cust.locator("[data-testid=my-reservation][data-status=cancelled]");
  await cust.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; })); // 취소한 예약은 접혀 있다
  await expect(mine.getByTestId("dispute-until")).toContainText("까지 신고할 수 있습니다");
  await mine.getByTestId("manage").locator("summary").click();
  await mine.getByTestId("dispute-link").click();
  await cust.waitForURL(/\/me\/disputes\/new/);
  await cust.waitForLoadState("networkidle");
  await cust.locator("#dispute-category").selectOption("other");
  await cust.locator("#dispute-body").fill("행사 직전에 갑자기 취소되어 신고합니다");
  await cust.getByTestId("dispute-submit").click();
  await cust.waitForURL(/\/me\/disputes\?opened=1/);

  // 관리자: 대화 열람과 이메일은 꺼져 있고, 켤 수 있는 버튼이 없다
  const user = await createMember("decadm");
  await grantRoleDirect(user.id, "admin");
  const admin = await login(browser, user.email);
  await admin.goto("/admin/disputes");
  await expect(admin).toHaveURL(/\/admin\/mfa/);
  await admin.waitForLoadState("networkidle");
  await admin.getByLabel(/6자리 코드/).fill(totp((await admin.getByTestId("mfa-secret").textContent())!.trim()));
  await admin.getByRole("button", { name: "확인" }).click();
  await expect(admin).toHaveURL(/\/admin\/disputes$/, { timeout: 15_000 });
  await expect(admin.getByTestId("dispute-chat-off")).toHaveCount(1);
  await expect(admin.getByTestId("dispute-chat")).toHaveCount(0);
  await admin.goto("/admin/emails");
  await expect(admin.getByTestId("email-state")).toContainText("꺼짐");
  await expect(admin.getByTestId("email-not-ready")).toBeVisible();
  await expect(admin.getByTestId("email-switch")).toHaveCount(0);
  await admin.goto("/admin/inquiries");
  await expect(admin.getByTestId("empty-state")).toBeVisible();
  const res = await admin.request.post(`${testEnv.appUrl}/api/notify`, { headers: { authorization: "Bearer wrong" } });
  expect(res.status()).toBe(404);
});

test("웨딩 홈: 날짜와 지역을 고르면 직군과 예산 링크까지 이어진다. 다른 행사와 첫 화면에는 없다", async ({ page }) => {
  await page.goto("/events/wedding");
  await page.waitForLoadState("networkidle");
  const day = addDays(kstToday(), 40), q = new RegExp(`day=${day}&region=${encodeURIComponent("대전")}`);
  await expect(page.getByTestId("home-trip-day-text")).toHaveText("고르기");
  await page.getByTestId("home-trip-region").selectOption("대전");
  await page.waitForURL(/region=/);
  await expect(page.getByTestId("home-trip-region-text")).toHaveText("대전");
  await expect(page.getByTestId("home-plan-link")).toHaveAttribute("href", /edit=1/); // 하나만 골랐으면 나머지를 묻는다
  await page.getByTestId("home-trip-day").fill(day);
  await page.waitForURL(q);
  await expect(page.getByTestId("home-plan-link")).toHaveAttribute("href", q);
  await expect(page.locator("a[href*='category=emcee']").first()).toHaveAttribute("href", q);
  await page.goto("/events/wedding?day=2020-01-01&region=없는곳"); // 지난 날짜와 없는 지역은 버린다
  await expect(page.getByTestId("home-trip-day-text")).toHaveText("고르기");
  await page.goto("/");
  await expect(page.getByTestId("home-trip")).toHaveCount(0);
});
