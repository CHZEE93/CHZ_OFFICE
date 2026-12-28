import { test, expect } from "@playwright/test";
import { standard, place, valid, stations } from "../src/world/layout";
test("station bounds preserve desk spacing and valid team areas", () => {
  const layout = standard();
  layout.desks.forEach((d, i) => Object.assign(d, place(i, 9999, 9999)));
  expect(valid(layout)).toBe(true);
  for (const desks of stations(layout))
    expect(desks[2].x - desks[1].x).toBeGreaterThan(138);
  expect(place(0, 0, -100).y - place(1, 0, 1000).y).toBeGreaterThanOrEqual(96);
  layout.zones = [1, 1, 2];
  expect(valid(layout)).toBe(false);
});
test("preview, zone exchange, desk drag, persistence and reset", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#voxel")).toBeVisible({ timeout: 12000 });
  await page.click("#editOffice");
  const map = page.locator("#studio canvas");
  const before = await map.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const r = (await map.boundingBox())!;
  expect(r.width).toBeGreaterThan(600);
  await page.mouse.move(
    r.x + (r.width * 176) / 1008,
    r.y + (r.height * 300) / 640,
  );
  await page.mouse.down();
  await page.mouse.move(
    r.x + (r.width * 202) / 1008,
    r.y + (r.height * 320) / 640,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect
    .poll(() =>
      map.evaluate(
        (c: HTMLCanvasElement) => c.toDataURL() !== "" && c.toDataURL().length,
      ),
    )
    .not.toBe(before.length);
  await page.selectOption("#zoneSlot", { index: 2 });
  await page.selectOption("#roomSize", { index: 2 });
  await page.selectOption("#deskItem", { index: 3 });
  await page.uncheck("#partitions");
  await page.click("#studio .commit");
  await page.click("#dimension");
  await expect
    .poll(() =>
      page
        .locator(".dept")
        .first()
        .evaluate((el) => parseFloat(el.style.left)),
    )
    .toBeGreaterThan(80);
  await page.reload();
  await page.click("#editOffice");
  await expect(page.locator("#deskItem")).toHaveValue("스탠드");
  await expect(page.locator("#partitions")).not.toBeChecked();
  await page.click("#studio .reset");
  await page.click("#studio .cancel");
  await page.click("#editOffice");
  await expect(page.locator("#zoneSlot")).toHaveValue("오른쪽");
  await page.click("#studio .reset");
  await page.click("#studio .commit");
  await expect
    .poll(() =>
      page
        .locator(".dept")
        .first()
        .evaluate((el) => parseFloat(el.style.left)),
    )
    .toBeLessThan(20);
});
test("mobile office preview stacks above the controls", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await page.click("#editOffice");
  const map = (await page.locator("#studio canvas").boundingBox())!;
  const controls = (await page.locator("#studio section").boundingBox())!;
  expect(map.width).toBeGreaterThan(300);
  expect(controls.y).toBeGreaterThan(map.y + map.height);
  expect(controls.x + controls.width).toBeLessThanOrEqual(390);
  await page.click("#studio .commit");
  await expect(page.locator("#studio")).toBeHidden();
});
test("custom species and wardrobe survive reload", async ({ page }) => {
  await page.goto("/");
  await page.click("#manage");
  await page.getByRole("button", { name: "여우", exact: true }).click();
  await page.getByLabel("의상 색").fill("#276354");
  await page.getByLabel("안경", { exact: true }).check();
  await page.getByLabel("넥타이", { exact: true }).check();
  await page.click("#applyTeam");
  await page.reload();
  await page.click("#manage");
  await expect(page.locator(".picker [aria-pressed=true]")).toHaveText("여우");
  await expect(page.getByLabel("의상 색")).toHaveValue("#276354");
  await expect(page.getByLabel("안경", { exact: true })).toBeChecked();
});
test("delegated leads meet then return to their desks", async ({ page }) => {
  let meeting = true;
  await page.route("**/api/delegation", (route) =>
    route.fulfill({
      json: {
        leader: 1,
        text: "회의",
        busy: true,
        events: [
          { id: 1, author: "모모", kind: "지시", content: "회의", at: 100 },
        ],
        calls: 2,
        stage: meeting ? "팀장 협의" : "하위 업무 수행",
        groups: [
          {
            lead: 0,
            brief: "조사",
            phase: meeting ? "담당자 선정" : "결과 대기",
          },
        ],
        tasks: [],
      },
    }),
  );
  await page.addInitScript(() => localStorage.setItem("office-view", "2d"));
  await page.goto("/");
  await page.click("#botChat");
  await page.click(".bots .assign");
  await page.fill(".delegateForm textarea", "회의");
  await page.click(".delegateForm .primary");
  await page.click("#office");
  await expect(page.locator('.member[data-pose="meeting"]')).toHaveCount(2, {
    timeout: 12000,
  });
  meeting = false;
  await expect(page.locator('.member[data-pose="work"]')).toHaveCount(2, {
    timeout: 12000,
  });
});
