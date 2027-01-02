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

type Cat = "emcee" | "singer" | "photographer";
async function seedProvider(prefix: string, category: Cat, title: string, day: string, price: number) {
  const provider = await createMember(prefix);
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  const [{ slug: profileSlug }] = await dbQuery<{ slug: string }>("insert into public.provider_profiles (user_id, category_slug, display_name, regions) values ($1, $2, $3, '{제주}') returning slug", [provider.id, category, `${title} 메이트`]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [provider.id, number, `${provider.id}/biz.pdf`],
  );
  const [{ id: productId, slug }] = await dbQuery<{ id: string; slug: string }>("insert into public.products (provider_id, category_slug) values ($1, $2) returning id, slug", [provider.id, category]);
  const [{ id: versionId }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     values ($1, 1, $2, '하객 눈높이에 맞춘 진행', '결혼식 경력 8년의 메이트가 전체 흐름을 책임집니다.', 'wedding', '{제주}', $3, '행사 7일 전까지 무료 취소') returning id`,
    [productId, title, price],
  );
  await dbQuery("insert into public.product_version_options (version_id, position, name, extra_price) values ($1, 0, '사전 미팅 추가', 50000)", [versionId]);
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [versionId]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [versionId]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [productId, versionId]);
  await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open')", [productId, day]);
  return { ...provider, productId, slug, profileSlug };
}

test("행사 맞춤 구성: 조건 입력 → 구성 → 상품 교체·옵션 → 저장 → 메이트 답변 → 예약 → 테스트 결제 → 취소·환불 → 대화", async ({ browser }) => {
  // 다른 시험과 겹치지 않도록 날짜를 흩뿌리고 다른 시험이 쓰지 않는 지역(제주)을 쓴다
  const day = addDays(kstToday(), 80 + (Date.now() % 200));
  const tag = String(Date.now() % 100000).padStart(5, "0");
  const mc = await seedProvider("planmc", "emcee", `구성사회 ${tag}`, day, 500_000);
  await seedProvider("planph", "photographer", `구성사진 ${tag}`, day, 1_000_000);
  const si = await seedProvider("plansi", "singer", `구성축가 ${tag}`, day, 300_000);
  const mc2 = await seedProvider("planmc2", "emcee", `구성사회B ${tag}`, day, 600_000);
  const cust = await createMember("plancust");
  const path = `/plan?event=wedding&day=${day}&region=${encodeURIComponent("제주")}&c=emcee&c=photographer&c=singer&budget=185`;

  // 비로그인: 구성은 볼 수 있고, 저장은 로그인이 필요하다
  const anon = await (await newContext(browser)).newPage();
  await anon.goto("/packages"); // 예전 주소는 새 화면으로
  await expect(anon).toHaveURL(/\/plan$/);
  await anon.goto(path);
  await expect(anon.getByTestId("plan-title")).toHaveText("185만원 구성안");
  await expect(anon.getByTestId("plan-total")).toHaveText("1,800,000원");
  await expect(anon.getByTestId("plan-left")).toHaveText("잔여 5만원");
  // 예산을 바꾸면 구성과 합계가 바로 바뀐다. 직군을 빼면 합계에서도 빠진다
  await anon.waitForLoadState("networkidle");
  await anon.getByTestId("plan-budget").fill("200");
  await expect(anon.getByTestId("plan-total")).toHaveText("1,900,000원");
  await anon.getByTestId("plan-range").fill("32");
  await expect(anon.getByTestId("plan-total")).toHaveText("1,800,000원");
  // 키보드로 한 칸씩, 화면 읽기에는 실제 금액 (G4)
  await anon.getByTestId("plan-range").press("ArrowRight");
  await expect(anon.getByTestId("plan-range")).toHaveAttribute("aria-valuetext", "190만원");
  await anon.getByTestId("plan-range").press("ArrowLeft");
  await expect(anon.getByTestId("plan-range")).toHaveAttribute("aria-valuetext", "180만원");
  await anon.locator("[data-testid=plan-categories] [data-slug=singer]").click();
  await expect(anon.getByTestId("plan-total")).toHaveText("1,600,000원");
  await anon.locator("[data-testid=plan-categories] [data-slug=singer]").click();
  await anon.getByTestId("plan-unsure").click();
  await expect(anon.getByTestId("plan-left")).toHaveCount(0);
  await expect(anon).toHaveURL(/budget=none/); // 새로고침해도 고른 값이 남는다
  await expect(anon.getByTestId("plan-login")).toBeVisible();
  await expect(anon.getByTestId("plan-save-form")).toHaveCount(0);
  // 아무도 열지 않은 날짜: 지어내지 않고 없다고 알린다
  await anon.goto(path.replace(day, addDays(kstToday(), 364)));
  await expect(anon.getByTestId("plan-missing")).toBeVisible();
  await expect(anon.getByTestId("plan-item")).toHaveCount(0);
  await expect(anon.getByTestId("plan-browse")).toHaveCount(0); // 이유가 모두 같으면 한 번만 알린다 (K2)
  await expect(anon.getByTestId("plan-missing")).toContainText("다른 날짜 보기");
  await expect(anon.getByTestId("plan-browse-all")).toBeVisible(); // 막다른 길이 아니라 목록으로 이어진다
  await expect(anon.getByTestId("plan-total")).toHaveCount(0);
  // 날짜와 지역을 먼저 받는다
  await anon.goto("/plan");
  // 첫 질문은 예식장: 정했으면 웨딩홀과 포함된 직군이 고르기·추천·합계에서 빠진다
  await expect(anon.getByTestId("plan-hall")).toContainText("예식장을 정하셨나요?");
  await expect(anon.getByTestId("plan-hall-includes")).toHaveCount(0);
  await anon.waitForLoadState("networkidle");
  await anon.getByLabel("네, 정했습니다").check();
  await anon.getByTestId("plan-hall-includes").getByLabel("사회자").check();
  await anon.locator("#plan-day").fill(day);
  await anon.locator("#plan-region").selectOption("제주");
  await anon.getByTestId("plan-submit").click();
  await expect(anon.getByTestId("plan-excluded")).toContainText("웨딩홀, 사회자");
  for (const s of ["wedding_hall", "emcee"]) await expect(anon.locator(`[data-testid=plan-categories] [data-slug=${s}]`)).toHaveCount(0);
  await expect(anon.locator(`[data-testid=plan-item][data-title="구성사진 ${tag}"]`)).toHaveCount(1);
  await expect(anon.locator(`[data-testid=plan-item][data-title^="구성사회"]`)).toHaveCount(0);
  await expect(anon.getByTestId("plan-total")).toHaveText("1,300,000원"); // 사진 100만원 + 축가 30만원
  await anon.goto("/plan");
  await anon.waitForLoadState("networkidle");
  await anon.getByLabel("아직 못 정했습니다").check();
  await anon.locator("#plan-day").fill(day);
  await anon.locator("#plan-region").selectOption("제주");
  await anon.getByTestId("plan-submit").click();
  await expect(anon.getByTestId("plan-title")).toHaveText("500만원 구성안");
  await expect(anon.locator("[data-testid=plan-categories] input:checked")).toHaveCount(5);
  await expect(anon.locator("[data-testid=plan-categories] [data-slug=wedding_hall] input")).toBeDisabled(); // 6개째는 고를 수 없다
  await expect(anon.getByText("바꾸려면 고른 직군을 한 번 더 누르세요")).toBeVisible();
  await expect(anon.locator("[data-testid=plan-categories] input:checked")).toHaveCount(5);

  // 고객: 사회자를 바꾸고 옵션을 더하면 합계와 남는 예산이 바로 바뀐다
  const c = await loginPage(browser, cust.email);
  await c.goto(path);
  await c.waitForLoadState("networkidle");
  const item = c.locator(`[data-testid=plan-item][data-title="구성사회 ${tag}"]`);
  // 메이트를 누르면 소개·포트폴리오가 열리고, 휴대폰의 뒤로 가기로 닫아도 구성은 그대로다
  await item.getByTestId("plan-mate").first().click();
  const sheet = c.getByTestId("mate-sheet");
  await expect(sheet.getByTestId("mate-sheet-picked")).toBeVisible();
  await expect(sheet.getByTestId("mate-sheet-portfolio")).toContainText("포트폴리오");
  await expect(sheet.getByTestId("mate-sheet-product")).toContainText(`구성사회 ${tag}`);
  await c.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(item).toHaveCount(1);
  // 다른 메이트의 소개를 보고 그 자리에서 고른다
  await item.getByTestId("plan-swap").click();
  await item.getByTestId("plan-mate").nth(1).click();
  await expect(sheet.getByTestId("mate-sheet-product")).toContainText(`구성사회B ${tag}`);
  await sheet.getByTestId("mate-sheet-pick").click();
  await expect(sheet).toHaveCount(0);
  await expect(c).toHaveURL(/\/plan\?/);
  expect((await c.request.get("/api/mate?product=no-such-item")).status()).toBe(404); // 공개되지 않은 상품은 열리지 않는다
  const swapped = c.locator(`[data-testid=plan-item][data-title="구성사회B ${tag}"]`);
  await expect(swapped).toHaveCount(1);
  await expect(c.getByTestId("plan-total")).toHaveText("1,900,000원");
  await expect(c.getByTestId("plan-left")).toHaveText("초과 5만원");
  await swapped.getByLabel("사전 미팅 추가").check();
  await expect(c.getByTestId("plan-total")).toHaveText("1,950,000원");
  await c.getByTestId("plan-budget").fill("150"); // 직접 고른 메이트는 예산을 바꿔도 그대로
  await expect(swapped).toHaveCount(1);
  await expect(c.getByTestId("plan-total")).toHaveText("1,950,000원");
  await c.getByTestId("plan-more").locator("summary").click();
  await c.locator("#plan-venue").fill("비밀장소 웨딩홀 3층");
  await c.locator("#plan-note").fill("야외 결혼식이에요");
  await c.getByLabel(/참여 가능한지 물어보기/).check();
  await c.getByTestId("plan-save").click();
  await c.waitForURL(/\/me\/plans\/[0-9a-f-]+\?saved=1/);
  await expect(c.getByTestId("plan-saved")).toContainText("아직 예약된 것은 아닙니다");
  await expect(c.getByTestId("plan-detail-total")).toHaveText("1,950,000원");
  await expect(c.getByTestId("venue-check")).toHaveText("예식장의 외부 업체 이용 가능 여부를 확인하세요");
  const planUrl = c.url().replace("?saved=1", "");

  // 메이트: 조건만 보고 답한다. 고객 이름·예산·상세 장소는 보이지 않고, 답해도 예약이 생기지 않는다
  const a = await loginPage(browser, mc2.email);
  await a.goto("/provider/events");
  const ev = a.getByTestId("provider-event");
  await expect(ev).toHaveCount(1);
  await expect(ev).toContainText("야외 결혼식이에요");
  await expect(ev).not.toContainText("비밀장소");
  await expect(ev).not.toContainText("2,000,000");
  await a.waitForLoadState("networkidle");
  await ev.getByRole("button", { name: "참여할 수 있습니다" }).click();
  await expect(ev).toHaveAttribute("data-response", "available");
  expect((await dbQuery<{ n: string }>("select count(*)::text n from public.product_reservations where customer_id = $1", [cust.id]))[0].n).toBe("0");

  // 다른 사람은 이 구성을 볼 수 없다
  await a.goto(planUrl);
  await expect(a.getByText("찾을 수 없").first()).toBeVisible();
  await expect(a.getByTestId("plan-detail")).toHaveCount(0);

  // 고객: 답변을 보고 예약 → 메이트별 예약 3건
  await c.goto(planUrl);
  await expect(c.getByTestId("plan-detail")).toContainText("참여 가능");
  await c.waitForLoadState("networkidle");
  await c.getByTestId("plan-book-form").getByRole("button").click();
  await c.waitForURL(/\/me\/reservations\?ordered=1/);
  await expect(c.getByTestId("my-order-item")).toHaveCount(3);

  // 테스트 결제: 테스트임을 분명히 알리고, 결제하면 그 예약만 확정된다. 금액은 서버가 계산한 값
  const mcItem = c.getByTestId("my-order-item").filter({ hasText: `구성사회B ${tag}` });
  await expect(c.getByTestId("pay-link")).toHaveCount(0); // 메이트가 수락하기 전에는 결제할 수 없다
  await a.goto("/provider/reservations");
  await a.waitForLoadState("networkidle");
  await a.getByTestId("reservation-accept-form").getByRole("button", { name: "수락" }).click();
  await expect(a.locator("[data-testid=provider-reservation][data-status=awaiting_payment]")).toHaveCount(1);
  await c.reload();
  await expect(mcItem).toHaveAttribute("data-status", "awaiting_payment");
  await expect(c.getByTestId("pay-link")).toHaveCount(1); // 수락한 메이트만 먼저 결제한다
  await mcItem.getByTestId("pay-link").click();
  await expect(c.getByTestId("pay-test-notice")).toContainText("실제 돈이 빠져나가지 않습니다");
  await expect(c.getByTestId("pay-amount")).toHaveText("650,000원");
  await c.waitForLoadState("networkidle");
  await c.getByLabel(/정책을 확인했고 동의/).check();
  await c.getByTestId("pay-submit").click();
  await c.waitForURL(/paid=1/);
  await expect(mcItem).toHaveAttribute("data-status", "accepted");
  await expect(mcItem.getByTestId("payment-line")).toHaveAttribute("data-status", "approved");
  await expect(c.locator("[data-testid=my-order-item][data-status=requested]")).toHaveCount(2);

  // 예약 대화: 양쪽이 주고받고, 상관없는 사람은 열 수 없다
  await mcItem.getByTestId("chat-link").click();
  await expect(c.getByTestId("chat-page")).toContainText("밖에서 따로 입금");
  await c.waitForLoadState("networkidle");
  await c.getByLabel("메시지", { exact: true }).fill("안녕하세요, 식순을 상의하고 싶어요");
  await c.getByRole("button", { name: "보내기" }).click();
  await expect(c.getByTestId("chat-messages")).toContainText("식순을 상의");
  const chatUrl = c.url();
  await a.goto(chatUrl);
  await expect(a.getByTestId("chat-messages")).toContainText("식순을 상의");
  const other = await loginPage(browser, mc.email);
  await other.goto(chatUrl);
  await expect(other.getByText("찾을 수 없").first()).toBeVisible();
  await expect(other.getByText("식순을 상의")).toHaveCount(0);

  // 메이트가 취소하면 자동 환불된 척하지 않고 "환불 검토 중"이 된다
  await a.goto("/provider/reservations");
  await a.waitForLoadState("networkidle");
  await a.locator("summary", { hasText: "예약 취소하기" }).click();
  await a.getByTestId("provider-cancel-form").locator("input[name=reason]").fill("갑작스러운 일정이 생겼어요");
  await a.getByTestId("provider-cancel-form").getByRole("button", { name: "예약 취소" }).click();
  await expect(a.locator("[data-testid=provider-reservation][data-status=cancelled]")).toHaveCount(1);
  await c.goto("/me/reservations");
  await expect(mcItem.getByTestId("payment-line")).toHaveAttribute("data-status", "refund_required");

  // 행사 구성으로 예약한 건도 수락 전이면 직접 취소한다. 나머지 예약은 그대로 남는다 (G1)
  const waiting = c.locator("[data-testid=my-order-item][data-status=requested]");
  await expect(waiting).toHaveCount(2);
  const keep = await waiting.nth(1).getAttribute("data-title");
  await c.waitForLoadState("networkidle");
  await waiting.first().getByTestId("manage").locator("summary").click();
  await waiting.first().getByTestId("reservation-cancel-form").getByRole("button", { name: "요청 취소" }).click();
  await expect(waiting).toHaveCount(1);
  await expect(waiting).toHaveAttribute("data-title", keep!);
  await expect(c.getByTestId("order-partial-notice")).toContainText("나머지 예약은 그대로");
  await expect(c.getByTestId("my-order-item").first()).toHaveAttribute("data-status", "requested"); // 취소된 건은 아래로 내려간다

  // 이미 예약한 메이트가 있는 구성에서는 다시 예약하는 대신 내 예약으로 이어진다 (J1). 상품 화면에서 먼저 예약한 때처럼, 구성은 아직 열려 있는 상태로 만든다
  await dbQuery("update public.event_plans set status = 'open', order_id = null where id = $1", [planUrl.split("/").pop()]);
  await c.goto(planUrl);
  await expect(c.getByTestId("plan-own-booking")).toContainText("이미 예약한 메이트가 있습니다");
  await expect(c.getByTestId("plan-book-form")).toHaveCount(0);
  await c.getByTestId("plan-own-link").click();
  await c.waitForURL(/\/me\/reservations/);

  // 팀 상품: 초대 → 수락 전에는 고객에게 보이지 않고, 수락하면 보인다
  const lead = other;
  await lead.goto(`/provider/products/${mc.productId}`);
  await lead.waitForLoadState("networkidle");
  await lead.getByLabel("메이트 프로필 주소").fill(`https://roundi.kr/providers/${si.profileSlug}`);
  await lead.getByLabel("맡는 일 (선택)").fill("축가 1곡");
  await lead.getByRole("button", { name: "초대하기" }).click();
  await expect(lead.getByTestId("product-team-member")).toHaveAttribute("data-status", "invited");
  await anon.goto(`/products/${mc.slug}`);
  await expect(anon.getByTestId("product-team")).toHaveCount(0);
  await expect(anon.getByTestId("venue-check")).toBeVisible(); // 로그인 전에도 예약 버튼 앞에 안내한다
  const s = await loginPage(browser, si.email);
  await s.goto("/provider/team");
  await s.waitForLoadState("networkidle");
  await s.getByTestId("team-accept-form").getByRole("button", { name: "수락" }).click();
  await expect(s.getByTestId("team-invite")).toHaveAttribute("data-status", "accepted");
  await anon.goto(`/products/${mc.slug}`);
  await expect(anon.getByTestId("product-team")).toContainText(`구성축가 ${tag} 메이트`);
  // 팀 상품은 두 분야를 함께 채운다
  await anon.goto(path);
  await expect(anon.locator("[data-testid=plan-item]").filter({ hasText: "사회자 + 축가·연주" })).toHaveCount(1);
});

test("상품 목록 필터: 가격·날짜로 실제로 걸러진다", async ({ browser }) => {
  const day = addDays(kstToday(), 290 + (Date.now() % 40));
  const tag = String(Date.now() % 100000).padStart(5, "0");
  await seedProvider("fltlow", "emcee", `필터저가 ${tag}`, day, 200_000);
  await seedProvider("flthigh", "emcee", `필터고가 ${tag}`, day, 900_000);
  const page = await (await newContext(browser)).newPage();
  const cards = page.getByTestId("product-card").filter({ hasText: tag });
  await page.goto(`/products?q=${tag}`);
  await expect(cards).toHaveCount(2);
  await page.goto(`/products?q=${tag}&max=50`);
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("필터저가");
  await page.goto(`/products?q=${tag}&min=50&day=${day}`);
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("필터고가");
  await page.goto(`/products?q=${tag}&day=${addDays(kstToday(), 1)}`);
  await expect(cards).toHaveCount(0);
  await page.goto(`/products?q=${tag}&rating=4`);
  await expect(cards).toHaveCount(0); // 후기가 없는 상품은 평점 조건에 걸리지 않는다
});
