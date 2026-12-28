import { test, expect, type Page } from "@playwright/test";
import { initial, choose, nextTime, reason } from "../src/agents/automation";
test("local weekly and weekday rules never replay a due slot", () => {
  const friday = new Date(2026, 0, 2, 9).getTime();
  expect(nextTime("09:00", "weekdays", friday)).toBe(
    new Date(2026, 0, 5, 9).getTime(),
  );
  expect(nextTime("09:00", "5", friday)).toBe(
    new Date(2026, 0, 9, 9).getTime(),
  );
  expect(nextTime("09:01", "daily", friday)).toBe(friday + 60000);
});
test("opt-in, midnight hours, usage guard and team-local balancing", () => {
  const now = new Date(2026, 0, 2, 22).getTime();
  expect(reason(initial, now, 0)).toBe("꺼짐");
  const config = {
    ...initial,
    board: true,
    enabled: true,
    limit: 1,
    tokens: 100,
    start: "22:00",
    end: "07:00",
  };
  expect(reason(config, now, 99)).toBe("");
  expect(reason(config, now, 100)).toContain("토큰");
  expect(reason(config, now - 3600000, 0)).toContain("시간");
  config.history = [{ agent: 3, kind: "반복", title: "A", at: now }];
  expect(reason(config, now, 0)).toContain("한도");
  expect(reason(config, now + 3 * 3600000, 0)).toBe("");
  const members = [
    { id: 0, dept: 0, free: false },
    { id: 1, dept: 1, free: true },
    { id: 3, dept: 0, free: true },
    { id: 4, dept: 0, free: true },
  ];
  expect(choose(0, members, config.history, false)).toBeUndefined();
  expect(choose(0, members, config.history, true)).toBe(4);
  expect(choose(3, members, config.history, true)).toBe(3);
});
async function open(page: Page) {
  await page.click("#projects");
  await page.locator(".hubTabs").getByText("자동화").click();
  await expect(page.locator("#autoPower")).toBeVisible();
}
async function queue(page: Page, title: string) {
  await page.click("#kanban");
  await page.click(".planControls .accent");
  await page.fill("#compose textarea", title);
  await page.click("#queueTask");
}
test("manual cards stay manual; only enabled automation consumes allowed cards and persists pause", async ({
  page,
}) => {
  const calls: string[] = [];
  await page.route("**/api/chat", (r) => {
    calls.push(r.request().postDataJSON().messages[0].content);
    return r.fulfill({ json: { answer: "완료", source: "fixture" } });
  });
  await page.goto("/");
  await queue(page, "수동 항목");
  await queue(page, "자동 항목");
  await page
    .locator(".taskCard")
    .filter({ hasText: "자동 항목" })
    .getByRole("button", { name: "자동 허용" })
    .click();
  await open(page);
  await expect(page.locator("#autoStatus")).toContainText("꺼짐");
  await page.check(".autoSettings [name=board]");
  await page.fill(".autoSettings [name=limit]", "1");
  await page.getByText("설정 저장", { exact: true }).click();
  await page.waitForTimeout(1200);
  expect(calls).toEqual([]);
  await page.click("#autoPower");
  await expect.poll(() => calls.length, { timeout: 15000 }).toBe(1);
  expect(calls[0]).toContain("자동 항목");
  await page.click("#autoPower");
  await page.reload();
  await open(page);
  await expect(page.locator("#autoStatus")).toContainText("꺼짐");
  await expect(page.locator("#autoHistory")).toContainText("자동 항목");
  await page.locator("#projectHub").getByText("닫기", { exact: true }).click();
  await page.click("#kanban");
  await expect(page.locator('.lane[data-column="0"]')).toContainText(
    "수동 항목",
  );
  expect(calls).toHaveLength(1);
});
test("daily report and repeat run once each without replay on reload", async ({
  page,
}) => {
  test.setTimeout(50000);
  const calls: string[] = [];
  await page.route("**/api/chat", (r) => {
    calls.push(r.request().postDataJSON().messages[0].content);
    return r.fulfill({ json: { answer: "완료", source: "fixture" } });
  });
  await page.clock.setFixedTime(new Date(2026, 0, 2, 8, 58));
  await page.goto("/");
  await open(page);
  await page.check(".autoSettings [name=repeat]");
  await page.check(".autoSettings [name=secretary]");
  await page.fill(".autoSettings [name=reportAt]", "09:00");
  await page.fill(".autoSettings [name=title]", "반복 조사");
  await page.click("#addRoutine");
  await page.getByText("설정 저장", { exact: true }).click();
  await page.click("#autoPower");
  await page.clock.setFixedTime(new Date(2026, 0, 2, 9, 0));
  await expect.poll(() => calls.length, { timeout: 24000 }).toBe(2);
  expect(calls[0]).toContain("일일 업무 보고");
  expect(calls[0]).toContain("승인 대기");
  expect(calls[1]).toContain("반복 조사");
  await page.reload();
  await open(page);
  await expect(page.locator("#autoStatus")).toContainText("2/5건");
  await page.waitForTimeout(1800);
  expect(calls).toHaveLength(2);
});
