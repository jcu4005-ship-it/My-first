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
  page.on("dialog", (d) => d.accept());
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
}

test("예약 분쟁: 고객 신고 → 사업자 의견 → 운영팀 처리 → 양쪽 확인 (금전 처리 없음)", async ({ browser }) => {
  const title = `분쟁시험 ${Date.now() % 100000}`;
  const provider = await createMember("dspprov");
  const customer = await createMember("dspcust");
  const stranger = await createMember("dspother");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '분쟁 시험 사회자')", [provider.id]);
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
  const [{ id: resId }] = await dbQuery<{ id: string }>(
    `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
     values ($1, $2, $3, $4, $5, $6, 'accepted', now()) returning id`, [productId, versionId, provider.id, customer.id, addDays(kstToday(), -2), title]);

  // 고객: 확정된 예약에서 "문제 신고"
  const cust = await loginPage(browser, customer.email);
  await cust.goto("/me/reservations");
  await cust.getByTestId("manage").locator("summary").click();
  await cust.getByTestId("dispute-link").click();
  await cust.waitForURL(/\/me\/disputes\/new\?reservation=/);
  await cust.waitForLoadState("networkidle");
  await cust.getByTestId("dispute-submit").click(); // 비어 있으면 브라우저 검증에서 막힘
  await expect(cust.getByTestId("dispute-form")).toBeVisible();
  await cust.locator("#dispute-category").selectOption("quality");
  await cust.locator("#dispute-body").fill("약속한 진행 시간보다 30분 일찍 끝내셨어요 확인 부탁드려요");
  await cust.getByTestId("dispute-submit").click();
  await cust.waitForURL(/\/me\/disputes\?opened=1/);
  await expect(cust.getByTestId("dispute-opened")).toBeVisible();
  await expect(cust.getByTestId("my-dispute")).toHaveAttribute("data-status", "open");

  // 같은 예약으로 처리 중인 신고를 또 열 수 없다
  await cust.goto(`/me/disputes/new?reservation=${resId}`);
  await cust.waitForLoadState("networkidle");
  await cust.locator("#dispute-category").selectOption("other");
  await cust.locator("#dispute-body").fill("같은 예약으로 한 번 더 신고해 봅니다 중복입니다");
  await cust.getByTestId("dispute-submit").click();
  await expect(cust.getByTestId("dispute-form")).toContainText("이미 접수한 신고가 처리 중이에요");

  // 당사자가 아닌 회원은 신고 화면에 들어갈 수 없다
  const other = await loginPage(browser, stranger.email);
  await other.goto(`/me/disputes/new?reservation=${resId}`);
  await expect(other.getByTestId("not-found")).toBeVisible();
  await other.goto("/me/disputes");
  await expect(other.getByTestId("my-disputes-empty")).toBeVisible();

  // 사업자: 신고를 보고 의견을 1회 남긴다
  const prov = await loginPage(browser, provider.email);
  await prov.goto("/me/disputes");
  await expect(prov.getByTestId("my-dispute")).toHaveCount(1);
  await prov.getByTestId("dispute-respond-form").locator("input[name=statement]").fill("사전 합의한 범위 안에서 진행했습니다");
  await prov.getByTestId("dispute-respond-form").getByRole("button", { name: "의견 남기기" }).click();
  await expect(prov.getByTestId("dispute-counter")).toContainText("사전 합의한 범위");
  await expect(prov.getByTestId("dispute-respond-form")).toHaveCount(0); // 한 번만

  // 운영팀: MFA 후 예약 조회에서 신고 건수를 보고, 분쟁을 해결로 처리
  const adminUser = await createMember("dspadmin");
  await grantRoleDirect(adminUser.id, "admin");
  const admin = await loginPage(browser, adminUser.email);
  await admin.goto("/admin/disputes");
  await expect(admin).toHaveURL(/\/admin\/mfa/);
  await admin.waitForLoadState("networkidle");
  const secret = (await admin.getByTestId("mfa-secret").textContent())!.trim();
  await admin.getByLabel(/6자리 코드/).fill(totp(secret));
  await admin.getByRole("button", { name: "확인" }).click();
  await expect(admin).toHaveURL(/\/admin\/disputes$/, { timeout: 15_000 });
  await admin.waitForLoadState("networkidle");

  await admin.goto("/admin/reservations?status=accepted");
  await expect(admin.locator(`[data-testid=admin-reservation][data-title="${title}"]`)).toContainText("신고 1건");

  await admin.goto("/admin/disputes");
  const row = admin.locator("[data-testid=admin-dispute]").filter({ hasText: "30분 일찍 끝내셨어요" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("사전 합의한 범위"); // 양쪽 내용을 함께 본다
  await row.getByTestId("dispute-handle-form").locator("input[name=note]").fill("양쪽 확인 결과 합의로 마무리되었습니다");
  await row.getByTestId("dispute-resolve").click();
  await expect(row).toHaveCount(0); // 진행 중 목록에서 사라진다
  const [{ status }] = await dbQuery<{ status: string }>("select status from public.product_disputes where reservation_id = $1", [resId]);
  expect(status).toBe("resolved");

  // 양쪽이 처리 결과(운영 메모)를 본다. 금전 처리 항목은 없다
  await cust.goto("/me/disputes");
  await expect(cust.getByTestId("my-dispute")).toHaveAttribute("data-status", "resolved");
  await expect(cust.getByTestId("dispute-admin-note")).toContainText("합의로 마무리");
  await prov.goto("/me/disputes");
  await expect(prov.getByTestId("dispute-admin-note")).toContainText("합의로 마무리");
});
