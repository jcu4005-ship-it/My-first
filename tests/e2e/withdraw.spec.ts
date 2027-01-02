import { expect, newContext, test } from "./fixtures";

import { addDays, kstToday } from "../../src/lib/products/schedule";

import { isStaging, requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery, publicClient } from "../support/fixtures";

test.beforeAll(requireTestEnv);

test("회원 탈퇴: 비밀번호 재확인 → 개인정보 삭제 → 로그아웃 → 다시 로그인 불가", async ({ page }) => {
  const u = await createMember("wd");
  if (!isStaging) await dbQuery("update public.profile_private set phone = '01012341234' where user_id = $1", [u.id]);
  await page.goto("/login");
  await page.getByLabel("이메일").fill(u.email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL(/\/me$/);

  await page.getByRole("link", { name: "회원 탈퇴하기" }).click();
  const form = page.getByTestId("withdraw-form");
  await form.getByLabel("비밀번호 확인").fill("Wrongpass999");
  await form.getByLabel(/탈퇴합니다/).fill("탈퇴합니다");
  await form.getByRole("button", { name: "회원 탈퇴" }).click();
  await expect(form.getByText("비밀번호가 올바르지 않습니다")).toBeVisible();

  await form.getByLabel("비밀번호 확인").fill(PASSWORD);
  await form.getByLabel(/탈퇴합니다/).fill("탈퇴합니다");
  await form.getByRole("button", { name: "회원 탈퇴" }).click();
  await page.waitForURL((url) => url.pathname === "/");

  if (!isStaging) {
  const [row] = await dbQuery<{ status: string; nickname: string; phone: string | null; email: string }>(
    `select p.status, p.nickname, pp.phone, u.email from public.profiles p join public.profile_private pp on pp.user_id = p.id
     join auth.users u on u.id = p.id where p.id = $1`,
    [u.id],
  );
  expect(row.status).toBe("withdrawn");
  expect(row.nickname).toMatch(/^탈퇴회원 /);
  expect(row.phone).toBeNull();
  expect(row.email).not.toBe(u.email);
  }

  const { error } = await publicClient().auth.signInWithPassword({ email: u.email, password: PASSWORD });
  expect(error).not.toBeNull();
  const res = await page.goto("/me");
  expect(page.url()).toContain("/login");
  expect(res?.status()).toBe(200);
});

test("확정 예약이 남은 메이트: 신청하면 새 예약만 막히고, 남은 예약을 한곳에서 보고, 되돌릴 수 있다", async ({ browser }) => {
  const mate = await createMember("wdmate"), customer = await createMember("wdcust"), day = addDays(kstToday(), 40);
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '탈퇴 시험 사회자')", [mate.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`, [mate.id, String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999)), `${mate.id}/biz.pdf`]);
  const [{ id: product, slug }] = await dbQuery<{ id: string; slug: string }>("insert into public.products (provider_id, category_slug) values ($1, 'emcee') returning id, slug", [mate.id]);
  const [{ id: version }] = await dbQuery<{ id: string }>(
    `insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions, starting_price, cancellation_policy)
     values ($1, 1, '탈퇴 시험 상품', '한 줄 소개입니다', '상세 설명은 스무 자 이상으로 충분히 길게 적습니다.', 'wedding', '{서울}', 300000, '행사 7일 전까지 무료 취소') returning id`, [product]);
  await dbQuery("update public.product_versions set status = 'submitted', submitted_at = now() where id = $1", [version]);
  await dbQuery("update public.product_versions set status = 'approved', reviewed_at = now() where id = $1", [version]);
  await dbQuery("update public.products set published_version_id = $2 where id = $1", [product, version]);
  await dbQuery(
    `insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, status, responded_at)
     values ($1, $2, $3, $4, $5, '탈퇴 시험 상품', 'accepted', now())`, [product, version, mate.id, customer.id, day]);
  const page = await (await newContext(browser)).newPage();
  await page.goto("/login");
  await page.getByLabel("이메일").fill(mate.email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto("/me/withdraw");
  await expect(page.getByTestId("withdraw-remaining")).toContainText("남은 예약 1건");
  const form = page.getByTestId("withdraw-form");
  await form.getByLabel("비밀번호 확인").fill(PASSWORD);
  await form.getByLabel("‘탈퇴합니다’를 입력해 주세요").fill("탈퇴합니다");
  await form.getByRole("button", { name: "탈퇴 신청하기" }).click();
  await expect(page.getByTestId("withdraw-waiting")).toContainText("새 예약은 이미 받지 않고 있고, 남은 예약의 고객에게도 알렸습니다");
  await expect(page.getByTestId("withdraw-help")).toBeVisible();
  const anon = await (await newContext(browser)).newPage();
  expect((await anon.goto(`/products/${slug}`))?.status()).toBe(404); // 새 예약은 바로 막힌다
  expect((await dbQuery<{ status: string }>("select status from public.product_reservations where product_id = $1", [product]))[0].status).toBe("accepted"); // 고객의 예약은 그대로다
  // 고객은 바로 알림을 받고, 내 예약에서 아직 취소가 아니라는 안내와 같은 날짜의 다른 메이트를 본다 (Q11)
  const cust = await (await newContext(browser)).newPage();
  await cust.goto("/login");
  await cust.getByLabel("이메일").fill(customer.email);
  await cust.getByLabel("비밀번호").fill(PASSWORD);
  await cust.getByRole("button", { name: "로그인" }).click();
  await cust.waitForURL((u) => !u.pathname.startsWith("/login"));
  await cust.goto("/me/reservations");
  await expect(cust.getByTestId("mate-leaving")).toContainText("아직 취소된 예약은 아닙니다");
  await expect(cust.getByTestId("mate-leaving")).toBeVisible();
  await expect(cust.getByTestId("mate-leaving")).toContainText("까지 예약이 취소될 수 있습니다");
  expect(await cust.getByTestId("leaving-similar").getAttribute("href")).toContain(`day=${day}`);
  await page.getByTestId("withdraw-undo-form").getByRole("button").click();
  await expect(page.getByTestId("withdraw-waiting")).toHaveCount(0);
  expect((await anon.goto(`/products/${slug}`))?.status()).toBe(200);
  await cust.goto("/me/reservations");
  await expect(cust.getByTestId("mate-leaving")).toHaveCount(0);
  await cust.goto("/me/notifications");
  await expect(cust.getByTestId("notification-list").or(cust.locator("main")).first()).toContainText("메이트가 활동을 계속합니다");
});
