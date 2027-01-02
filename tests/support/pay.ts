import { expect, type Page } from "@playwright/test";

/** 내 예약에서 결제 대기 예약을 테스트 결제로 확정한다 (메이트가 수락한 뒤에만 버튼이 있다) */
export async function payFirst(page: Page) {
  await page.goto("/me/reservations");
  await page.getByTestId("pay-link").first().click();
  await expect(page.getByTestId("pay-test-notice")).toContainText("실제 돈이 빠져나가지 않습니다");
  await page.waitForLoadState("networkidle");
  await page.getByLabel(/정책을 확인했고 동의/).check();
  await page.getByTestId("pay-submit").click();
  await page.waitForURL(/paid=1/);
}
