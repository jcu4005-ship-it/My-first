import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, grantRoleDirect, revokeRoleDirect } from "../support/fixtures";
import { totp } from "../support/totp";

test.beforeAll(requireTestEnv);

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

test("고객: 로그인하면 마이 페이지, 고객용 머리글만 보이고 관리자 틀은 없다", async ({ page }) => {
  const p = await createMember("e2erolep");
  await login(page, p.email);
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.getByTestId("admin-shell")).toHaveCount(0);
  await expect(page.getByTestId("nav-admin")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "주요 메뉴" })).toBeVisible();
  // 고객에게는 "메이트 입점" 안내가 보인다
  await expect(page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: "입점 안내 보기" })).toBeVisible();
});

test("관리자: 로그인하면 2단계 인증을 거쳐 운영 대시보드, 참가자 하단 탭 없이 업무별 메뉴", async ({ page }) => {
  const a = await createMember("e2eradm");
  await grantRoleDirect(a.id, "admin");
  try {
    await login(page, a.email);
    await expect(page).toHaveURL(/\/admin\/mfa/);
    await page.waitForLoadState("networkidle");
    const secret = (await page.getByTestId("mfa-secret").textContent())!.trim();
    await page.getByLabel(/6자리 코드/).fill(totp(secret));
    await page.getByRole("button", { name: "확인" }).click();
    await expect(page).toHaveURL(/\/admin$/, { timeout: 15_000 });
    await expect(page.getByTestId("admin-dashboard")).toBeVisible();
    await expect(page.getByTestId("admin-shell")).toBeVisible();
    await expect(page.locator("[data-tabbar]")).toHaveCount(0);
    const nav = page.getByTestId("admin-nav");
    for (const name of ["대시보드", "메이트 입점 심사", "상품 심사", "예약 조회", "회원", "문의함", "감사 기록"]) {
      await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await nav.getByRole("link", { name: "상품 심사", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/products$/);
    await expect(nav.getByRole("link", { name: "상품 심사", exact: true })).toHaveAttribute("aria-current", "page");
    // 휴대폰에서는 "메뉴" 버튼으로 연다, 가로 넘침 없음
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/admin");
    await expect(page.getByTestId("admin-nav-mobile")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  } finally {
    await revokeRoleDirect(a.id, "admin");
  }
});
