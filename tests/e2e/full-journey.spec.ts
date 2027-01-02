import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery, grantRoleDirect } from "../support/fixtures";
import { payFirst } from "../support/pay";
import { totp } from "../support/totp";

test.beforeAll(requireTestEnv);
test.setTimeout(360_000);

/** 화면 확인용 캡처: SHOTS_DIR가 있을 때만 모바일(390px) 전체 화면을 저장한다 (CI에서는 건너뜀) */
const SHOTS = process.env.SHOTS_DIR;
async function shot(page: Page, name: string, desktopArg = false) {
  if (!SHOTS) return;
  const desktop = desktopArg || process.env.SHOTS_DESKTOP === "1";
  const original = page.viewportSize();
  await page.setViewportSize(desktop ? { width: 1280, height: 900 } : { width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" }); // 스크롤 등장 효과 때문에 아래 구역이 비어 보이는 것을 막음
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  if (original) await page.setViewportSize(original);
}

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

test("통합 흐름: 탐색 → 예약 요청 → 사업자 수락 → 금액 합의 → 행사 후 후기 → 관리자 확인", async ({ browser }) => {
  await dbQuery("update public.platform_fee_settings set fee_bps = null where id"); // 수수료는 미정이 기본값이다
  const tag = String(Date.now() % 100000);
  const title = `통합시험 웨딩 사회 ${tag}`;
  const provider = await createMember("jrnprov");
  const customer = await createMember("jrncust");
  const adminUser = await createMember("jrnadmin");
  await grantRoleDirect(adminUser.id, "admin");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name, headline, bio, regions) values ($1, 'emcee', '김하늘 사회자', '따뜻하고 차분한 진행', '결혼식 사회 8년 경력입니다. 사전 미팅으로 두 분의 이야기를 듣고 큐시트를 함께 만듭니다.', '{서울,경기}')", [provider.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [provider.id, number, `${provider.id}/biz.pdf`],
  );
  const [{ id: productId, slug }] = await dbQuery<{ id: string; slug: string }>("insert into public.products (provider_id, category_slug) values ($1, 'emcee') returning id, slug", [provider.id]);
  const [{ id: versionId }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, price_note, inclusions, cancellation_policy)
     values ($1, 1, $2, '하객 눈높이에 맞춘 진행', E'결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다.\\n사전 미팅 1회, 큐시트 작성, 식 당일 진행을 포함합니다.', 'wedding', '{서울,경기}', 300000, '거리·시간에 따라 조정될 수 있습니다', '{사전 미팅 1회,큐시트 작성,당일 진행}', '행사 7일 전까지 무료 취소') returning id`,
    [productId, title],
  );
  await dbQuery("insert into public.product_version_options (version_id, position, name, extra_price) values ($1, 0, '리허설 추가', 50000)", [versionId]);
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [versionId]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [versionId]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [productId, versionId]);
  const day = addDays(kstToday(), 14);
  const day2 = addDays(kstToday(), 15);
  await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open'), ($1, $3, 'open')", [productId, day, day2]);

  // 1) 비로그인 고객: 홈 → 상품 목록 → 검색 → 상세 → 메이트 프로필
  const anon = await (await newContext(browser)).newPage();
  await anon.goto("/");
  await shot(anon, "01-home");
  await anon.goto("/products");
  await shot(anon, "02-products");
  await anon.getByTestId("product-search-input").fill(title);
  await anon.getByTestId("product-search-form").getByRole("button", { name: "검색" }).click();
  await anon.locator(`[data-testid=product-card][data-title="${title}"]`).click();
  await expect(anon.getByTestId("product-title")).toHaveText(title);
  await shot(anon, "03-product-detail");
  await anon.getByTestId("provider-profile-link").click();
  await expect(anon.getByTestId("provider-public-page")).toBeVisible();
  await shot(anon, "04-provider-public");
  await anon.goto("/login");
  await shot(anon, "05-login");
  await anon.goto("/signup");
  await shot(anon, "06-signup");

  // 2) 고객: 로그인 → 예약 요청
  const cust = await loginPage(browser, customer.email);
  await cust.goto(`/products/${slug}`);
  await cust.waitForLoadState("networkidle");
  await cust.locator(`[data-testid=reservation-day][data-day="${day}"]`).click();
  await cust.getByLabel("리허설 추가").check();
  await cust.locator("#reservation-note").fill("봄 야외 결혼식이에요. 하객은 100명 정도예요.");
  await cust.locator("select[name=start]").selectOption("13:00");
  await cust.locator("select[name=region]").selectOption("서울");
  await cust.locator("input[name=venue]").fill("강남구 시험예식장 3층");
  await shot(cust, "07-reservation-form");
  await cust.getByTestId("reservation-submit").click();
  await cust.waitForURL(/\/me\/reservations\?requested=1/);
  await expect(cust.getByTestId("reservation-requested")).toBeVisible();
  await shot(cust, "08-my-reservations-requested");

  // 3) 사업자: 홈 → 받은 요청 → 수락 → 금액 제안
  const prov = await loginPage(browser, provider.email);
  await prov.goto("/provider");
  await expect(prov.getByTestId("provider-waiting-count")).toContainText("1건");
  await shot(prov, "09-provider-home");
  await prov.goto("/provider/reservations");
  await shot(prov, "10-provider-reservations-requested");
  await expect(prov.getByTestId("event-venue")).toHaveText("예약이 확정되면 보입니다"); // 상세 장소는 확정된 메이트에게만
  await prov.getByTestId("other-price").locator("summary").click();
  await prov.getByTestId("reservation-price-form").locator("input[name=amount]").fill("400,000");
  await prov.getByTestId("reservation-price-form").locator("input[name=note]").fill("리허설을 포함한 금액입니다");
  await prov.getByTestId("reservation-price-form").getByRole("button").click();
  await expect(prov.locator("[data-testid=provider-reservation][data-status=awaiting_payment]")).toHaveCount(1); // 등록 가격과 달라 고객의 동의를 기다린다
  await expect(prov.getByTestId("provider-reservation")).toContainText("금액 확인");
  await expect(prov.getByTestId("contact-block")).toHaveCount(0); // 확정 전에는 연락처를 주고받지 않는다
  await expect(prov.getByTestId("quote-block")).toHaveAttribute("data-status", "proposed");
  await prov.goto("/provider/products");
  await shot(prov, "11-provider-products");
  await prov.goto(`/provider/products/${productId}`);
  await shot(prov, "11b-provider-product-edit");
  await prov.goto(`/provider/products/${productId}/schedule`);
  await shot(prov, "11c-provider-schedule");
  await prov.goto("/provider/apply");
  await shot(prov, "11d-provider-apply");
  await prov.goto(`/products/${slug}`); // 수락한 날짜는 더 이상 열려 있지 않다
  await expect(prov.locator(`[data-testid=reservation-day][data-day="${day}"]`)).toHaveCount(0);

  // 4) 고객: 확정 확인 → 금액 수락 → 마이페이지
  await cust.goto("/me/reservations");
  await expect(cust.locator("[data-testid=my-reservation]")).toHaveAttribute("data-status", "awaiting_payment");
  await expect(cust.getByTestId("price-due")).toContainText("까지");
  await expect(cust.getByTestId("quote-block")).toContainText("등록된 가격은"); // 등록 가격과 나란히 본다
  await expect(cust.getByTestId("pay-link")).toHaveCount(0); // 금액에 동의하기 전에는 결제할 수 없다
  await cust.getByTestId("quote-accept-form").getByRole("button", { name: "이 금액에 동의하기" }).click();
  await expect(cust.getByTestId("quote-block")).toHaveAttribute("data-status", "accepted");
  await payFirst(cust);
  await expect(cust.locator("[data-testid=my-reservation]")).toHaveAttribute("data-status", "accepted");
  await shot(cust, "12-my-reservations-accepted");
  await prov.goto("/provider/reservations?tab=confirmed");
  await expect(prov.getByTestId("event-venue")).toHaveText("강남구 시험예식장 3층");
  // 수수료는 정해지지 않았으므로 사업자 화면에 수수료·정산 금액을 지어내지 않는다
  // 확정 후 연락처 교환: 고객이 남기면 사업자만 본다
  await cust.goto("/me/reservations");
  await cust.getByTestId("contact-form").locator("input[name=note], input[name=contact]").first().fill("010-5555-0101");
  await cust.getByTestId("contact-form").getByRole("button", { name: "연락처 남기기" }).click();
  await expect(cust.getByTestId("contact-block")).toContainText("010-5555-0101");
  await prov.goto("/provider/reservations");
  await expect(prov.getByTestId("contact-theirs")).toHaveText("010-5555-0101");
  await expect(prov.getByTestId("payment-plan")).toContainText("정해지면 안내");
  await expect(prov.getByTestId("payment-plan")).not.toContainText("%");
  await shot(prov, "12b-provider-payment-plan");
  await cust.goto("/me");
  await shot(cust, "13-me");
  await cust.goto("/me/notifications");
  await expect(cust.getByTestId("notification").first()).toBeVisible();
  await shot(cust, "14-notifications");
  await cust.goto("/me/favorites");
  await shot(cust, "15-favorites");

  const [{ id: resId }] = await dbQuery<{ id: string }>("select id from public.product_reservations where product_id = $1 and status = 'accepted'", [productId]);
  await cust.goto(`/me/reservations/${resId}/change`);
  await shot(cust, "15b-change-request");
  await cust.goto(`/me/disputes/new?reservation=${resId}`);
  await shot(cust, "15c-dispute-new");
  await cust.goto("/plan");
  await shot(cust, "15d-plan");
  // 5) 행사가 지나간 상태를 만든다 (승인된 날짜 변경 경로와 같은 표시를 켜고 한 트랜잭션으로 이동)
  const past = addDays(kstToday(), -2);
  await dbQuery(
    `begin; select set_config('app.reservation_reschedule', 'on', true);
     update public.product_reservations set event_day = '${past}' where product_id = '${productId}' and status = 'accepted'; commit;`,
  );

  // 6) 고객: 후기 작성 → 비로그인에게 보인다
  await cust.goto("/me/reservations");
  await cust.getByTestId("write-review-link").click();
  await cust.waitForLoadState("networkidle");
  await cust.locator('[data-testid=review-rating][data-rating="5"]').click();
  await cust.locator("#review-body").fill("처음부터 끝까지 차분하게 진행해 주셔서 하객들이 모두 좋아했어요.");
  await shot(cust, "16-review-form");
  await cust.getByTestId("review-submit").click();
  await cust.waitForURL(/reviewed=1/);
  await anon.goto(`/products/${slug}`);
  await expect(anon.getByTestId("product-reviews")).toContainText("차분하게 진행");
  await expect(anon.getByTestId("provider-trust")).toContainText("진행한 예약 1건");
  await shot(anon, "17-product-with-review");

  // 7) 관리자: MFA → 대시보드 → 예약 조회(금액) → 후기
  const admin = await loginPage(browser, adminUser.email);
  await admin.goto("/admin");
  await expect(admin).toHaveURL(/\/admin\/mfa/);
  await admin.waitForLoadState("networkidle");
  const secret = (await admin.getByTestId("mfa-secret").textContent())!.trim();
  await admin.getByLabel(/6자리 코드/).fill(totp(secret));
  await admin.getByRole("button", { name: "확인" }).click();
  await expect(admin).toHaveURL(/\/admin$/, { timeout: 15_000 });
  await shot(admin, "18-admin-dashboard-m");
  await shot(admin, "19-admin-dashboard-d", true);
  await admin.goto("/admin/reservations?status=accepted");
  await shot(admin, "20-admin-reservations-m");
  await admin.locator(`[data-testid=admin-reservation][data-title="${title}"]`).click();
  await expect(admin.getByTestId("admin-reservation-quote")).toContainText("400,000");
  await admin.goto("/admin/products");
  await shot(admin, "21-admin-products-m");
  await admin.goto("/admin/payments");
  await expect(admin.getByTestId("payments-overview")).toContainText("합의 총액"); // 합계 값은 반복 실행에서 누적되므로 항목 표시만 확인
  await expect(admin.getByTestId("fee-state")).toHaveText("추후 사업 결정 필요");
  await admin.getByTestId("fee-form").locator("input[name=percent]").fill("8");
  await admin.getByTestId("fee-form").locator("input[name=reason]").fill("출시 기념 인하");
  await admin.getByTestId("fee-submit").click();
  await expect(admin.getByTestId("fee-form")).toContainText("수수료율을 바꿨습니다");
  await admin.getByTestId("fee-form").locator("input[name=percent]").fill(""); // 다시 미정으로
  await admin.getByTestId("fee-submit").click();
  await expect(admin.getByTestId("fee-form")).toContainText("미정으로 두었습니다");
  await shot(admin, "21b-admin-payments-m");
  await admin.goto("/admin/disputes");
  await shot(admin, "22-admin-disputes-m");
  await admin.goto("/admin/plans");
  await expect(admin.getByTestId("admin-plans")).toBeVisible();
  await admin.goto("/admin/categories");
  await expect(admin.getByTestId("admin-category")).toHaveCount(8);
  await admin.goto("/admin/categories?kind=service");
  await expect(admin.getByTestId("category-list").getByRole("listitem")).toHaveCount(12);
});
