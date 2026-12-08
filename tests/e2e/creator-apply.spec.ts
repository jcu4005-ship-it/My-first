import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { localOnly, requireTestEnv } from "../support/env";
import { PASSWORD, adminApi, createMember, dbQuery, grantRoleDirect, revokeRoleDirect } from "../support/fixtures";
import { totp } from "../support/totp";

test.beforeAll(requireTestEnv);
test.setTimeout(180_000);

// 시험으로 접수된 지원은 끝나면 지움 (스테이징에 시험 지원이 쌓이지 않게)
let createdName = "";
test.afterEach(async () => {
  if (createdName) await adminApi().from("creator_applications").delete().like("name", `${createdName}%`);
});

async function loginPage(browser: Browser, email: string): Promise<Page> {
  const page = await (await newContext(browser)).newPage();
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  return page;
}

test("메이트 지원 입구: 비로그인은 가입·로그인 안내, 로그인 회원은 지원서로 / 예전 접수 기록은 관리자만 열람·상태 변경·인터뷰 메모, 연락처는 사유를 적어야 보임", async ({ browser }) => {
  const stamp = `${Date.now() % 1000000}`.padStart(6, "0");
  const phone = `010-${stamp.slice(0, 4)}-${stamp.slice(2, 6)}`;
  const name = `지원자${stamp}`;
  createdName = name;

  // 1. 비로그인 방문자: 안내 + 가입/로그인 후 지원 (공개 지원서 칸은 없음)
  const guest = await (await newContext(browser)).newPage();
  await guest.goto("/apply");
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText("당신의 가능성을 발견합니다.");
  await expect(guest.getByTestId("creator-apply-form")).toHaveCount(0);
  const entry = guest.getByTestId("apply-entry");
  await expect(entry.getByTestId("apply-signup")).toHaveAttribute("href", /\/signup\?next=%2Fbecome-a-host%2Fapply/);
  await expect(entry.getByTestId("apply-login")).toHaveAttribute("href", /\/login\?next=%2Fbecome-a-host%2Fapply/);

  // 2. 예전에 /apply 로 접수된 지원은 관리자 화면에서 계속 볼 수 있다 (기록 보존) — 접수는 DB 함수로 대신 넣음
  const { error: seedError } = await adminApi().rpc("submit_creator_application", {
    p_name: name, p_field: "art_culture", p_strength: "골목의 오래된 가게를 사진으로 잘 남겨요",
    p_experience: "동네 사진 모임을 2년 동안 운영했어요", p_motivation: "내 경험을 사람들과 나누고 싶어요",
    p_phone: phone, p_link: "https://example.com/portfolio", p_wish: null, p_consent: true,
  });
  expect(seedError).toBeNull();

  // 3. 일반 회원은 관리자 화면에 못 들어가고, 지원 정보도 못 본다 (로컬에서는 DB로도 확인)
  const member = await createMember("capm");
  const mp = await loginPage(browser, member.email);
  await mp.goto("/apply");
  await expect(mp).toHaveURL(/\/become-a-host\/apply/); // 로그인한 회원은 바로 메이트 지원서로
  const res = await mp.goto("/admin/creators");
  expect(res?.status()).toBe(403);
  const { data: leaked } = await member.client.from("creator_applications").select("id");
  expect(leaked ?? []).toHaveLength(0);
  if (localOnly()) {
    const rows = await dbQuery<{ n: string }>("select count(*)::text as n from public.creator_applications where name = $1", [name]);
    expect(rows[0].n).toBe("1"); // 실제로 저장됨, 중복은 저장 안 됨
  }

  // 4. 관리자(2단계 인증): 목록 → 상세 → 연락처(사유 필요) → 상태 변경 → 메모
  const adminUser = await createMember("capa");
  await grantRoleDirect(adminUser.id, "admin");
  try {
    const admin = await loginPage(browser, adminUser.email);
    await admin.goto("/admin/creators");
    await expect(admin).toHaveURL(/\/admin\/mfa/);
    await admin.waitForLoadState("networkidle");
    const secret = (await admin.getByTestId("mfa-secret").textContent())!.trim();
    await admin.getByLabel(/6자리 코드/).fill(totp(secret));
    await admin.getByRole("button", { name: "확인" }).click();
    await expect(admin).toHaveURL(/\/admin\/creators$/, { timeout: 15_000 });
    await admin.waitForLoadState("networkidle");

    const row = admin.locator(`[data-testid=creator-row][data-name="${name}"]`);
    await expect(row).toContainText("신규 지원");
    await row.click();
    const detail = admin.getByTestId("creator-detail");
    await expect(detail).toHaveAttribute("data-status", "new");
    await expect(detail).toContainText("골목의 오래된 가게를 사진으로 잘 남겨요");
    await expect(detail).toContainText("https://example.com/portfolio");
    await expect(detail).toContainText("예술·문화·창작");

    const contact = detail.getByTestId("creator-contact");
    await expect(contact.getByTestId("creator-contact-value")).toContainText("****");
    await contact.getByRole("button", { name: "휴대폰 번호 보기" }).click();
    await expect(contact.getByRole("alert")).toContainText("5자 이상");
    await contact.getByRole("textbox").fill("전화 인터뷰 일정 안내");
    await contact.getByRole("button", { name: "휴대폰 번호 보기" }).click();
    await expect(contact.getByTestId("creator-contact-value")).toHaveText(phone.replace(/-/g, ""));

    await detail.getByTestId("creator-status-form").getByLabel("지원 상태").selectOption("interview_scheduled");
    await detail.getByTestId("creator-status-form").getByRole("button", { name: "상태 저장" }).click();
    await expect(detail.getByTestId("creator-status-form")).toContainText("상태를 바꿨어요");
    await admin.reload();
    await expect(admin.getByTestId("creator-detail")).toHaveAttribute("data-status", "interview_scheduled");

    await admin.getByTestId("creator-note-form").getByLabel("인터뷰 메모 내용").fill("전화 인터뷰: 골목 이야기를 할 때 눈이 반짝였다.");
    await admin.getByTestId("creator-note-form").getByRole("button", { name: "메모 저장" }).click();
    await expect(admin.getByTestId("creator-notes")).toContainText("골목 이야기를 할 때 눈이 반짝였다", { timeout: 10_000 });

    // 목록에서도 새 상태로 보인다
    await admin.goto("/admin/creators?tab=interview_scheduled");
    await expect(admin.locator(`[data-testid=creator-row][data-name="${name}"]`)).toContainText("전화 인터뷰 예정");
  } finally {
    await revokeRoleDirect(adminUser.id, "admin");
  }
});
