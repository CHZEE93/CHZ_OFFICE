import { test, expect } from "@playwright/test";
test("expand a teammate chat, keep drafts, search, reload and continue", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "하루 대화 열기" }).click();
  await page.fill(".chat input", "통계 초안");
  await page.click("#expandChat");
  await expect(page.locator(".identityChat")).toContainText("하루");
  const box = page.locator(".writeArea textarea");
  await expect(box).toHaveValue("통계 초안");
  await page.locator(".thread").filter({ hasText: "루미" }).click();
  await box.fill("루미 초안");
  await page.locator(".thread").filter({ hasText: "하루" }).click();
  await expect(box).toHaveValue("통계 초안");
  await box.press("Shift+Enter");
  await box.pressSequentially("2026");
  await box.press("Enter");
  await expect(page.locator(".timeline .user p")).toContainText("2026");
  await page.click("#office");
  await expect(page.locator(".chat strong")).toContainText("하루");
  await expect(page.locator(".chat .assistant")).toHaveCount(2, {
    timeout: 12000,
  });
  await page.click("#botChat");
  await page.click(".personalView");
  await page.locator(".thread").filter({ hasText: "루미" }).click();
  await expect(box).toHaveValue("루미 초안");
  await page.fill(".rail input", "통계 초안");
  await page.locator(".thread").first().click();
  await expect(page.locator(".found")).toContainText("통계 초안");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "대화 내역 저장" }).click();
  expect((await download).suggestedFilename()).toBe("하루-대화.txt");
  await page.reload();
  await page.click("#botChat");
  await page.click(".personalView");
  await expect(page.locator(".identityChat")).toContainText("하루");
  await expect(page.locator(".timeline .user")).toHaveCount(1);
  const sent = page.waitForRequest((r) => r.url().endsWith("/api/chat"));
  await box.fill("계속");
  await box.press("Enter");
  expect((await sent).postDataJSON().messages.at(-3).content).toContain(
    "통계 초안",
  );
});
test("mobile thread navigation and assignment", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.click("#botChat");
  await page.click(".personalView");
  await page.click(".backList");
  await page.fill(".rail input", "코비");
  await page.click(".thread");
  await expect(page.locator(".identityChat")).toContainText("코비");
  await page.click(".assign");
  await expect(page.locator("#compose select")).toHaveValue("2");
  await page.fill("#compose textarea", "웹 기획");
  await page.click("#compose .primary");
  await expect(page.locator(".timeline .assistant").last()).toContainText(
    "모의 응답",
    { timeout: 12000 },
  );
  await expect(page.locator(".timeline .user")).toContainText("업무");
  await expect(page.locator("#review span")).toHaveText("1");
});

test("combined timeline keeps sender, order, live updates and individual drafts", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("CHZ 오피스");
  await expect(page.locator(".brand")).toContainText("CHZ 오피스");
  await page.click("#botChat");
  await page.click(".personalView");
  const input = page.locator(".writeArea textarea");
  await input.fill("남긴 초안");
  await page.click(".allThreads");
  const entries = page.locator(".timeline .entry");
  await expect(entries).toHaveCount(0);
  await expect(input).toBeVisible();
  await page.click(".assign");
  await page.click("#parallel summary");
  await page.locator("#parallel button").filter({ hasText: "코비" }).click();
  await page.fill("#compose textarea", "공동 작업");
  await page.click("#compose .primary");
  await expect(entries).toHaveCount(4, { timeout: 12000 });
  await expect(entries.nth(0)).toContainText("나 → 루미");
  await expect(entries.nth(1)).toContainText("나 → 코비");
  await expect(entries.nth(2)).toContainText("모의 응답");
  await expect(page.locator(".entry p").first()).toHaveCSS("font-size", "14px");
  const download = page.waitForEvent("download");
  await page.click(".exportChat");
  expect((await download).suggestedFilename()).toBe("CHZ 오피스-전체 대화.txt");
  await page.locator(".jumpThread").first().click();
  await expect(input).toHaveValue("남긴 초안");
  await expect(page.locator(".found")).toContainText("공동 작업");
  await page.reload();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#botChat");
  await page.click(".personalView");
  await page.click(".backList");
  await page.click(".allThreads");
  await expect(entries).toHaveCount(4);
  await page.click("#office");
  await expect(page.locator("#conversation")).toHaveCount(0);
});
