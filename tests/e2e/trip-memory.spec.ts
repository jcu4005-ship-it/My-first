import { expect, newContext, test } from "./fixtures";

/* 한 번 고른 날짜와 지역은 뒤로 가거나 아래 메뉴를 눌러도 남는다 (받은함 7차 L1) */
const DAY = `${new Date().getFullYear() + 1}-05-22`.replace(/^\d+/, (y) => (Date.parse(`${y}-05-22`) - Date.now() > 360 * 864e5 ? String(Number(y) - 1) : y));
const phone = { viewport: { width: 390, height: 844 } };
type Page = import("@playwright/test").Page;
const trip = (page: Page) => { const q = new URL(page.url()).searchParams; return [q.get("day"), q.get("region")]; };
const home = async (page: Page) => { await expect(page.getByTestId("home-trip-day-text")).toContainText("5월 22일"); await expect(page.getByTestId("home-trip-region-text")).toHaveText("서울"); };
async function choose(page: Page) {
  await page.goto("/events/wedding");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("home-trip-day").fill(DAY);
  await expect(page.getByTestId("home-trip-day-text")).toContainText("5월 22일");
  await page.getByTestId("home-trip-region").selectOption("서울");
  await home(page);
}
const tab = (page: Page, name: string) => page.locator("[data-tabbar]").getByRole("link", { name, exact: true });

test("홈에서 고른 날짜와 지역이 직군, 뒤로, 아래 메뉴, 돋보기에서 그대로다", async ({ browser }) => {
  const page = await (await newContext(browser, phone)).newPage();
  await choose(page);
  await page.getByTestId("event-service").filter({ hasText: "사진작가" }).first().click();
  await expect(page.getByTestId("filter-day")).toContainText("5월 22일");
  await page.getByTestId("back-link").click();
  await expect(page).toHaveURL(/\/events\/wedding\?/);
  await home(page);
  await tab(page, "메이트").click();
  await expect(page.getByTestId("filter-day")).toContainText("5월 22일");
  await expect(page.getByTestId("filter-region")).toHaveText("서울");
  await tab(page, "예산 구성").click();
  await expect(page.locator("#plan-day")).toHaveValue(DAY); // 예식장을 정했는지부터 묻는 시작 화면에 채워져 있다
  await expect(page.locator("#plan-region")).toHaveValue("서울");
  await page.getByLabel("아직 못 정했습니다").check();
  await page.getByTestId("plan-submit").click();
  await expect(page.getByTestId("plan-when")).toContainText("5월 22일");
  await tab(page, "홈").click();
  await page.getByTestId("home-events").getByRole("link").first().click();
  await home(page);
  await page.getByRole("link", { name: "상품 검색" }).click();
  await expect(page.getByTestId("filter-region")).toHaveText("서울");
  await page.goto("/providers"); // 조건 없는 주소로 바로 와도 채운다
  await expect.poll(() => trip(page)).toEqual([DAY, "서울"]);
  await page.goto("/providers?region=부산"); // 주소에 값이 있으면 주소가 먼저다
  await expect(page.getByTestId("filter-region")).toHaveText("부산");
  await expect(page.getByTestId("filter-day")).toHaveText("날짜");
});

test("전국과 날짜 지우기를 누르면 기억도 지우고, 지난 날짜는 버린다", async ({ browser }) => {
  const page = await (await newContext(browser, phone)).newPage();
  await choose(page);
  await tab(page, "메이트").click();
  await expect(page.getByTestId("filter-region")).toHaveText("서울");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("filter-region").click();
  await page.getByTestId("filter-region-sheet").getByRole("link", { name: "전국" }).click();
  await expect(page.getByTestId("filter-region")).toHaveText("지역");
  await page.getByTestId("filter-day").click();
  await page.getByRole("link", { name: "날짜 지우기" }).click();
  await expect(page.getByTestId("filter-day")).toHaveText("날짜");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("trip"))).toBeNull();
  await tab(page, "예산 구성").click();
  await expect(page.locator("#plan-day")).toHaveValue("");
  await page.evaluate(() => localStorage.setItem("trip", JSON.stringify({ day: "2020-01-01", region: "없는 곳" })));
  await page.goto("/providers");
  await page.waitForLoadState("networkidle");
  expect(trip(page)).toEqual([null, null]);
});

test("저장이 막힌 기기에서도 고르고 뒤로 갈 수 있다", async ({ browser }) => {
  const context = await newContext(browser, phone);
  await context.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }); });
  const page = await context.newPage(), errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await choose(page);
  await page.getByTestId("event-service").filter({ hasText: "사진작가" }).first().click();
  await expect(page.getByTestId("filter-day")).toContainText("5월 22일");
  await page.getByTestId("back-link").click();
  await home(page);
  expect(errors).toEqual([]);
});
