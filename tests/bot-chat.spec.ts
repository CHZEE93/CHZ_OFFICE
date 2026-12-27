import { test, expect } from "@playwright/test";
test("bot chat groups only multi-agent responses, keeps drafts separate and restores topics", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const save = (id: number, items: object[]) =>
      sessionStorage.setItem(
        "office-thread-v1-" + id,
        JSON.stringify({ engine: "auto", start: 1, items }),
      );
    if (sessionStorage.getItem("office-thread-v1-0")) return;
    const shared = { room: "0,2", audience: "루미, 코비" };
    save(0, [
      { role: "assistant", content: "개인 메시지", at: 10 },
      { role: "user", content: "팀 조사", at: 20, ...shared },
      { role: "assistant", content: "첫 의견", at: 21, ...shared },
      { role: "user", content: "두 번째 주제", at: 30, ...shared },
      { role: "assistant", content: "새 분석", at: 31, ...shared },
    ]);
    save(2, [
      { role: "user", content: "팀 조사", at: 22, mirror: true, ...shared },
      { role: "assistant", content: "동료 답변", at: 23, ...shared },
    ]);
  });
  await page.goto("/");
  await page.click("#botChat");
  const timeline = page.locator(".timeline");
  await expect(timeline.locator(".entry")).toHaveCount(3);
  await expect(timeline).not.toContainText("개인 메시지");
  await expect(timeline.locator(".topicLine")).toHaveCount(2);
  await page.fill(".rail input", "동료 답변");
  await page.click(".subject");
  await expect(timeline).not.toContainText("새 분석");
  await expect(timeline).toContainText("첫 의견");
  await page.fill(".writeArea textarea", "@루미 혼자");
  await expect(page.locator(".writeArea form button")).toBeDisabled();
  await page.click(".personalView");
  await expect(page.locator("#views #botChat")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("#views")).not.toContainText("메시지");
  await page.click(".allThreads");
  await expect(page.locator(".writeArea textarea")).toHaveValue("");
  await expect(timeline).toContainText("개인 메시지");
  await page.click(".collaborationView");
  await expect(timeline).not.toContainText("개인 메시지");
  await expect(page.locator(".writeArea textarea")).toHaveValue("@루미 혼자");
  await page.reload();
  await page.click("#botChat");
  await expect(timeline.locator(".entry")).toHaveCount(3);
});
test("start a collaboration from mobile chat mode", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/chat", (r) =>
    r.fulfill({ json: { answer: "참여자 답변", source: "fixture" } }),
  );
  await page.goto("/");
  await page.click("#botChat");
  await page.click(".invitePair");
  const box = page.locator(".writeArea textarea");
  await box.press("End");
  await box.pressSequentially("Question");
  await page.click(".writeArea form button");
  await expect(page.locator(".timeline .assistant")).toHaveCount(3, {
    timeout: 18000,
  });
  await expect(page.locator(".timeline .user")).toHaveCount(0);
  await page.click(".backList");
  await page.click(".subject");
  await expect(page.locator(".timeline")).toContainText("협업 결과");
});
