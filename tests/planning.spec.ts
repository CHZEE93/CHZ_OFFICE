import { test, expect } from "@playwright/test";
import { defaults, validStaff } from "../src/staff";
import { delegations } from "../server/delegation";

test("one lead per department and only leads can delegate", () => {
  const staff = structuredClone(defaults);
  staff[3].rank = "팀장";
  expect(validStaff(staff)).toBe(false);
  staff[0].rank = "선임";
  expect(validStaff(staff)).toBe(true);
  const handle = delegations(new Set(), () => "");
  let status = 0;
  handle(
    {
      token: crypto.randomUUID(),
      staff,
      leader: 0,
      text: "위임",
      pool: [4],
      action: "start",
      development: false,
    },
    (_, code) => (status = code ?? 200),
  );
  expect(status).toBe(400);
});
test("promote from chart, persist the reporting line and filter by member", async ({
  page,
}) => {
  await page.goto("/");
  await page.click("#organization");
  await expect(page.locator(".headPerson")).toHaveCount(3);
  await page.getByRole("button", { name: "하루 직급 및 프로필 수정" }).click();
  await page
    .locator("#rankControls")
    .getByText("팀장", { exact: true })
    .click();
  await page.click("#applyTeam");
  await page.reload();
  await page.click("#organization");
  const dept = page.locator(".branch").first();
  await expect(dept.locator(".headPerson")).toContainText("하루");
  await dept.getByRole("button", { name: "루미 직급 및 프로필 수정" }).click();
  await expect(page.locator("#reportsTo")).toContainText("하루 팀장");
  await page.click("#discard");
  await dept.locator(".headPerson").getByText("업무 보기").click();
  await expect(page.getByLabel("담당자 필터")).toHaveValue("3");
  await page.click("#botChat");
  await page.click(".bots .assign");
  await expect(page.locator("select[name=leader] option")).toHaveCount(3);
  await expect(page.locator("select[name=leader]")).toContainText("하루");
  await expect(page.locator("select[name=leader]")).not.toContainText("루미");
});
test("queue survives restart and advances through real assignment and review", async ({
  page,
}) => {
  await page.route("**/api/chat", (route) =>
    route.fulfill({ json: { answer: "결과 본문", source: "fixture" } }),
  );
  await page.goto("/");
  await page.click("#kanban");
  await page.click(".planControls .accent");
  await page.selectOption("#compose select", "2");
  await page.fill("#compose textarea", "프로토타입 검토");
  await page.click("#queueTask");
  await page.reload();
  await page.click("#manage");
  await expect(page.locator('#manager [data-member="2"]')).toContainText(
    "대기 업무",
  );
  await page.click("#discard");
  await page.click("#kanban");
  const lanes = page.locator(".lane");
  await expect(lanes.nth(0)).toContainText("코비");
  await page.getByLabel("팀 필터").selectOption("0");
  await expect(page.locator(".taskCard")).toHaveCount(0);
  await page.getByLabel("팀 필터").selectOption("2");
  await page.getByText("지금 시작").click();
  await expect(lanes.nth(1)).toContainText("프로토타입 검토");
  await expect(lanes.nth(2)).toContainText("프로토타입 검토", {
    timeout: 10000,
  });
  await page.getByText("결과 검토", { exact: true }).click();
  await page
    .locator(".focusedResult")
    .getByRole("button", { name: "승인", exact: true })
    .click();
  await page.click("#kanban");
  await expect(lanes.nth(3)).toContainText("프로토타입 검토");
  await expect(page.locator(".taskCard")).toHaveCount(1);
});
