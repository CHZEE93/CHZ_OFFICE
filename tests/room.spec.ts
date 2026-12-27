import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.click("#botChat");
  await page.click(".personalView");
  await page.click(".allThreads");
});
test("mention autocomplete, default recipient, validation and draft", async ({
  page,
}) => {
  const box = page.locator(".writeArea textarea");
  await expect(box).toBeVisible();
  await box.fill("@없는팀원 질문");
  await expect(page.locator(".writeArea form button")).toBeDisabled();
  await box.fill("@코");
  await box.press("Tab");
  await expect(box).toHaveValue("@코비 ");
  await box.fill("@코비 초안");
  await page.locator(".thread").first().click();
  await page.click(".allThreads");
  await expect(box).toHaveValue("@코비 초안");
  const req = page.waitForRequest((r) => r.url().endsWith("/api/chat"));
  await box.press("Enter");
  expect((await req).postDataJSON().id).toBe(2);
  await expect(page.locator(".timeline .assistant")).toHaveCount(1, {
    timeout: 10000,
  });
  await box.fill("다음 질문");
  const next = page.waitForRequest((r) => r.url().endsWith("/api/chat"));
  await box.press("Enter");
  expect((await next).postDataJSON().id).toBe(0);
});
test("only mentioned agents share replies and submit one final document", async ({
  page,
}) => {
  const calls: { id: number; messages: { content: string }[] }[] = [];
  await page.route("**/api/chat", (r) => {
    calls.push(r.request().postDataJSON());
    return r.fulfill({
      json: { answer: "발언-" + calls.length + " @리오 @모모", source: "test" },
    });
  });
  const box = page.locator(".writeArea textarea");
  await box.fill("@루미 @코비 @모모 @루미 검색 기능 기획");
  await expect(page.locator(".roomControls")).toContainText("최대 4회");
  await box.press("Enter");
  await expect(page.locator("#review span")).toHaveText("1", {
    timeout: 26000,
  });
  expect(calls.map((c) => c.id)).toEqual([0, 1, 2, 0]);
  for (const [i, c] of calls.entries()) {
    expect(c.messages).toHaveLength(1);
    if (i) expect(c.messages[0].content).toContain("발언-" + i);
  }
  await expect(page.locator(".timeline .user")).toHaveCount(1);
  await expect(page.locator(".timeline .assistant")).toHaveCount(4);
  await page.reload();
  await page.click("#botChat");
  await page.click(".personalView");
  await page.click(".allThreads");
  await expect(page.locator(".timeline .entry")).toHaveCount(5);
  await page.click("#review");
  await expect(page.locator("#workspace")).toContainText("발언-4");
});
test("mobile stop after first response releases queued participants", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "팀원 호출" }).click();
  await page.locator(".mentionMenu button").last().click();
  const box = page.locator(".writeArea textarea");
  await expect(box).toHaveValue("@전체 ");
  await box.fill("@전체 보고서");
  await box.press("Enter");
  await page.getByText("다음 호출 중지").click();
  await expect(page.locator(".timeline .assistant")).toHaveCount(1, {
    timeout: 10000,
  });
  await expect(page.locator(".roomControls button").last()).toBeHidden();
  await expect(page.locator(".threads .busy")).toHaveCount(0);
  await expect(page.locator("#review span")).toHaveText("0");
});
