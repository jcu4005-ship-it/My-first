import type { Browser, Page } from "@playwright/test";

import { expect, newContext, test } from "./fixtures";

import { requireTestEnv } from "../support/env";
import { PASSWORD, createMember, dbQuery } from "../support/fixtures";

test.beforeAll(requireTestEnv);
test.setTimeout(120_000);

// 1x1 PNG
const PNG = { name: "photo.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") };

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

test("사업자 상품: 만들기 → 임시 저장 → 사진 → 심사 요청 → 취소", async ({ browser }) => {
  const member = await createMember("prod");
  const number = String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
  await dbQuery("insert into public.provider_profiles (user_id, category_slug, display_name) values ($1, 'emcee', '상품 시험 사회자')", [member.id]);
  await dbQuery(
    `insert into public.provider_business (user_id, business_type, business_number, legal_name, representative_name, business_address, business_region, business_item, document_path, verified_by)
     values ($1, 'individual', $2, '시험상회', '대표', '서울특별시 강남구 1', '서울', '서비스업', $3, $1)`,
    [member.id, number, `${member.id}/biz.pdf`],
  );

  const page = await loginPage(browser, member.email);
  await page.goto("/provider/products");
  await expect(page.getByTestId("provider-products-empty")).toBeVisible();
  await page.getByRole("button", { name: "상품 만들기" }).click();
  await page.waitForURL(/\/provider\/products\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("product-form")).toBeVisible();

  // 필수 항목 없이 심사 요청 → 막힌다
  await page.getByTestId("product-submit").click();
  await expect(page.getByTestId("form-error")).toContainText("확인해 주세요");
  await expect(page.getByTestId("photo-rule")).toContainText("1장 이상"); // 사진이 있어야 심사를 요청할 수 있다 (Q7)
  await expect(page.getByText("사진을 1장 이상 올려 주세요.")).toBeVisible();

  await page.locator("#title").fill("따뜻한 웨딩 사회");
  await page.locator("#summary").fill("하객 눈높이에 맞춘 진행");
  await page.locator("#description").fill("결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다. 사전 미팅 1회 포함.");
  await page.getByTestId("product-event-checks").getByText("웨딩", { exact: true }).click();
  await page.locator("#regions").fill("서울, 경기");
  await page.locator("#startingPrice").fill("300000");
  await page.locator("#inclusions").fill("사전 미팅 1회\n큐시트 작성");
  await page.locator("#cancellationPolicy").fill("행사 7일 전까지 무료 취소, 이후 협의");
  await page.getByTestId("product-option-add").click();
  await page.locator("#optionName_0").fill("리허설 추가");
  await page.locator("#optionPrice_0").fill("50000");
  await page.getByTestId("product-photos-input").setInputFiles(PNG);
  await expect(page.getByTestId("product-photo-item")).toHaveCount(1, { timeout: 20_000 });

  await page.getByTestId("product-save").click();
  await expect(page.getByTestId("form-success")).toContainText("임시 저장했습니다");

  // 새로고침해도 저장된 내용이 그대로
  await page.reload();
  await expect(page.locator("#title")).toHaveValue("따뜻한 웨딩 사회");
  await expect(page.locator("#startingPrice")).toHaveValue("300000");
  await expect(page.locator("#optionName_0")).toHaveValue("리허설 추가");
  await expect(page.getByTestId("product-photo-item")).toHaveCount(1);

  // 심사 요청 → 심사 대기, 편집 폼은 사라진다
  await page.getByTestId("product-submit").click();
  // 요청이 끝나면 편집 폼이 사라지고 "심사 대기 중" 화면으로 바뀐다 (폼 안의 성공 문구는 함께 사라진다)
  await expect(page.getByTestId("product-submitted")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("product-submitted")).toBeVisible();
  await expect(page.getByTestId("product-form")).toHaveCount(0);
  const [{ status }] = await dbQuery<{ status: string }>("select status from public.product_versions where product_id = (select id from public.products where provider_id = $1)", [member.id]);
  expect(status).toBe("submitted");

  // 요청 취소 → 다시 편집 가능
  await page.getByTestId("product-withdraw-form").getByRole("button", { name: "심사 요청 취소" }).click();
  await expect(page.getByTestId("product-form")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("product-form")).toBeVisible();

  // 목록에 보인다
  await page.goto("/provider/products");
  await expect(page.getByTestId("provider-product-item")).toHaveCount(1);
  await expect(page.getByTestId("provider-product-item")).toContainText("작성 중");
});
