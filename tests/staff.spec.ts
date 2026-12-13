import { test, expect } from "@playwright/test";
test("three separate assignments in one team", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".member")).toHaveCount(9);
  for (const dept of ["기획팀", "리서치팀", "개발팀"]) {
    await page.locator(".filters").getByText(dept).click();
    await expect(page.locator(".roster button:visible")).toHaveCount(3);
  }
  for (const id of [2, 7, 8]) {
    await page.locator(".taskbar .primary").click();
    await expect(page.locator("#compose optgroup")).toHaveCount(3);
    await page.locator("#compose select").selectOption(String(id));
    await page.locator("textarea").fill("검토 업무 " + id);
    await page.getByText("업무 배정", { exact: true }).click();
  }
  await page.locator("#review").click();
  await expect(page.locator("#review span")).toHaveText("3", {
    timeout: 10000,
  });
  for (const [id, name] of [
    [2, "코비"],
    [7, "테오"],
    [8, "리오"],
  ] as const) {
    await expect(
      page.locator("article").filter({ hasText: "검토 업무 " + id }),
    ).toContainText(name);
  }
  await page.reload();
  await page.locator("nav button").last().click();
  await expect(page.locator("#docs")).toContainText("리오");
});
