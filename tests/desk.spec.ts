import { test, expect } from "@playwright/test";
test("assign, revise, approve, export and restore", async ({ page }) => {
  await page.goto("/");
  await page.locator(".taskbar .primary").click();
  await page.locator("textarea").fill("시장 비교");
  await page.getByText("업무 배정", { exact: true }).click();
  await page.locator("#review").click();
  await expect(page.locator("#review span")).toHaveText("1", { timeout: 8500 });
  await page.getByRole("button", { name: "수정 요청" }).click();
  await page.locator("textarea").fill("비용도 비교");
  await page.getByText("수정 보내기").click();
  await page
    .getByRole("button", { name: "승인", exact: true })
    .click({ timeout: 9000 });
  await expect(page.locator("#workspace")).toContainText("비용도 비교");
  const downloading = page.waitForEvent("download");
  await page.getByText("결과 다운로드").click();
  expect((await downloading).suggestedFilename()).toMatch(/\.txt$/);
  await page.reload();
  await page.locator("#stats").click();
  await expect(page.locator(".metrics b").first()).toHaveText("2건");
  await expect(page.locator("#workspace")).toContainText("모의 응답 2건");
  await page.locator("#review").click();
  await expect(page.locator("#workspace")).toContainText("승인 완료");
});
test("schedule and cancel", async ({ page }) => {
  await page.goto("/");
  await page.locator(".taskbar .primary").click();
  await page.locator("textarea").fill("예약 테스트");
  await page.locator("[type=datetime-local]").fill("2099-01-01T08:00");
  await page.getByText("업무 배정", { exact: true }).click();
  await page.getByText("예약 취소", { exact: true }).click();
  await expect(page.locator("#workspace")).not.toContainText("예약 테스트");
});

test("scheduled delivery and rejection on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-13T03:00:00Z"));
  await page.goto("/");
  await page.locator("#drawer").click();
  await page.locator(".taskbar .primary").click();
  await page.locator("textarea").fill("예약 보고서");
  await page.locator("[type=datetime-local]").fill("2026-12-14T12:00");
  await page.getByText("업무 배정", { exact: true }).click();
  await expect(page.locator("#workspace")).toContainText("예약 취소");
  await page.clock.setFixedTime(new Date("2026-12-15T03:00:00Z"));
  await page
    .getByRole("button", { name: "반려", exact: true })
    .click({ timeout: 10000 });
  await expect(page.locator("#review span")).toHaveText("0");
  await expect(page.locator("#workspace")).toContainText("모의 응답");
  await expect(page.locator("#workspace")).toContainText("반려");
});
