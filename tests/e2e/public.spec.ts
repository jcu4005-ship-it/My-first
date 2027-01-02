import { expect, newContext, test } from "./fixtures";

import { requireTestEnv } from "../support/env";

test.beforeAll(requireTestEnv);

test("행사 홈 맨 위: 대표 문구 한 줄로 무엇을 하는 곳인지 알려 주고 프로그램이 이어 보이며, 머리글 로고 O는 의자다", async ({ page }) => {
  await page.goto("/events/wedding");
  // 대표 문구(2026-12 대표 확정)가 있고, 예전 첫 화면 문구는 그대로 없어야 함: 첫 화면(스크롤 전 영역)에 보이는 모든 글자를 모아 확인 (바닥글의 소개 문장은 첫 화면이 아님)
  const topTexts = await page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      const text = n.textContent?.trim();
      if (!el || !text || el.closest("script,style,noscript")) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 1 && r.height > 1 && r.top < window.innerHeight && r.bottom > 0) out.push(text);
    }
    return out.join(" | ");
  });
  await expect(page.getByTestId("home-title")).toHaveText("누구를 찾으세요?");
  for (const t of ["세계를", "만나는 자리", "a seat at the table", "큐레이팅", "Issue 0"]) expect(topTexts, t).not.toContain(t);
  await expect(page.getByTestId("site-logo").getByTestId("header-wordmark")).toBeVisible();
  await expect(page.getByTestId("header-wordmark").filter({ visible: true })).toHaveCount(1); // 머리글 로고뿐 (큰 제호 없음)
  const first = page.getByTestId("event-service").first(); // 직군 목록이 첫 화면 안에서 시작함
  await expect(first).toBeVisible();
  const box = await first.boundingBox();
  expect(box!.y).toBeLessThan((page.viewportSize()?.height ?? 720) * 0.8);
});

test("개인정보 처리방침: 바닥글·가입 화면에서 연결, 초안 표시, 보호 장치 안내", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByTestId("privacy-summary")).toContainText("수집 항목");
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "개인정보 처리방침" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  const policy = page.getByTestId("privacy-policy");
  await expect(policy.getByRole("heading", { level: 1 })).toHaveText("개인정보 처리방침");
  await expect(policy.getByTestId("privacy-draft-note")).toContainText("초안");
  await expect(policy).toContainText("촬영 위치(GPS)");
});

test("화면을 옮겨도 글자가 보인다: 홈(네이비)에서 약관(밝은 화면)으로 이동해도 바탕·글자 대비 4.5 이상 (이전 화면이 숨겨져 남아도)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "이용약관" }).click();
  await expect(page).toHaveURL(/\/terms$/);
  const ratio = await page.evaluate(() => {
    const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const h1 = document.querySelector("main h1:not([hidden])") as HTMLElement;
    const text = rgb(getComputedStyle(h1).color);
    const bg = rgb(getComputedStyle(document.body).backgroundColor);
    const [a, b] = [lum(text), lum(bg)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(4.5);
});

test("상태 확인 주소(/api/health): 데이터베이스 응답 여부를 알려 주고 비밀 값은 담지 않는다", async ({ page }) => {
  await page.goto("/api/health");
  const body = JSON.parse(await page.locator("body").innerText());
  expect(body.status).toBe("ok");
  expect(body.database).toBe("ok"); // 연결된 데이터베이스가 응답함 (끊기면 503 + degraded)
  expect(JSON.stringify(body)).not.toMatch(/sb_secret|service_role|eyJ/);
});

test("사업자 정보·정책 링크: 모든 공개 화면 바닥글(홈·로그인·가입·고객센터)에 약관·개인정보·환불 링크와 사업자 정보 자리, 입력 전에는 '신고 준비 중' 표시", async ({ page }) => {
  for (const url of ["/", "/login", "/signup", "/help", "/about"]) {
    await page.goto(url);
    const footer = page.getByRole("contentinfo").filter({ visible: true });
    for (const name of ["이용약관", "개인정보 처리방침", "취소·환불 정책"]) {
      await expect(footer.getByRole("link", { name, exact: true })).toBeVisible();
    }
    const info = footer.getByTestId("footer-business-info");
    await expect(info).toBeHidden(); // 접어 두고, 한 번 누르면 모두 보인다
    await footer.getByText("사업자 정보 보기").click();
    await expect(info).toBeVisible();
    await expect(info).toContainText("상호");
    await expect(info).toContainText("사업자등록번호");
    await expect(info).toContainText("통신판매업 신고번호");
    await expect(info).toContainText("개인정보 보호책임자");
    await expect(info).toContainText("평일 10:00~18:00");
    // 아직 전달받지 않은 정보는 지어내지 않고 입력 필요로 표시
    await expect(info).toContainText("신고 준비 중"); // 신고번호를 받기 전 (I10)
    await expect(info).not.toContainText("대괄호");
  }
});

test("약관·방침 문서 구조: 개정일·시행일·버전 표시(확정 전에는 임의 날짜 없음), 법률 검토 필요 표시, 개인정보 외부 서비스 표", async ({ page }) => {
  for (const [url, id] of [["/terms", "terms"], ["/privacy", "privacy-policy"], ["/refund", "refund-policy"]] as const) {
    await page.goto(url);
    const doc = page.getByTestId(id);
    const meta = doc.getByTestId("legal-meta");
    await expect(meta).toContainText("개정일");
    await expect(meta).toContainText("시행일");
    await expect(meta).toContainText("draft-");
    await expect(meta.getByTestId("legal-revised")).toContainText("확정 후 표시");
    await expect(meta.getByTestId("legal-effective")).toContainText("확정 후 표시");
    await expect(doc.getByTestId("review-note").first()).toContainText("법률 검토 필요");
  }
  await page.goto("/terms");
  await expect(page.getByTestId("terms").getByTestId("business-info")).toContainText("통신판매 관련 고지");
  await page.goto("/privacy");
  const services = page.getByTestId("privacy-services");
  for (const name of ["Supabase", "Vercel", "결제대행사", "카카오톡"]) await expect(services).toContainText(name);
  await expect(page.getByTestId("privacy-officer")).toContainText("주찬욱");
  await page.goto("/refund");
  await expect(page.getByTestId("refund-policy")).toContainText("메이트가 상품마다 정해");
});

test("가입 화면: 필수 약관 동의 칸마다 약관·방침 보기 링크", async ({ page }) => {
  await page.goto("/signup");
  const consents = page.getByRole("group", { name: "약관 동의" });
  await expect(consents.getByRole("link", { name: "보기" })).toHaveCount(2);
  await expect(consents.getByRole("link", { name: "보기" }).first()).toHaveAttribute("href", "/terms");
  await expect(consents.getByRole("link", { name: "보기" }).nth(1)).toHaveAttribute("href", "/privacy");
});

test("약관·환불 정책: 바닥글에서 연결, 초안 표시, 웨딩·행사 취소·환불 안내", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "이용약관" }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByTestId("terms-draft-note")).toContainText("초안");
  await expect(page.getByTestId("business-info")).toContainText("신고 준비 중");
  await page.getByRole("contentinfo").getByRole("link", { name: "취소·환불 정책" }).click();
  await expect(page).toHaveURL(/\/refund$/);
  await expect(page.getByTestId("refund-policy")).toContainText("취소·변경 정책");
});

test("로고 규칙(대표 지시): 머리글의 ROUNDI 글자 O는 시그니처 의자 모양 (일반 글자 O 금지)", async ({ page }) => {
  for (const url of ["/products", "/help", "/plan"]) {
    await page.goto(url);
    const logo = page.getByTestId("site-logo").filter({ visible: true }).first().getByTestId("header-wordmark");
    await expect(logo).toBeVisible();
    // 의자 심볼이 O 자리에 들어간 제호는 선이 글자(R·U·N·D·I) 외에 의자 조각을 함께 그린다 → path 개수로 확인
    expect(await logo.locator("path").count()).toBeGreaterThan(10);
  }
});

// 좁은 휴대폰(320px)에서 가로 스크롤이 생기지 않아야 함 — 보이지 않는 글자·긴 선택지가 칸을 밀어내는 문제 재발 방지
test("320px 폰: 주요 공개 화면에 가로 넘침이 없다", async ({ browser }) => {
  const ctx = await newContext(browser, { viewport: { width: 320, height: 700 } });
  const page = await ctx.newPage();
  for (const path of ["/", "/events/wedding", "/providers?category=photographer", "/products", "/plan", "/provider/apply", "/login", "/signup", "/help", "/terms", "/privacy", "/refund"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `${path} 가로 넘침(px)`).toBeLessThanOrEqual(0);
  }
  await ctx.close();
});

// 접근성 자동 점검(axe): 이름 없는 버튼·링크, 라벨 없는 입력, 대비 부족, 키보드로 못 가는 스크롤 영역 등이 다시 생기지 않도록
test("접근성(axe): 주요 공개 화면에 심각한 위반이 없다", async ({ browser }) => {
  const axeSrc = (await import("node:fs")).readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
  // 홈의 프로그램 슬라이더가 2초마다 서서히 바뀌어, 바뀌는 중간 순간의 반투명 글자가 "대비 부족"으로 잘못 잡힘 → 모션 줄이기(슬라이더 정지)로 안정적으로 검사
  const ctx = await newContext(browser, { viewport: { width: 390, height: 800 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  for (const path of ["/", "/events/wedding", "/providers?category=photographer", "/products", "/plan", "/provider/apply", "/login", "/signup", "/privacy", "/terms", "/refund"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    await page.evaluate(axeSrc);
    const violations = await page.evaluate(async () => {
      // @ts-expect-error axe는 위에서 주입됨
      const res = await axe.run({ exclude: [['[aria-hidden="true"]']] }, { runOnly: ["wcag2a", "wcag2aa"] });
      return res.violations.map((v: { id: string; nodes: unknown[] }) => `${v.id}(${v.nodes.length})`);
    });
    expect(violations, `${path} 접근성 위반`).toEqual([]);
  }
  await ctx.close();
});

test("가입 마무리 화면은 로그인 없이는 열 수 없고, 카카오 버튼은 설정 전에는 보이지 않는다", async ({ page }) => {
  await page.goto("/signup/complete");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/login");
  await expect(page.getByTestId("kakao-login")).toHaveCount(0);
  await expect(page.getByTestId("naver-login")).toHaveCount(0);
});

test("상품 검색: 직군 이름·비슷한 말·지역을 알아듣는다", async ({ page }) => {
  for (const [q, read] of [["사회자", "사회자"], ["MC", "사회자"], ["서울 축가", "서울 축가·연주"]] as const) {
    await page.goto(`/products?q=${encodeURIComponent(q)}`);
    await expect(page.getByTestId("search-read-as")).toContainText(read);
    await expect(page.getByTestId("product-search-input")).toHaveValue(q);
  }
  await page.goto(`/products?q=${encodeURIComponent("없는말")}`);
  await expect(page.getByTestId("search-read-as")).toHaveCount(0);
  await expect(page.getByTestId("empty-state")).toContainText('"없는말" 검색 결과가 없습니다');
});

test("메일 다시 받기: 가입 여부를 드러내지 않고, 1분 안에는 다시 보내지 않는다", async ({ page }) => {
  await page.goto("/auth/callback?flow=recovery&code=invalid-code");
  const form = page.getByTestId("resend-mail");
  await form.getByLabel("이메일").fill(`nobody-${Date.now()}@example.com`);
  await form.getByRole("button", { name: "메일 다시 받기" }).click();
  await expect(form.getByTestId("form-success")).toContainText("메일이 필요한 주소라면");
  await expect(form.getByRole("button")).toBeDisabled();
  await page.goto("/check-email?type=signup"); // 새로 열어도 서버가 막는다
  await form.getByLabel("이메일").fill(`nobody-${Date.now()}@example.com`);
  await form.getByRole("button", { name: "메일 다시 받기" }).click();
  await expect(form.getByTestId("form-error")).toContainText("1분 뒤에");
});
