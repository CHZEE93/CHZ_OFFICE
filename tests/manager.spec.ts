import { test, expect } from "@playwright/test";
test("edit profile, reduce team, swap seats and restore settings", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#manage").click();
  const modal = page.locator("#manager");
  await modal.getByLabel("이름").fill("포레");
  await modal.getByLabel("직무").fill("분석 담당");
  await modal.getByRole("button", { name: "강아지", exact: true }).click();
  await modal.getByLabel("리서치팀 인원").selectOption("2");
  await modal.locator(".edit select").selectOption("1:0");
  await page.locator("#applyTeam").click();
  await expect(page.locator(".member:visible")).toHaveCount(8);
  await expect(page.locator(".roster")).toContainText("모모");
  await page.locator(".filters").getByText("기획팀").click();
  await expect(page.locator(".roster button:visible")).toHaveCount(3);
  await page.getByRole("button", { name: "포레 대화 열기" }).click();
  await expect(page.locator(".chat strong")).toContainText("분석 담당");
  await page.keyboard.press("Escape");
  await page.locator(".taskbar .primary").click();
  await expect(page.locator("#compose option")).toHaveCount(8);
  await expect(page.locator("#compose select")).toHaveValue("0");
  await page.keyboard.press("Escape");
  await page.reload();
  await page.locator("#manage").click();
  await expect(modal.getByLabel("리서치팀 인원")).toHaveValue("2");
  await modal.locator('[data-member="0"]').click();
  await expect(modal.getByLabel("이름")).toHaveValue("포레");
  await expect(modal.locator(".picker [aria-pressed=true]")).toHaveText(
    "강아지",
  );
  await modal.getByLabel("리서치팀 인원").selectOption("3");
  await page.locator("#applyTeam").click();
  await expect(page.locator(".member:visible")).toHaveCount(9);
});
test("mobile: cancel draft, empty team, reactivate and reset", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator("#drawer").click();
  await page.locator("#manage").click();
  await page.getByLabel("이름", { exact: true }).fill("임시");
  await page.locator("#discard").click();
  await page.locator("#manage").click();
  await expect(page.getByLabel("이름", { exact: true })).toHaveValue("루미");
  await page.getByLabel("리서치팀 인원").selectOption("0");
  await page.locator("#applyTeam").click();
  await expect(page.locator("#emptyTeam")).toBeVisible();
  await page.locator("#manage").click();
  await page.locator("#resetTeam").click();
  await page.locator("#applyTeam").click();
  await expect(page.locator(".roster button:visible")).toHaveCount(3);
});
test("new profile goes to chat while saved output retains author", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".taskbar .primary").click();
  await page.locator("#compose textarea").fill("수정 전 보고서");
  await page.locator("#compose .primary").click();
  await expect(page.locator("#review span")).toHaveText("1", {
    timeout: 10000,
  });
  await page.locator("#manage").click();
  await page
    .locator("#manager")
    .getByLabel("이름", { exact: true })
    .fill("주니");
  await page
    .locator("#manager")
    .getByLabel("직무", { exact: true })
    .fill("전략 담당");
  await page.locator("#applyTeam").click();
  await page.locator("#review").click();
  await expect(page.locator("#workspace article small")).toContainText("루미");
  await page.getByRole("button", { name: "주니 대화 열기" }).click();
  const request = page.waitForRequest((r) => r.url().endsWith("/api/chat"));
  await page.locator(".chat input").fill("전략");
  await page.locator(".chat form button").click();
  expect((await request).postDataJSON().member).toMatchObject({
    name: "주니",
    role: "전략 담당",
  });
});
