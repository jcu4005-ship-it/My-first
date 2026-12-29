import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery } from "../support/fixtures";

test.beforeAll(requireTestEnv);
test.setTimeout(120_000);

async function loginPage(browser: Browser, email: string): Promise<Page> {
  const page = await (await newContext(browser)).newPage();
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
}

/** 입점·사업자 확인 완료 + 공개 중인 상품 1개 */
async function seedPublicProduct(prefix: string) {
  const provider = await createMember(prefix);
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '일정 시험 사회자')", [provider.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [provider.id, number, `${provider.id}/biz.pdf`],
  );
  const [{ id: productId, slug }] = await dbQuery<{ id: string; slug: string }>("insert into public.products (provider_id, category_slug) values ($1, 'emcee') returning id, slug", [provider.id]);
  const [{ id: versionId }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     values ($1, 1, '일정시험 상품', '하객 눈높이에 맞춘 진행', '결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다.', 'wedding', '{서울}', 300000, '행사 7일 전까지 무료 취소') returning id`,
    [productId],
  );
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [versionId]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [versionId]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [productId, versionId]);
  return { provider, productId, slug };
}

test("사업자 가용일: 날짜 열기·닫기·지우기 → 고객 상세에 열린 날짜만 보이고, 다른 사업자는 접근 못 함", async ({ browser }) => {
  const { provider, productId, slug } = await seedPublicProduct("sched");
  const d1 = addDays(kstToday(), 7);
  const d2 = addDays(kstToday(), 8);
  const month = d1.slice(0, 7);
  const day = (d: string) => `[data-testid=schedule-day][data-day="${d}"]`;
  const customer = await (await newContext(browser)).newPage();

  // 날짜를 정하기 전: 고객에게는 안내 문구만
  await customer.goto(`/products/${slug}`);
  await expect(customer.getByTestId("product-open-days")).toContainText("아직 사업자가 정한 날짜가 없어요");

  const page = await loginPage(browser, provider.email);
  await page.goto(`/provider/products/${productId}`);
  await page.getByRole("link", { name: "날짜 관리" }).click();
  await expect(page.getByTestId("provider-schedule-page")).toBeVisible();
  await page.goto(`/provider/products/${productId}/schedule?month=${month}`);
  await page.waitForLoadState("networkidle");

  // 날짜 선택 없이 누르면 안내
  await page.getByTestId("schedule-open").click();
  await expect(page.getByTestId("schedule-form")).toContainText("날짜를 하나 이상 골라 주세요");

  // 두 날짜 열기
  await page.locator(day(d1)).click();
  await page.locator(day(d2)).click();
  await page.getByTestId("schedule-open").click();
  await expect(page.getByTestId("schedule-form")).toContainText("2일 · 예약 받을 수 있는 날로 표시했어요");
  await expect(page.locator(day(d1))).toHaveAttribute("data-state", "open");
  await expect(page.locator(day(d2))).toHaveAttribute("data-state", "open");

  // 고객에게 두 날짜가 보인다
  await customer.reload();
  await expect(customer.getByTestId("product-open-days")).toContainText(`${Number(d1.slice(8))}일`);
  await expect(customer.getByTestId("product-open-days")).toContainText(`${Number(d2.slice(8))}일`);

  // 하나를 닫으면 고객에게서 사라진다
  await page.locator(day(d2)).click();
  await page.getByTestId("schedule-close").click();
  await expect(page.locator(day(d2))).toHaveAttribute("data-state", "closed");
  const open = await dbQuery<{ day: string }>("select to_char(day, 'YYYY-MM-DD') as day from public.product_availability where product_id = $1 and state = 'open'", [productId]);
  expect(open.map((r) => r.day)).toEqual([d1]);
  await customer.reload();
  await expect(customer.getByTestId("product-open-days")).not.toContainText(`${Number(d2.slice(8))}일`);

  // 표시 지우기
  await page.locator(day(d1)).click();
  await page.getByTestId("schedule-clear").click();
  await expect(page.locator(day(d1))).toHaveAttribute("data-state", "none");

  // 지난 날짜는 고를 수 없다 (오늘이 1일이면 이전 칸이 없으므로 달력에 비활성 칸이 있을 때만 확인)
  const past = addDays(kstToday(), -1);
  if (past.slice(0, 7) === month) await expect(page.locator(`${day(past)} input`)).toBeDisabled();

  // 판매 중지되면 고객에게 날짜가 안 보이고, 사업자 화면도 막힌다
  await page.locator(day(d1)).click();
  await page.getByTestId("schedule-open").click();
  await expect(page.locator(day(d1))).toHaveAttribute("data-state", "open");
  await dbQuery("update public.products set status = 'suspended' where id = $1", [productId]);
  expect((await customer.goto(`/products/${slug}`))!.status()).toBe(404);
  await page.reload();
  await expect(page.getByTestId("schedule-suspended")).toBeVisible();

  // 다른 사업자는 이 상품의 일정 화면에 들어갈 수 없다
  const other = await seedPublicProduct("schedother");
  const otherPage = await loginPage(browser, other.provider.email);
  await otherPage.goto(`/provider/products/${productId}/schedule`);
  await expect(otherPage.getByTestId("provider-schedule-page")).toHaveCount(0); // 내용 없이 "찾을 수 없어요" 화면
  await expect(otherPage.getByTestId("schedule-form")).toHaveCount(0);
  await expect(otherPage.getByTestId("not-found")).toBeVisible();
});
