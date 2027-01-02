import type { Browser, Page } from "@playwright/test";

import { addDays, kstToday } from "../../src/lib/products/schedule";
import { expect, newContext, test } from "../e2e/fixtures";
import { requireTestEnv, testEnv } from "../support/env";
import { adminApi, createMember, grantRoleDirect, PASSWORD, revokeRoleDirect } from "../support/fixtures";
import { totp } from "../support/totp";

/** 미리보기를 휴대폰 크기(390px)로 고객·메이트·관리자가 되어 써 본다. 끝나면 시험 상품은 내리고 관리자 역할은 회수한다 */
requireTestEnv();
const hosts = new Set<string>(), problems: string[] = [];

async function phone(browser: Browser, who: string): Promise<Page> {
  const page = await (await newContext(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage();
  page.setDefaultTimeout(20_000);
  page.on("dialog", (d) => d.accept());
  page.on("request", (r) => { if (r.url().startsWith("http")) hosts.add(new URL(r.url()).hostname); });
  page.on("pageerror", (e) => problems.push(`${who} 화면 오류 ${new URL(page.url()).pathname}: ${e.message.slice(0, 120)}`));
  page.on("response", (r) => { if (r.status() >= 500) problems.push(`${who} 서버 오류 ${r.status()} ${new URL(r.url()).pathname}`); });
  return page;
}
async function login(browser: Browser, who: string, email: string) {
  const p = await phone(browser, who);
  await p.goto("/login"); await p.getByLabel("이메일").fill(email); await p.getByLabel("비밀번호").fill(PASSWORD);
  await p.getByRole("button", { name: "로그인" }).click(); await p.waitForURL((u) => !u.pathname.startsWith("/login"));
  return p;
}
/** 열리는지, 옆으로 넘치지 않는지, 깨진 사진이 없는지 보고 사진을 남긴다 */
async function look(p: Page, name: string, path?: string) {
  if (path) { const r = await p.goto(path); if (r?.status() !== 200) problems.push(`${name} ${path} → ${r?.status()}`); }
  await p.waitForLoadState("networkidle");
  const s = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, broken: [...document.images].filter((i) => i.complete && !i.naturalWidth && i.src).length }));
  if (await p.getByText("페이지를 찾을 수 없습니다").count()) problems.push(`${name} 없는 화면 ${new URL(p.url()).pathname}`);
  if (s.over > 0) problems.push(`${name} 가로로 ${s.over}px 넘침`);
  if (s.broken) problems.push(`${name} 깨진 사진 ${s.broken}장`);
  await p.screenshot({ path: `preview-screens/${name}.png`, fullPage: true });
  console.log(`확인 ${name}`);
}

test("고객·메이트·관리자: 문의와 예약을 처음부터 끝까지", async ({ browser }) => {
  const db = adminApi(), need = <T,>({ data, error }: { data: T; error: { message: string } | null }) => { if (error) throw new Error(error.message); return data as NonNullable<T>; };
  const [mate, one, two, admin] = [await createMember("pvm"), await createMember("pva"), await createMember("pvb"), await createMember("pvadm")];
  let product = "";
  try {
    await grantRoleDirect(admin.id, "admin");
    need(await db.from("provider_profiles").insert({ user_id: mate.id, category_slug: "emcee", display_name: "점검용 메이트" }).select());
    need(await db.from("provider_business").insert({ user_id: mate.id, business_type: "individual", business_number: String(Math.floor(1e9 + Math.random() * 8.9e9)), legal_name: "점검", representative_name: "점검", business_address: "서울 점검구 1", business_region: "서울", business_item: "서비스업", document_path: `${mate.id}/x.pdf`, verified_by: mate.id }).select());
    const made = need(await db.from("products").insert({ provider_id: mate.id, category_slug: "emcee" }).select("id, slug").single()); product = made.id;
    const title = `[점검] 예식 사회 ${Date.now() % 100000}`;
    const version = need(await db.from("product_versions").insert({ product_id: product, version_no: 1, title, summary: "자동 점검용 상품입니다", description: "자동 점검이 끝나면 내려가는 상품입니다. 판매하지 않습니다.", event_type_slug: "wedding", regions: ["서울"], starting_price: 300000, cancellation_policy: "행사 7일 전까지" }).select("id").single()).id;
    need(await db.from("product_versions").update({ status: "submitted", submitted_at: new Date().toISOString() }).eq("id", version).select());
    const day = addDays(kstToday(), 20);
    need(await db.from("product_availability").insert([20, 21].map((n) => ({ product_id: product, day: addDays(kstToday(), n), state: "open" }))).select());

    await test.step("관리자: 2단계 인증 뒤 상품 승인", async () => {
      const a = await login(browser, "관리자", admin.email);
      await a.goto("/admin"); await a.waitForLoadState("networkidle");
      await a.getByLabel(/6자리 코드/).fill(totp((await a.getByTestId("mfa-secret").textContent())!.trim()));
      await a.getByRole("button", { name: "확인" }).click(); await a.waitForURL((u) => !u.pathname.includes("mfa"));
      for (const [n, u] of [["1-홈", "/admin"], ["2-메이트", "/admin/providers"], ["3-상품심사", "/admin/products"], ["4-예약", "/admin/reservations"], ["5-문의", "/admin/inquiries"], ["6-분쟁", "/admin/disputes"], ["7-회원", "/admin/members"], ["8-결제", "/admin/payments"], ["9-메일", "/admin/emails"]]) await look(a, `관리자-${n}`, u);
      await a.goto(`/admin/products/${version}`); await a.waitForLoadState("networkidle");
      await a.getByRole("button", { name: /^승인/ }).first().click();
      await expect.poll(async () => (await db.from("product_versions").select("status").eq("id", version).single()).data?.status).toBe("approved");
    });

    const c = await phone(browser, "고객"), m = await login(browser, "메이트", mate.email), b = await login(browser, "고객2", two.email);
    await test.step("손님: 로그인 없이 둘러보기", async () => {
      for (const [n, u] of [["01-첫화면", "/"], ["02-웨딩홈", "/events/wedding"], ["03-메이트찾기", "/providers?event=wedding"], ["04-상품검색", "/products?event=wedding"], ["05-예산맞춤", "/plan"], ["06-가입", "/signup"], ["07-약관", "/terms"]]) await look(c, `고객-${n}`, u);
      await c.goto(`/products?q=${encodeURIComponent(title)}`); await c.locator(`[data-testid=product-card][data-title="${title}"]`).first().click();
      await expect(c.getByTestId("product-title")).toHaveText(title); await look(c, "고객-08-상품상세");
    });
    await c.goto("/login"); await c.getByLabel("이메일").fill(one.email); await c.getByLabel("비밀번호").fill(PASSWORD); await c.getByRole("button", { name: "로그인" }).click(); await c.waitForURL((u) => !u.pathname.startsWith("/login"));

    await test.step("문의: 연락처는 막히고, 질문은 메이트에게 간다", async () => {
      await c.goto(`/me/inquiries/new?product=${made.slug}`); await c.waitForLoadState("networkidle");
      const f = c.getByTestId("inquiry-form"); await f.locator("textarea").fill("010/1234/5678 로 연락 주세요"); await f.getByRole("button").click(); await expect(f).toContainText("전화번호로 보이는");
      await f.locator("textarea").fill("야외 예식도 진행하시나요?"); await f.getByRole("button").click(); await c.waitForURL(/sent=1/);
      await m.goto("/provider/inquiries"); await look(m, "메이트-1-문의"); await m.getByTestId("inquiry-answer-form").locator("textarea").fill("네, 진행합니다."); await m.getByTestId("inquiry-answer-form").getByRole("button").click();
      await expect(m.getByTestId("provider-inquiry").first()).toHaveAttribute("data-status", "answered");
      await c.goto("/me/inquiries"); await expect(c.getByText("네, 진행합니다.")).toBeVisible(); await look(c, "고객-09-문의답변");
    });
    await test.step("예약: 같은 날 두 명이 요청 → 한 명 수락 → 다른 요청은 자동 거절", async () => {
      for (const p of [c, b]) {
        await p.goto(`/products/${made.slug}`); await p.waitForLoadState("networkidle"); await p.locator(`[data-testid=reservation-day][data-day="${day}"]`).click();
        if (p === c) await look(p, "고객-10-예약신청");
        await p.getByTestId("reservation-submit").click(); await p.waitForURL(/requested=1/);
      }
      await look(c, "고객-11-예약요청됨");
      await m.goto("/provider/reservations?tab=requests"); await look(m, "메이트-2-받은요청");
      await m.getByTestId("reservation-accept-form").first().getByRole("button", { name: "수락" }).click();
      const states = async () => (await db.from("product_reservations").select("status").eq("product_id", product)).data!.map((r) => r.status).sort();
      await expect.poll(states, { timeout: 20_000 }).toEqual(["accepted", "declined"]);
    });
    await test.step("확정 뒤 화면과 나머지 메이트 화면", async () => {
      await c.goto("/me/reservations"); await b.goto("/me/reservations");
      const won = (await c.locator("[data-testid=my-reservation]").first().getAttribute("data-status")) === "accepted" ? c : b;
      await expect(won.locator("[data-testid=my-reservation]").first()).toHaveAttribute("data-status", "accepted"); await look(won, "고객-12-예약확정");
      for (const [n, u] of [["13-내정보", "/me"], ["14-알림", "/me/notifications"], ["15-찜", "/me/favorites"]]) await look(c, `고객-${n}`, u);
      await m.goto("/provider/products"); await m.getByRole("button", { name: "상품 만들기" }).first().click(); await m.waitForURL(/\/provider\/products\/[0-9a-f-]{36}/); await look(m, "메이트-6-새상품");
      for (const [n, u] of [["3-홈", "/provider"], ["4-예약", "/provider/reservations"], ["5-상품", "/provider/products"], ["7-일정", "/provider/schedule"], ["8-성과", "/provider/performance"]]) await look(m, `메이트-${n}`, u);
    });
    await test.step("권한: 고객은 메이트·관리자 화면에 들어갈 수 없다", async () => {
      const r = await c.goto("/admin"); expect(r!.status() === 403 || !new URL(c.url()).pathname.startsWith("/admin")).toBe(true);
      const { data } = await one.client.from("product_reservations").select("customer_id"); expect((data ?? []).every((x) => x.customer_id === one.id)).toBe(true);
    });
  } finally {
    if (product) await db.from("products").update({ status: "archived" }).eq("id", product);
    await revokeRoleDirect(admin.id, "admin");
  }
  console.log(`브라우저가 접속한 곳: ${[...hosts].sort().join(", ")}`);
  const allowed = [new URL(testEnv.appUrl).hostname, new URL(testEnv.supabaseUrl).hostname];
  expect([...hosts].filter((h) => h.endsWith("roundi.kr") || (h.includes("supabase") && !allowed.includes(h))), "운영 주소에 접속하지 않아야 한다").toEqual([]);
  expect(problems).toEqual([]);
});
