import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test, unfold } from "./fixtures";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery } from "../support/fixtures";
import { payFirst } from "../support/pay";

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

/** 입점·사업자 확인 완료 + 공개 중 상품(옵션 1개) + 열린 날짜 2개 */
async function seedBookableProduct() {
  const provider = await createMember("rsvprov");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '예약 시험 사회자')", [provider.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [provider.id, number, `${provider.id}/biz.pdf`],
  );
  const [{ id: productId, slug }] = await dbQuery<{ id: string; slug: string }>("insert into public.products (provider_id, category_slug) values ($1, 'emcee') returning id, slug", [provider.id]);
  const [{ id: versionId }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     values ($1, 1, '예약시험 상품', '하객 눈높이에 맞춘 진행', '결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다.', 'wedding', '{서울}', 300000, '행사 7일 전까지 무료 취소') returning id`,
    [productId],
  );
  await dbQuery("insert into public.product_version_options (version_id, position, name, extra_price) values ($1, 0, '리허설 추가', 50000)", [versionId]);
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [versionId]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [versionId]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [productId, versionId]);
  const d1 = addDays(kstToday(), 10);
  const d2 = addDays(kstToday(), 11);
  await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open'), ($1, $3, 'open')", [productId, d1, d2]);
  return { provider, productId, slug, d1, d2 };
}

test("예약 요청 흐름: 고객 요청 → 사업자 수락(같은 날 다른 요청 자동 거절)·거절 → 고객이 결과 확인", async ({ browser }) => {
  const { provider, productId, slug, d1, d2 } = await seedBookableProduct();
  const c1 = await createMember("rsvcust1");
  const c2 = await createMember("rsvcust2");
  const day = (d: string) => `[data-testid=reservation-day][data-day="${d}"]`;

  // 비로그인: 날짜는 보이지만 요청 폼 대신 로그인 안내
  const anon = await (await newContext(browser)).newPage();
  await anon.goto(`/products/${slug}`);
  await expect(anon.getByTestId("reservation-form")).toHaveCount(0);
  await expect(anon.getByTestId("reservation-login")).toBeVisible();

  // 고객1: d1 요청(옵션 + 내용)
  const cust1 = await loginPage(browser, c1.email);
  await cust1.goto(`/products/${slug}`);
  await cust1.waitForLoadState("networkidle");
  // 관심 상품 저장 → 내 목록에 보이고, 다시 누르면 해제
  await cust1.getByTestId("favorite-button").click();
  await expect(cust1.getByTestId("favorite-button")).toHaveAttribute("data-saved", "1");
  await cust1.goto("/me/favorites");
  await expect(cust1.getByTestId("favorite-item")).toHaveCount(1);
  await cust1.goto(`/products/${slug}`);
  await cust1.waitForLoadState("networkidle");
  await cust1.getByTestId("favorite-button").click();
  await expect(cust1.getByTestId("favorite-button")).toHaveAttribute("data-saved", "0");
  await cust1.locator(day(d1)).click();
  await cust1.getByLabel("리허설 추가").check();
  await cust1.locator("#reservation-note").fill("봄 야외 결혼식이에요");
  await cust1.getByTestId("reservation-submit").click();
  await cust1.waitForURL(/\/me\/reservations\?requested=1/);
  await expect(cust1.getByTestId("reservation-requested")).toBeVisible();
  const mine1 = cust1.locator('[data-testid=my-reservation][data-title="예약시험 상품"]');
  await expect(mine1).toHaveAttribute("data-status", "requested");
  await expect(mine1).toContainText("리허설 추가");
  await mine1.getByTestId("manage").locator("summary").click();
  await expect(mine1.getByTestId("reservation-cancel-form")).toBeVisible();

  // 고객2: d1, d2 요청
  const cust2 = await loginPage(browser, c2.email);
  for (const d of [d1, d2]) {
    await cust2.goto(`/products/${slug}`);
    await cust2.waitForLoadState("networkidle");
    await cust2.locator(day(d)).click();
    await cust2.getByTestId("reservation-submit").click();
  await cust2.waitForURL(/\/me\/reservations\?requested=1/);
  }
  await expect(cust2.getByTestId("my-reservation")).toHaveCount(2);

  // 같은 날짜로 또 요청하면 막힌다 (고객2, d1)
  await cust2.goto(`/products/${slug}`);
  await cust2.waitForLoadState("networkidle");
  await cust2.locator(day(d1)).click();
  await cust2.getByTestId("reservation-submit").click();
  await expect(cust2.getByTestId("reservation-form")).toContainText("같은 날짜로 이미 요청했습니다");

  // 사업자: 받은 요청 3건 → d1은 고객1 것을 수락
  const prov = await loginPage(browser, provider.email);
  await prov.goto("/provider");
  await expect(prov.getByTestId("provider-waiting-count")).toContainText("3건"); // 홈에서 대기 건수가 보인다
  await expect(prov.getByTestId("provider-upcoming-count")).toContainText("0건");
  await prov.goto("/provider/reservations");
  await expect(prov.getByTestId("provider-reservation")).toHaveCount(3);
  const first = prov.locator('[data-testid=provider-reservation][data-status=requested]').filter({ hasText: "봄 야외 결혼식이에요" });
  await expect(first).toHaveCount(1);
  await unfold(first);
  await first.getByTestId("reservation-accept-form").getByRole("button", { name: "수락" }).click();
  await expect(prov.getByTestId("tab-confirmed")).toHaveText("확정 1");
  await prov.getByTestId("tab-confirmed").click();
  const held = prov.locator('[data-testid=provider-reservation][data-status=awaiting_payment]');
  await expect(held).toContainText("결제 대기");
  await expect(held.getByTestId("pay-due")).toContainText("까지");
  const [{ open: openWhileHeld }] = await dbQuery<{ open: boolean }>("select private.product_day_open($1, $2) as open", [productId, d1]);
  expect(openWhileHeld).toBe(false); // 결제를 기다리는 동안 날짜를 잡아 둔다
  await payFirst(cust1); // 고객이 결제하면 확정된다
  await prov.reload();
  await expect(prov.locator('[data-testid=provider-reservation][data-status=accepted]')).toHaveCount(1);
  await prov.getByTestId("tab-past").click();
  await expect(prov.locator('[data-testid=provider-reservation][data-status=declined]')).toHaveCount(1); // 고객2의 d1 요청이 자동 거절
  await prov.getByTestId("tab-requests").click();

  // d2 요청은 사유와 함께 거절
  const second = prov.locator("[data-testid=provider-reservation][data-status=requested]");
  await expect(second).toHaveCount(1);
  await unfold(second);
  await second.locator("summary", { hasText: "거절하기" }).click();
  await second.getByTestId("reservation-decline-form").locator("input[name=note]").fill("그날은 일정이 있어요");
  await second.getByTestId("reservation-decline-form").locator("select[name=code]").selectOption("date");
  await second.getByTestId("reservation-decline-form").getByRole("button", { name: "거절" }).click();
  await expect(prov.locator("[data-testid=provider-reservation][data-status=requested]")).toHaveCount(0);

  // DB: 확정은 1건, d1 날짜는 닫힘
  const acc = await dbQuery<{ n: string }>("select count(*)::text as n from public.product_reservations where product_id = $1 and status = 'accepted'", [productId]);
  expect(acc[0].n).toBe("1");
  const [{ open }] = await dbQuery<{ open: boolean }>("select private.product_day_open($1, $2) as open", [productId, d1]);
  expect(open).toBe(false); // 고객은 더 신청할 수 없다

  // 고객이 결과를 본다
  await cust1.goto("/me/reservations");
  await expect(cust1.locator('[data-testid=my-reservation]')).toHaveAttribute("data-status", "accepted");
  await expect(cust1.getByTestId("reservation-cancel-form")).toHaveCount(0); // 확정된 예약은 취소 화면에서 정책을 보고 취소한다
  await cust2.goto("/me/reservations");
  await expect(cust2.locator("[data-testid=my-reservation][data-status=declined]")).toHaveCount(2);
  await expect(cust2.getByTestId("my-reservation").first()).toBeHidden(); // 거절·취소된 건은 접어 둔다 (G2)
  await cust2.getByTestId("my-gone").locator("summary").first().click();
  await cust2.getByTestId("my-reservation").filter({ hasText: "그날은 일정이 있어요" }).locator("summary").first().click();
  await expect(cust2.getByTestId("my-reservation-provider-note").filter({ hasText: "그날은 일정이 있어요" })).toBeVisible();

  // 확정된 날짜는 고객 화면의 선택지에서 사라진다
  await cust2.goto(`/products/${slug}`);
  await expect(cust2.locator(day(d1))).toHaveCount(0);

  // 사업자 본인은 자기 상품에 요청할 수 없다
  await prov.goto(`/products/${slug}`);
  await prov.waitForLoadState("networkidle");
  await prov.locator(day(d2)).click(); // d2는 거절만 되었고 아직 열려 있다
  await prov.getByTestId("reservation-submit").click();
  await expect(prov.getByTestId("reservation-form")).toContainText("내 상품에는 예약을 요청할 수 없습니다");
});

test("예약 요청 취소: 응답 전에는 고객이 취소할 수 있고 사업자 목록에 취소로 보인다", async ({ browser }) => {
  const { provider, slug, d1 } = await seedBookableProduct();
  const c = await createMember("rsvcancel");
  const cust = await loginPage(browser, c.email);
  await cust.goto(`/products/${slug}`);
  await cust.waitForLoadState("networkidle");
  await cust.locator(`[data-testid=reservation-day][data-day="${d1}"]`).click();
  await cust.getByTestId("reservation-submit").click();
  await cust.waitForURL(/\/me\/reservations\?requested=1/);
  await cust.getByTestId("manage").locator("summary").click();
  await cust.getByTestId("reservation-cancel-form").getByRole("button", { name: "요청 취소" }).click();
  await expect(cust.locator("[data-testid=my-reservation]")).toHaveAttribute("data-status", "cancelled");

  const prov = await loginPage(browser, provider.email);
  await prov.goto("/provider/reservations");
  await expect(prov.locator("[data-testid=provider-reservation]")).toHaveAttribute("data-status", "cancelled");
  await expect(prov.getByTestId("reservation-accept-form")).toHaveCount(0);
});

test("48시간 답변 기한: 양쪽 화면의 기한 → 지나면 답할 수 없음 → 마감, 비슷한 메이트 안내, 양쪽 알림", async ({ browser }) => {
  const a = await seedBookableProduct(), other = await seedBookableProduct();
  const customer = await createMember("duecust");
  await dbQuery("update public.provider_profiles set display_name = '다른 사회자' where user_id = $1", [other.provider.id]);
  const ask = (day: string, ago: string) => dbQuery<{ id: string }>(
    `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, starting_price, requested_at)
     select id, published_version_id, provider_id, $2, $3, '예약시험 상품', 300000, now() - $4::interval from public.products where id = $1 returning id`, [a.productId, customer.id, day, ago]);
  const sweepIn = 300_000 - (Date.now() % 300_000); // 정리 작업은 5분마다 돈다. 바로 앞이면 지나간 뒤에 시작해 "지났지만 아직 정리 전" 화면을 본다
  if (sweepIn < 20_000) await new Promise((ok) => setTimeout(ok, sweepIn + 2_000));
  const [{ id: late }] = await ask(a.d1, "48 hours");
  await ask(a.d2, "1 hour");

  const mate = await loginPage(browser, a.provider.email);
  await mate.goto("/provider/reservations?tab=requests");
  const mateCard = (status: string) => mate.locator(`[data-testid=provider-reservation][data-status=${status}]`);
  await expect(mateCard("requested")).toHaveCount(2);
  await expect(mateCard("requested").nth(1)).toContainText(/\d+월 \d+일 오[전후] \d+시( \d+분)?까지 답변/); // 접힌 줄에도 기한이 보인다
  await expect(mateCard("requested").first()).toContainText("답변 기한이 지났습니다"); // 정리 작업 전이라도 답할 수 없다
  await expect(mateCard("requested").first().getByTestId("reservation-accept-form")).toHaveCount(0);

  await dbQuery("select private.expire_stale_reservations()");
  await mate.goto(`/provider/reservations?tab=past#r-${late}`);
  await expect(mateCard("declined")).toContainText("답변 없이 마감");
  await mate.goto("/me/notifications");
  await expect(mate.locator("[data-kind='reservation.answer_missed']")).toHaveCount(1);

  const page = await loginPage(browser, customer.email);
  await page.goto("/me/reservations");
  const near = page.getByTestId("similar-mates");
  await expect(near).toContainText("답이 없어 요청이 마감되었습니다");
  await expect(near.getByTestId("similar-mate").filter({ hasText: "예약 시험 사회자" }).locator(`[href*="${a.slug}"]`)).toHaveCount(0);
  await expect(near.getByTestId("similar-more")).toHaveAttribute("href", new RegExp(`category=emcee&day=${a.d1}&region=`));
  await expect(page.locator("[data-testid=my-reservation][data-status=requested]").getByTestId("answer-due")).toContainText("까지");
  await near.getByTestId("similar-mate").first().click();
  await expect(page).toHaveURL(new RegExp(`/providers/.+day=${a.d1}`));
  await page.goto(`/me/reservations#r-${late}`);
  await expect(page.locator(`#r-${late}`).getByTestId("expired-note")).toBeVisible(); // 알림에서 오면 접힌 묶음이 열린다
  await page.goto("/me/notifications");
  await page.locator("[data-kind='reservation.expired']").getByRole("link").or(page.locator("[data-kind='reservation.expired']").getByRole("button")).first().click();
  await expect(page).toHaveURL(new RegExp(`/me/reservations#r-${late}`));
});
