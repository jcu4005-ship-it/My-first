import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery, grantRoleDirect } from "../support/fixtures";
import { totp } from "../support/totp";

test.beforeAll(requireTestEnv);
test.setTimeout(240_000);

async function loginPage(browser: Browser, email: string): Promise<Page> {
  const page = await (await newContext(browser)).newPage();
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
}

test("관리자 예약 상세: 목록에는 취소 버튼이 없고, 상세에서 한 번 더 확인한 뒤에만 취소된다", async ({ browser }) => {
  const title = `운영취소 ${Date.now() % 100000}`;
  const provider = await createMember("acprov");
  const customer = await createMember("accust");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '취소 시험 사회자')", [provider.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [provider.id, number, `${provider.id}/biz.pdf`],
  );
  const [{ id: productId }] = await dbQuery<{ id: string }>("insert into public.products (provider_id, category_slug) values ($1, 'emcee') returning id", [provider.id]);
  const [{ id: versionId }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     values ($1, 1, $2, '하객 눈높이에 맞춘 진행', '결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다.', 'wedding', '{서울}', 300000, '행사 7일 전까지 무료 취소') returning id`,
    [productId, title],
  );
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [versionId]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [versionId]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [productId, versionId]);
  const day = addDays(kstToday(), 40);
  await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open')", [productId, day]);
  const [{ id: resId }] = await dbQuery<{ id: string }>(
    `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
     values ($1, $2, $3, $4, $5, $6, 'accepted', now()) returning id`, [productId, versionId, provider.id, customer.id, day, title]);

  const a = await createMember("acadmin");
  await grantRoleDirect(a.id, "admin");
  const admin = await loginPage(browser, a.email);
  await admin.goto("/admin/reservations");
  await expect(admin).toHaveURL(/\/admin\/mfa/);
  await admin.waitForLoadState("networkidle");
  const secret = (await admin.getByTestId("mfa-secret").textContent())!.trim();
  await admin.getByLabel(/6자리 코드/).fill(totp(secret));
  await admin.getByRole("button", { name: "확인" }).click();
  await expect(admin).toHaveURL(/\/admin\/reservations$/, { timeout: 15_000 });
  await admin.waitForLoadState("networkidle");
  await expect(admin.getByRole("button", { name: "운영 취소" })).toHaveCount(0);
  await admin.locator(`[data-testid=admin-reservation][data-title="${title}"]`).click();
  await expect(admin).toHaveURL(new RegExp(`/admin/reservations/${resId}$`));
  await admin.waitForLoadState("networkidle");
  const form = admin.getByTestId("admin-cancel-form");
  await expect(form).toBeHidden();
  await admin.getByText("운영팀이 예약 취소하기").click();
  await form.getByRole("textbox").fill("고객 요청으로 운영팀이 취소합니다");
  const status = async () => (await dbQuery<{ status: string }>("select status from public.product_reservations where id = $1", [resId]))[0].status;
  // 확인 창에서 "취소"를 누르면 아무 일도 없다
  admin.once("dialog", (d) => { expect(d.message()).toContain(title); void d.dismiss(); });
  await form.getByRole("button", { name: "운영 취소" }).click();
  await admin.waitForTimeout(500);
  expect(await status()).toBe("accepted");
  admin.once("dialog", (d) => void d.accept());
  await form.getByRole("button", { name: "운영 취소" }).click();
  await expect(admin.getByTestId("admin-reservation-detail")).toHaveAttribute("data-status", "cancelled");
  expect(await status()).toBe("cancelled");
  await expect(form).toHaveCount(0);
});
