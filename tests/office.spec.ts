import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("office-view", "2d"));
});
test("proximity, furniture collision and walking", async ({ page }) => {
  await page.goto("/");
  const me = page.locator(".tag.t3");
  await expect(me).toBeVisible();
  const top = () =>
    me.evaluate((el) => parseFloat((el as HTMLElement).style.top));
  await page.keyboard.down("w");
  await expect(page.locator(".chat")).toBeVisible();
  await expect.poll(top).toBeLessThan(47.9);
  await page.waitForTimeout(350);
  expect(await top()).toBeGreaterThan(47);
  await page.keyboard.up("w");
  await page.keyboard.press("Escape");
  await expect(page.locator(".chat")).toBeHidden();
  await page.keyboard.down("s");
  await expect.poll(top, { intervals: [50, 100] }).toBeGreaterThan(59);
  await page.keyboard.up("s");
  await page.keyboard.press("e");
  await expect(page.locator(".chat")).toBeVisible();
});
test("all roles complete mock tasks", async ({ page }) => {
  await page.goto("/");
  for (const name of ["루미", "코비", "모모"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await page.getByRole("textbox").fill("안녕하세요");
    await page.getByRole("button", { name: "전송" }).click();
    await expect(page.locator("strong")).toContainText("이동 중");
    await expect(page.locator("strong")).toContainText("작업 중");
    await expect(page.locator(".logs")).toContainText("응답 완료 · 모의 응답");
    await expect(page.locator(".assistant")).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(page.locator(".logs")).toBeVisible();
  }
  await page.locator("nav button").last().click();
  await expect(page.locator("details")).toHaveCount(3);
  await page.locator("summary").first().click();
  await expect(page.locator("details p").first()).toContainText("반가워요");
});
test("touch-sized viewport and failed request", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/chat", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "모모", exact: true }).click();
  await page.getByRole("textbox").fill("게임 기획");
  await page.getByRole("button", { name: "전송" }).click();
  await expect(page.locator(".logs")).toContainText("연결 오류", {
    timeout: 8000,
  });
});

test("local files and sidebar", async ({ page }) => {
  await page.goto("/");
  await page.locator("nav button").last().click();
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") requests.push(req.url());
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "메모.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("오늘의 기록"),
  });
  await page.getByText("메모.md").click();
  await expect(page.locator("details p")).toHaveText("오늘의 기록");
  expect(requests).toEqual([]);
  await page.locator(".roster button").first().click();
  await expect(page.locator(".chat")).toBeVisible();
  await expect(page.locator("details p")).toBeVisible();
});

test("walk from meeting room to open workspace", async ({ page }) => {
  await page.goto("/");
  const map = page.locator("#map");
  const me = page.locator(".tag.t3");
  await expect(me).toBeVisible();
  const rect = (await map.boundingBox())!;
  for (const x of [300, 716]) {
    await map.click({
      position: { x: (x * rect.width) / 1008, y: (544 * rect.height) / 640 },
    });
    await expect
      .poll(
        () =>
          me.evaluate((el) =>
            Math.round(parseFloat((el as HTMLElement).style.left) * 10.08),
          ),
        { timeout: 8000 },
      )
      .toBe(x);
  }
});
