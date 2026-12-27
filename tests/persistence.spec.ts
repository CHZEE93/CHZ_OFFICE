import { test, expect } from "@playwright/test";
import { codexUsage, claudeUsage } from "../server/usage";
test("usage counts session deltas and cache exactly once", () => {
  const total = {
    inputTokens: 240,
    outputTokens: 30,
    cachedInputTokens: 90,
    totalTokens: 270,
  };
  expect(
    codexUsage(
      { total },
      {
        inputTokens: 100,
        outputTokens: 20,
        cachedInputTokens: 50,
        totalTokens: 120,
      },
    ),
  ).toMatchObject({ total: 150, input: 140, output: 10, cached: 40 });
  expect(
    claudeUsage({
      usage: {
        input_tokens: 12,
        cache_read_input_tokens: 32,
        cache_creation_input_tokens: 4,
        output_tokens: 5,
      },
    }),
  ).toMatchObject({ input: 48, total: 53, cached: 32 });
  expect(claudeUsage({})).toBeUndefined();
});
test("reopen office, reconnect once, retain chat, usage, monitor and scheduled job", async ({
  page,
  context,
}) => {
  const calls: string[] = [];
  let done = false;
  await context.route("**/api/live", (route) => {
    const data = route.request().postDataJSON();
    calls.push(data.action);
    return route.fulfill({
      json: {
        busy: !done,
        answer: done ? "재연결 답변" : "",
        model: "fixture",
        events: [{ at: 12, detail: "파일 읽음 · src/staff.ts" }],
        usage: {
          total: done ? 155 : 110,
          input: 100,
          output: done ? 55 : 10,
          model: "fixture",
          limits: [{ used: 90, minutes: 300 }],
        },
      },
    });
  });
  await page.goto("/");
  await page.click(".taskbar .primary");
  await page.fill("#compose textarea", "내일의 업무");
  await page.fill("[type=datetime-local]", "2099-01-01T12:00");
  await page.click("#compose .primary");
  await page.click("#office");
  await page.getByRole("button", { name: "루미 대화 열기" }).click();
  await page.click("aside .liveToggle");
  await page.fill("aside form input", "저장된 질문");
  await page.press("aside form input", "Enter");
  await expect(page.locator(".logs")).toContainText("파일 읽음");
  await page.close();
  done = true;
  const next = await context.newPage();
  await next.goto("/");
  await next.waitForSelector("#voxel", { state: "attached" });
  await next.click("#stats");
  await expect(next.locator(".usagePanel")).toContainText(
    "155 토큰 · 측정 1건",
  );
  await expect(next.locator(".quota")).toContainText("10% 남음");
  await next.close();
  const last = await context.newPage();
  await last.goto("/");
  await last.waitForSelector("#voxel", { state: "attached" });
  await last.click("#review");
  await expect(last.locator("#workspace")).toContainText("내일의 업무");
  await last.click("#stats");
  await expect(last.locator(".usagePanel")).toContainText(
    "155 토큰 · 측정 1건",
  );
  await last.click("#office");
  await last.click("#monitorOpen");
  await expect(last.locator(".monitorRows")).toContainText("src/staff.ts");
  await last.keyboard.press("Escape");
  await last.getByRole("button", { name: "루미 대화 열기" }).click();
  await expect(last.locator(".messages")).toContainText("저장된 질문");
  await expect(last.locator(".messages")).toContainText("재연결 답변");
  expect(calls.filter((c) => c === "start")).toHaveLength(1);
});
test("interrupted assignments require a manual retry", async ({
  page,
  context,
}) => {
  let calls = 0;
  await context.route("**/api/chat", (route) => {
    calls++;
    return route.fulfill({ json: { mock: true } });
  });
  await page.goto("/");
  await page.click(".taskbar .primary");
  await page.fill("#compose textarea", "미완료 보고서");
  await page.click("#compose .primary");
  await page.click("#review");
  await expect(page.locator("#workspace")).toContainText("진행 중");
  await expect.poll(() => calls).toBe(1);
  await page.close();
  const next = await context.newPage();
  await next.goto("/");
  await next.waitForSelector("#voxel", { state: "attached" });
  await next.click("#review");
  await expect(next.locator("#workspace")).toContainText(
    "실행 중 연결이 끊겼습니다",
  );
  expect(calls).toBe(1);
  await next.getByRole("button", { name: "다시 실행" }).click();
  await expect(next.locator("#review span")).toHaveText("1", {
    timeout: 10000,
  });
  expect(calls).toBe(2);
});
