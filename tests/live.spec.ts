import { test, expect } from "@playwright/test";
import { source } from "../server/worktree";

test("only tracked project source can be read", async () => {
  expect(await source(process.cwd(), "src/staff.ts")).toContain("코비");
  for (const path of [
    ".env",
    ".office/03/soul.md",
    "../src/staff.ts",
    ".git/config",
  ]) {
    await expect(source(process.cwd(), path)).rejects.toThrow();
  }
});
test("live task reconnects without a second start, can stop, and stays out of ordinary prompts", async ({
  page,
}) => {
  const calls: string[] = [];
  let done = false;
  await page.route("**/api/live", (route) => {
    const { action, request } = route.request().postDataJSON();
    if (action === "start") calls.push(request);
    const stop = action === "stop";
    return route.fulfill({
      json: {
        request,
        busy: !done && !stop,
        answer: done ? "전용 세션 응답" : "",
        error: stop ? "사용자가 작업을 중단했습니다." : "",
        model: "test",
        events: [{ at: Date.now(), detail: "파일 읽음 · src/staff.ts" }],
      },
    });
  });
  await page.goto("/");
  await page.click("#liveOpen");
  await page.getByRole("button", { name: "코비 개인 대화" }).click();
  await page.click("aside .liveToggle");
  await page.click("aside .liveSample");
  await page.press("aside form input", "Enter");
  await expect(page.locator(".logs")).toContainText("파일 읽음");
  await page.reload();
  await page.click("#liveOpen");
  await page.getByRole("button", { name: "코비 개인 대화" }).click();
  await expect(page.locator(".logs")).toContainText("파일 읽음");
  expect(calls).toHaveLength(1);
  await page.click("#expandChat");
  await page.click("#conversation .liveStop");
  await expect(page.locator(".timeline")).toContainText(
    "사용자가 작업을 중단했습니다.",
  );
  done = true;
  await page.fill(".writeArea textarea", "개인 질문");
  await page.press(".writeArea textarea", "Enter");
  await expect(page.locator(".timeline")).toContainText("전용 세션 응답");
  await page.click("#conversation .liveToggle");
  const chat = page.waitForRequest("**/api/chat");
  await page.fill(".writeArea textarea", "일반 질문");
  await page.press(".writeArea textarea", "Enter");
  const data = (await chat).postDataJSON();
  expect(JSON.stringify(data.messages)).not.toContain("개인 질문");
  expect(JSON.stringify(data.messages)).not.toContain("전용 세션 응답");
});
test("nine independent requests resume and one cancellation leaves eight running", async ({
  page,
}) => {
  const starts: number[] = [],
    stops: number[] = [];
  const tokens = new Set<string>(),
    restored = new Set<number>();
  let reload = false,
    done = false;
  await page.route("**/api/live", async (route) => {
    const { id, token, action } = route.request().postDataJSON();
    if (action === "start") {
      starts.push(id);
      tokens.add(token);
    }
    if (action === "stop") stops.push(id);
    if (reload && action === "status") restored.add(id);
    await route.fulfill({
      json: {
        busy: !done && action !== "stop",
        answer: done ? "결과-" + id : "",
        error: action === "stop" ? "중단됨" : "",
        events: [],
      },
    });
  });
  await page.goto("/");
  await page.click("#liveOpen");
  await page.click("#liveGroup .selectAll");
  await page.fill("#liveGroup textarea", "각자 조사");
  await page.click(".groupSend");
  await expect.poll(() => tokens.size).toBe(9);
  await page.reload();
  reload = true;
  await expect.poll(() => restored.size).toBe(9);
  expect(starts).toHaveLength(9);
  await page.click("#liveOpen");
  await expect(page.locator("#liveGroup input:disabled")).toHaveCount(9);
  await page.getByRole("button", { name: "모모 개인 대화" }).click();
  await page.click("aside .liveStop");
  await expect(page.locator(".messages")).toContainText("중단됨");
  expect(stops).toEqual([1]);
  await page.click('aside [aria-label="대화 닫기"]');
  await expect(page.locator("#liveOpen")).toContainText("8명 진행 중");
  done = true;
  await expect(page.locator("#liveOpen")).not.toContainText("진행 중");
  await page.click("#liveOpen");
  await page.getByRole("button", { name: "루미 개인 대화" }).click();
  await expect(page.locator(".messages")).toContainText("결과-0");
  await expect(page.locator(".messages")).not.toContainText("결과-2");
});
