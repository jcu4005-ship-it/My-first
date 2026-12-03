import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, grantRoleDirect, makeApprovedHost, revokeRoleDirect } from "../support/fixtures";
import { totp } from "../support/totp";

test.beforeAll(requireTestEnv);

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

test("참가자: 로그인하면 마이 페이지, 참가자용 머리글·하단 탭만 보이고 호스트·관리자 틀은 없다", async ({ page }) => {
  const p = await createMember("e2erolep");
  await login(page, p.email);
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.getByTestId("host-header")).toHaveCount(0);
  await expect(page.getByTestId("admin-shell")).toHaveCount(0);
  await expect(page.getByTestId("nav-host")).toHaveCount(0);
  await expect(page.getByTestId("nav-admin")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "주요 메뉴" })).toBeVisible();
  // 참가자에게는 "크리에이터 지원" 안내가 보인다
  await expect(page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: "크리에이터 지원" })).toBeVisible();
});

test("호스트: 로그인하면 호스트 공간, 호스트 전용 머리글·메뉴·하단 탭(참가자 메뉴와 다름), 참가자 화면으로 오갈 수 있다", async ({ page }) => {
  const h = await createMember("e2eroleh");
  await makeApprovedHost(h.id, "역할 테스트 호스트");
  try {
    await login(page, h.email);
    await expect(page).toHaveURL(/\/host$/);
    await expect(page.getByTestId("host-home")).toBeVisible();
    const header = page.getByTestId("host-header");
    await expect(header).toBeVisible();
    // 호스트 업무 메뉴: 참가자용 "둘러보기"·"내 자리"는 이 틀에 없다
    const nav = page.getByTestId("host-nav");
    for (const name of ["대시보드", "새 프로그램", "콘텐츠", "받은 후기", "정산", "프로필"]) {
      await expect(nav.getByRole("link", { name })).toBeVisible();
    }
    await expect(header.getByRole("link", { name: "둘러보기" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "주요 메뉴 (모바일)" })).toHaveCount(0);
    // 호스트 화면 이동 시에도 같은 틀 유지
    await nav.getByRole("link", { name: "정산" }).click();
    await expect(page).toHaveURL(/\/host\/settlements$/);
    await expect(page.getByTestId("host-header")).toBeVisible();
    // 참가자 화면: 참가자용 머리글에는 호스트 공간으로 돌아가는 링크가 있다
    await page.getByTestId("host-to-consumer").click();
    await expect(page).toHaveURL(/\/$/);
    // 부드러운 화면 전환에서는 이전 화면이 숨겨진 채 남아 있으므로 "보이는 것"만 확인
    await expect(page.getByTestId("host-header").filter({ visible: true })).toHaveCount(0);
    await expect(page.getByTestId("nav-host").filter({ visible: true })).toBeVisible();
    // 호스트라도 관리자 화면은 막힌다
    const res = await page.goto("/admin");
    expect(res?.status()).toBe(403);
  } finally {
    await revokeRoleDirect(h.id, "host");
  }
});

test("호스트(휴대폰): 호스트 전용 하단 탭 5개", async ({ page }) => {
  const h = await createMember("e2eroleht");
  await makeApprovedHost(h.id, "역할 테스트 호스트2");
  try {
    await page.setViewportSize({ width: 390, height: 800 });
    await login(page, h.email);
    await expect(page).toHaveURL(/\/host$/);
    const tabs = page.getByTestId("host-tabbar");
    await expect(tabs).toBeVisible();
    await expect(tabs.getByRole("link")).toHaveCount(5);
    await expect(page.getByRole("navigation", { name: "주요 메뉴 (모바일)" })).toHaveCount(0);
    // 가로 넘침 없음
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  } finally {
    await revokeRoleDirect(h.id, "host");
  }
});

test("관리자: 로그인하면 2단계 인증을 거쳐 운영 대시보드, 참가자 하단 탭 없이 업무별 메뉴", async ({ page }) => {
  const a = await createMember("e2eroleadm");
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
    await expect(page.getByTestId("host-header")).toHaveCount(0);
    await expect(page.locator("[data-tabbar]")).toHaveCount(0);
    const nav = page.getByTestId("admin-nav");
    for (const name of ["대시보드", "프로그램 심사", "호스트 심사", "신청·결제 현황", "정산", "회원", "문의함", "감사 기록"]) {
      await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await nav.getByRole("link", { name: "정산", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/settlements$/);
    await expect(nav.getByRole("link", { name: "정산", exact: true })).toHaveAttribute("aria-current", "page");
    // 휴대폰에서는 옆으로 넘기는 메뉴, 가로 넘침 없음
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/admin");
    await expect(page.getByTestId("admin-nav-mobile")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  } finally {
    await revokeRoleDirect(a.id, "admin");
  }
});
