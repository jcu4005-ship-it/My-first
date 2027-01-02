import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery } from "../support/fixtures";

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

test("예약 변경·취소 요청: 날짜 변경 승인 → 취소 거절 → 취소 승인, 날짜 열림/닫힘 유지", async ({ browser }) => {
  const title = `변경시험 ${Date.now() % 100000}`;
  const provider = await createMember("chgprov");
  const customer = await createMember("chgcust");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '변경 시험 사회자')", [provider.id]);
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
  const day = addDays(kstToday(), 20);
  const newDay = addDays(kstToday(), 25);
  await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open'), ($1, $3, 'open')", [productId, day, newDay]);
  const [{ id: resId }] = await dbQuery<{ id: string }>(
    `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
     values ($1, $2, $3, $4, $5, $6, 'accepted', now()) returning id`, [productId, versionId, provider.id, customer.id, day, title]);

  const cust = await loginPage(browser, customer.email);
  const prov = await loginPage(browser, provider.email);
  const dayState = async (d: string) => (await dbQuery<{ open: boolean }>("select private.product_day_open($1, $2) as open", [productId, d]))[0].open ? "open" : "closed"; // 고객이 신청할 수 있는지

  // 0) 최종 금액 제안 → 고객 수락 (결제 없이 기록만)
  await prov.goto("/provider/reservations");
  await prov.getByTestId("quote-propose-form").locator("input[name=amount]").fill("450000");
  await prov.getByTestId("quote-propose-form").getByRole("button", { name: "금액 제안" }).click();
  await expect(prov.getByTestId("quote-block")).toHaveAttribute("data-status", "proposed");
  await cust.goto("/me/reservations");
  await expect(cust.getByTestId("quote-block")).toContainText("450,000");
  await cust.getByTestId("quote-accept-form").getByRole("button", { name: "금액 수락" }).click();
  await expect(cust.getByTestId("quote-block")).toHaveAttribute("data-status", "accepted");
  await prov.goto("/provider/reservations");
  await expect(prov.getByTestId("quote-block")).toHaveAttribute("data-status", "accepted");

  // 1) 날짜 변경 요청 → 사업자 승인
  await cust.goto("/me/reservations");
  await cust.getByTestId("change-link").first().click();
  await cust.waitForURL(/\/change$/);
  await cust.waitForLoadState("networkidle");
  await expect(cust.getByTestId("change-submit")).toBeDisabled(); // 고르기 전에는 보낼 수 없다 (취소가 미리 골라져 있지 않음)
  await expect(cust.getByTestId("change-why")).toBeVisible();
  await cust.getByTestId("change-kind-reschedule").check();
  await cust.getByTestId("change-day").selectOption(newDay);
  await cust.getByTestId("change-submit").click();
  await cust.waitForURL(/changed=1/);
  await expect(cust.getByTestId("change-status")).toHaveAttribute("data-status", "pending");
  // 처리 중에는 다시 요청할 수 없고 철회만 가능
  await expect(cust.getByTestId("change-withdraw-form")).toBeVisible();

  await prov.goto("/provider/reservations");
  const pc = prov.getByTestId("provider-change");
  await expect(pc).toHaveCount(1);
  await pc.getByTestId("change-approve-form").getByRole("button", { name: "승인" }).click();
  await expect(prov.getByTestId("provider-change")).toHaveCount(0);
  expect(await dayState(day)).toBe("open"); // 옛 날짜는 다시 열림
  expect(await dayState(newDay)).toBe("closed"); // 새 날짜는 닫힘
  await cust.goto("/me/reservations");
  await expect(cust.getByTestId("change-status")).toContainText("승인됨");
  const [{ event_day }] = await dbQuery<{ event_day: string }>("select to_char(event_day, 'YYYY-MM-DD') as event_day from public.product_reservations where id = $1", [resId]);
  expect(event_day).toBe(newDay);

  // 2) 취소 요청 → 거절 (예약 유지)
  await cust.getByTestId("change-link").first().click();
  await cust.waitForURL(/\/change$/);
  await cust.waitForLoadState("networkidle");
  await cust.getByTestId("change-kind-cancel").check();
  await cust.locator("#change-reason").fill("일정이 어려워졌어요");
  await cust.getByTestId("change-submit").click();
  await cust.waitForURL(/changed=1/);
  await prov.goto("/provider/reservations");
  await prov.locator("summary", { hasText: "거절하기" }).click();
  await prov.getByTestId("change-reject-form").locator("input[name=note]").fill("이미 준비를 시작했어요");
  await prov.getByTestId("change-reject-form").getByRole("button", { name: "거절" }).click();
  await expect(prov.getByTestId("provider-change")).toHaveCount(0);
  await cust.goto("/me/reservations");
  await expect(cust.getByTestId("my-reservation")).toHaveAttribute("data-status", "accepted");
  await expect(cust.getByTestId("change-status")).toContainText("거절됨");

  // 3) 다시 취소 요청 → 승인 → 예약 취소, 날짜 다시 열림
  await cust.getByTestId("change-link").first().click();
  await cust.waitForURL(/\/change$/);
  await cust.waitForLoadState("networkidle");
  await cust.getByTestId("change-kind-cancel").check();
  await cust.getByTestId("change-submit").click();
  await cust.waitForURL(/changed=1/);
  await prov.goto("/provider/reservations");
  await prov.getByTestId("change-approve-form").getByRole("button", { name: "승인" }).click();
  await expect(prov.getByTestId("provider-change")).toHaveCount(0);
  await cust.goto("/me/reservations");
  await expect(cust.getByTestId("my-reservation")).toHaveAttribute("data-status", "cancelled");
  expect(await dayState(newDay)).toBe("open");

  // 4) 사업자 직접 취소: 새 확정 예약을 만들어 사유와 함께 취소 → 고객에게 사유가 보이고 날짜가 열린다
  const day2 = addDays(kstToday(), 30);
  await dbQuery("insert into public.product_availability (product_id, day, state) values ($1, $2, 'open')", [productId, day2]);
  const [{ id: res2 }] = await dbQuery<{ id: string }>(
    `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
     values ($1, $2, $3, $4, $5, $6, 'accepted', now()) returning id`, [productId, versionId, provider.id, customer.id, day2, title]);
  await prov.goto("/provider/reservations");
  await prov.locator("summary", { hasText: "예약 취소하기" }).click();
  await prov.getByTestId("provider-cancel-form").locator("input[name=reason]").fill("촬영 일정이 겹쳐 진행이 어렵습니다");
  await prov.getByTestId("provider-cancel-form").getByRole("button", { name: "예약 취소" }).click();
  await expect(prov.getByTestId("provider-cancel-form")).toHaveCount(0); // 처리가 끝난 뒤에 옮겨 간다
  await prov.goto("/provider/reservations?tab=past");
  await expect(prov.locator("[data-testid=provider-reservation][data-status=cancelled]")).toHaveCount(2);
  expect(await dayState(day2)).toBe("open");
  const [{ status: st2 }] = await dbQuery<{ status: string }>("select status from public.product_reservations where id = $1", [res2]);
  expect(st2).toBe("cancelled");
  // 지난 날짜의 확정 예약은 양쪽 모두 "지난 행사"로 보인다 (G3). "완료"라고 하지 않는다
  await dbQuery(
    `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
     values ($1, $2, $3, $4, $5, $6, 'accepted', now())`, [productId, versionId, provider.id, customer.id, addDays(kstToday(), -3), title]);
  await prov.reload();
  await expect(prov.locator("[data-testid=provider-reservation][data-status=accepted]")).toContainText("지난 행사");
  await expect(prov.locator("[data-testid=provider-reservation][data-status=accepted]")).not.toContainText("예약 확정");
  await cust.goto("/me/reservations");
  await expect(cust.locator("[data-testid=my-reservation][data-status=accepted]")).toContainText("지난 행사");
  await expect(cust.getByTestId("my-reservation-provider-note").first()).toContainText("촬영 일정이 겹쳐");

  // 취소된 예약은 더 이상 요청할 수 없다
  await cust.goto(`/me/reservations/${resId}/change`);
  await expect(cust.getByTestId("not-found")).toBeVisible();
});
