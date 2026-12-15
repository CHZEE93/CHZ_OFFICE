import { test, expect } from "@playwright/test";
test("3D rotation, agent picking, walking and shared state", async ({
  page,
}) => {
  await page.goto("/");
  const scene = page.locator("#voxel"),
    me = page.locator(".tag.t3");
  await expect(scene).toBeVisible({ timeout: 12000 });
  const left = () => me.evaluate((el) => (el as HTMLElement).style.left);
  const initial = await left();
  await page.getByLabel("오른쪽 회전").click();
  await expect.poll(left).not.toBe(initial);
  await page.getByLabel("확대").click();
  const tag = page.locator(".member").filter({ hasText: "모모" });
  const rect = (await tag.boundingBox())!;
  const viewport = (await scene.boundingBox())!;
  await page.mouse.click(
    rect.x + rect.width / 2,
    rect.y + rect.height + viewport.width * 0.022,
  );
  await expect(page.locator(".chat strong")).toContainText("모모");
  await page.locator("#dimension").click();
  await expect(page.locator("#map")).toBeVisible();
  await expect(page.locator(".chat strong")).toContainText("모모");
  await page.keyboard.press("Escape");
  await page.locator("#dimension").click();
  await page.getByText("초기화", { exact: true }).click();
  await expect.poll(left).toBe(initial);
  await scene.click({
    position: { x: viewport.width * 0.59, y: viewport.height * 0.66 },
  });
  await expect.poll(left).not.toBe(initial);
  const afterClick = await left();
  await page.keyboard.down("a");
  await expect.poll(left).not.toBe(afterClick);
  await expect.poll(left).not.toBe(initial);
  await page.keyboard.up("a");
  await page.locator("#dimension").click();
  await page.reload();
  await expect(page.locator("#map")).toBeVisible();
  await expect(scene).toBeHidden();
});
test("WebGL unavailable keeps 2D controls usable", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...args: unknown[]
    ) {
      if (kind === "webgl2") return null;
      return Reflect.apply(get, this, [kind, ...args]);
    } as typeof get;
  });
  await page.goto("/");
  await expect(page.locator("#dimension")).toHaveText("3D 사용 불가");
  await expect(page.locator("#map")).toBeVisible();
  await page.locator(".member").first().click();
  await expect(page.locator(".chat")).toBeVisible();
});
