import { readFileSync } from "node:fs";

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

async function seedProvider(prefix: string, category: string, title: string, day: string, price: number) {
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

test("메이트 센터: 소개·작업 사진·링크 고치기 → 고객 화면에 바로 반영 → 모든 상품 날짜 한 번에 열기 → 예약 요청 확인", async ({ browser }) => {
  const tag = String(Date.now() % 100000);
  const day = addDays(kstToday(), 30 + (Date.now() % 200));
  const mate = await seedProvider("matecenter", "photographer", `센터사진 ${tag}`, day, 900_000);
  // 두 번째 상품: 날짜를 한 번에 여는지 확인용
  const [{ id: second }] = await dbQuery<{ id: string }>("insert into public.products (provider_id, category_slug) values ($1, 'photographer') returning id", [mate.id]);
  const [{ id: secondVersion }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     select $1, 1, '두 번째 상품', summary, description, event_type_slug, regions, starting_price, cancellation_policy from public.product_versions where product_id = $2 returning id`, [second, mate.productId]);
  const p = await loginPage(browser, mate.email);

  await p.goto("/provider");
  await expect(p.getByTestId("mate-steps").locator('[data-done="false"]')).toHaveCount(1); // 상품과 날짜는 끝났고 작업 사진만 남음
  await p.getByRole("navigation", { name: /^메이트 메뉴/ }).filter({ visible: true }).getByRole("link", { name: "내 소개" }).click();
  await expect(p).toHaveURL(/\/provider\/profile$/);

  // 먼저 고객에게 보이는 모습만 나오고, 입력칸은 "소개 편집"을 눌러야 열린다
  await expect(p.getByTestId("mate-face")).toBeVisible();
  await expect(p.locator("main").locator("input[type=text], textarea").filter({ visible: true })).toHaveCount(0);
  await p.getByTestId("mate-edit").click();
  await expect(p.getByTestId("mate-profile-form")).toBeVisible();

  // 작업 사진: 올리면 바로 목록에 생기고, 저장소의 본인 폴더에만 들어간다
  const shot = { name: "work.png", mimeType: "image/png", buffer: readFileSync("tests/fixtures/work.png") };
  await p.getByTestId("work-photo-input").setInputFiles([shot, { ...shot, name: "work2.png" }, { name: "memo.txt", mimeType: "text/plain", buffer: Buffer.from("x") }]);
  await expect(p.getByTestId("work-photo-note")).toContainText("2장을 올렸고 1장은 올리지 못했습니다");
  await expect(p.getByTestId("work-photo-list").locator("li")).toHaveCount(2);
  await expect.poll(() => p.getByTestId("work-photo-list").locator("img").evaluateAll((l) => l.every((x) => (x as HTMLImageElement).naturalWidth > 0))).toBe(true); // 미리보기가 실제로 보인다
  const rows = await dbQuery<{ url: string }>("select url from public.provider_portfolio_items where provider_id = $1", [mate.id]);
  expect(rows).toHaveLength(2);
  for (const r of rows) expect(r.url).toMatch(new RegExp(`^https://.+/product-photos/${mate.id}/work-`));

  // 링크: 잘못된 주소는 막고, 맞는 주소는 더한다
  const link = p.getByTestId("work-link-form");
  await link.getByLabel("링크 주소").fill("javascript:alert(1)");
  await link.getByRole("button", { name: "링크 추가하기" }).click();
  await expect(link.getByTestId("form-error")).toBeVisible();
  await link.getByLabel("링크 주소").fill("https://example.com/works");
  await link.getByLabel("링크 이름").fill("본식 모음");
  await link.getByRole("button", { name: "링크 추가하기" }).click();
  await expect(p.getByTestId("provider-portfolio-list")).toContainText("본식 모음");

  // 소개
  const form = p.getByTestId("mate-profile-form");
  await form.getByLabel("한 줄 소개").fill("짧음");
  await form.getByRole("button", { name: "소개 저장" }).click();
  await expect(form.getByText("한 줄 소개를 5자 이상 입력해 주세요.")).toBeVisible();
  await form.getByLabel("한 줄 소개").fill(`자연스러운 순간 ${tag}`);
  await form.getByLabel("자기소개").fill("본식 당일의 표정과 공기를 자연광 위주로 기록합니다.");
  await form.getByRole("button", { name: "소개 저장" }).click();
  await expect(form.getByTestId("form-success")).toBeVisible();

  // 고객 화면 (로그인 없이): 소개·사진·링크가 보인다
  const anon = await (await newContext(browser)).newPage();
  await anon.goto(`/providers/${mate.profileSlug}`);
  await expect(anon.getByTestId("provider-public-page")).toContainText(`자연스러운 순간 ${tag}`);
  await expect(anon.getByTestId("portfolio-photo")).toHaveCount(2);
  for (const img of [anon.getByTestId("detail-hero").locator("img"), anon.getByTestId("portfolio-photo").first().locator("img")]) await expect(img).toHaveCSS("object-position", "50% 0%"); // 세로 사진은 위쪽(얼굴)을 남긴다
  await expect(anon.getByTestId("provider-public-portfolio")).toContainText("본식 모음");

  // 다른 메이트는 지울 수 없고, 본인은 지울 수 있다
  const other = await seedProvider("matecenter2", "photographer", `센터다른 ${tag}`, day, 900_000);
  const [{ id: item }] = await dbQuery<{ id: string }>("select id from public.provider_portfolio_items where provider_id = $1 order by sort_order limit 1", [mate.id]);
  const o = await loginPage(browser, other.email);
  await o.goto("/provider/profile?edit=1");
  await expect(o.getByTestId("work-photo-list")).toHaveCount(0);
  await o.getByTestId("work-photo-input").setInputFiles([shot]);
  await expect(o.getByTestId("work-photo-list").locator("li")).toHaveCount(1);
  await o.getByTestId("work-delete").locator('input[name="id"]').evaluate((e, id) => { (e as HTMLInputElement).value = id; }, item);
  await o.getByTestId("work-delete").getByRole("button", { name: "지우기" }).click();
  await expect(o.getByTestId("work-delete").getByTestId("form-error")).toBeVisible();
  expect(await dbQuery("select 1 from public.provider_portfolio_items where id = $1", [item])).toHaveLength(1);
  await p.getByTestId("work-delete").first().getByRole("button", { name: "지우기" }).click();
  await expect(p.getByTestId("work-photo-list").locator("li")).toHaveCount(1);
  expect(await dbQuery("select 1 from storage.objects where bucket_id = 'product-photos' and name like $1", [`${mate.id}/work-%`])).toHaveLength(1); // 저장소에서도 지워진다

  // 전체 일정: 한 상품만 열린 날은 '일부', 열기를 누르면 두 상품 모두 열린다
  await p.goto(`/provider/schedule?month=${day.slice(0, 7)}`);
  const cell = p.locator(`[data-testid=schedule-day][data-day="${day}"]`);
  await expect(cell).toHaveAttribute("data-tone", "open");
  await expect(cell).not.toContainText("일부"); // 작성 중인 상품은 비교하지 않는다
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [secondVersion]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [secondVersion]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [second, secondVersion]);
  await p.reload();
  await expect(cell).toContainText("일부");
  await expect(cell.getByRole("checkbox")).not.toBeChecked();
  await cell.click({ position: { x: 4, y: 4 } }); // 칸의 가장자리를 눌러도 골라진다 (G5)
  await expect(cell.getByRole("checkbox")).toBeChecked();
  await p.getByTestId("schedule-open").click();
  await expect(p.getByTestId("form-success")).toContainText("상품 2개 · 1일");
  await expect(cell).not.toContainText("일부");
  await expect(cell).toHaveAttribute("data-tone", "open");
  // 고른 날짜가 없으면 버튼이 숨고, 주말을 한 번에 고를 수 있다
  await expect(p.getByTestId("schedule-open")).toHaveCount(0);
  await p.getByTestId("schedule-weekends").click();
  await expect(p.getByTestId("schedule-bar")).toContainText("선택");
  expect(await dbQuery("select 1 from public.product_availability where product_id = $1 and day = $2 and state = 'open'", [second, day])).toHaveLength(1);

  // 예약 요청이 오면 달력·목록·홈에 보인다
  const cust = await createMember("matecust");
  const c = await loginPage(browser, cust.email);
  await c.goto(`/products/${mate.slug}`);
  await c.waitForLoadState("networkidle");
  await c.locator(`[data-testid=reservation-day][data-day="${day}"]`).click();
  await c.getByTestId("reservation-submit").click();
  await c.waitForURL(/requested=1/);
  await p.goto(`/provider/schedule?month=${day.slice(0, 7)}`);
  await expect(cell).toHaveAttribute("data-tone", "wait");
  await expect(p.getByTestId("mate-schedule-list")).toContainText(`센터사진 ${tag}`);
  await p.goto("/provider");
  await expect(p.getByTestId("provider-waiting-count")).toContainText("1건");
  await p.getByRole("link", { name: "요청 확인하기" }).click();
  await expect(p.getByTestId("provider-reservation")).toContainText(cust.nickname); // 고객은 닉네임으로 보인다
  // 옮긴 메뉴: 내 소개 → 더보기
  await p.goto("/provider/profile");
  await p.getByTestId("more-menu").click();
  for (const name of ["고객 화면으로 가기", "참여 요청 확인하기", "팀 상품", "받은 후기", "신고 내역 보기"]) await expect(p.getByTestId("more-list").getByRole("link", { name })).toBeVisible();
});

test("메이트 입점 안내: 로그인 없이 보고, 신청을 누르면 로그인으로 이어진다. 손님은 메이트 센터에 들어갈 수 없다", async ({ browser }) => {
  const page = await (await newContext(browser)).newPage();
  await page.goto("/join");
  await expect(page.getByTestId("join-page")).toContainText("입점 비용은 없습니다");
  await page.getByTestId("join-apply").click();
  await expect(page).toHaveURL(/\/login/);
  const c = await loginPage(browser, (await createMember("joincust")).email);
  for (const path of ["/provider", "/provider/profile", "/provider/schedule"]) {
    await c.goto(path);
    await expect(c).toHaveURL(/\/provider\/apply$/);
  }
});
