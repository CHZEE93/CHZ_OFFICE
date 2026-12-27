import { test, expect } from "@playwright/test";
import { delegations } from "../server/delegation";
import { defaults } from "../src/staff";
import type { Mission } from "../src/agents/mission";
const request = {
  token: crypto.randomUUID(),
  action: "start",
  staff: defaults,
  pool: [0, 2],
  leader: 1,
  development: false,
  text: "협업 검증",
};
const tasks = [
  { id: 0, task: "조사", edit: false },
  { id: 2, task: "구현", edit: true },
];
test("leader delegates, reviewers answer each other and only the authorized worker can write", async () => {
  const busy = new Set<number>();
  const calls: { id: number; prompt: string; edit: boolean }[] = [];
  const handle = delegations(
    busy,
    () => "",
    () => async (id, prompt, edit, schema) => {
      calls.push({ id, prompt, edit });
      return {
        answer: schema ? JSON.stringify({ tasks }) : "answer-" + calls.length,
      };
    },
  );
  let result!: Mission;
  handle(
    { ...request, development: true },
    (data) => (result = data as Mission),
  );
  handle({ ...request, development: true }, (data) =>
    expect(data).toBe(result),
  );
  await expect.poll(() => result.busy).toBe(false);
  expect(result.stage).toBe("보고 완료");
  expect(calls).toHaveLength(8);
  expect(calls[3].id).toBe(2);
  expect(calls[3].prompt).toContain("answer-2");
  expect(calls[5].prompt).toContain("answer-4");
  expect(calls[7].prompt).toContain("answer-7");
  expect(calls.filter((c) => c.edit).map((c) => c.id)).toEqual([2]);
  expect(busy.size).toBe(0);
});
test("rejects edits without permission, duplicate assignments and outsiders", async () => {
  for (const plan of [tasks, [tasks[0], tasks[0]], [{ ...tasks[0], id: 5 }]]) {
    const handle = delegations(
      new Set(),
      () => "",
      () => async () => ({ answer: JSON.stringify({ tasks: plan }) }),
    );
    let result!: Mission;
    handle(request, (data) => (result = data as Mission));
    await expect.poll(() => result.busy).toBe(false);
    expect(result.stage).toBe("실패");
    expect(result.calls).toBe(1);
  }
});
test("stop aborts parallel work and releases the roster", async () => {
  const busy = new Set<number>();
  let aborts = 0;
  const handle = delegations(
    busy,
    () => "",
    (_req, _read, signal) => async (_id, _prompt, _edit, schema) => {
      if (schema) return { answer: JSON.stringify({ tasks }) };
      return new Promise((_resolve, reject) =>
        signal.addEventListener("abort", () => {
          aborts++;
          reject(Error());
        }),
      );
    },
  );
  let result!: Mission;
  handle(
    { ...request, development: true },
    (data) => (result = data as Mission),
  );
  await expect.poll(() => busy.size).toBe(3);
  handle({ ...request, action: "stop" }, () => {});
  expect(aborts).toBe(2);
  expect(result.stage).toBe("중단");
  expect(busy.size).toBe(0);
});
test("delegate dialog, resume and publish one report", async ({ page }) => {
  let complete = false,
    starts = 0;
  await page.route("**/api/delegation", (route) => {
    const data = route.request().postDataJSON();
    if (data.action === "start") {
      starts++;
      expect(data.leader).toBe(1);
      expect(data.development).toBe(false);
      expect(data.pool).toEqual([5, 6]);
    }
    const line = {
      id: 1,
      author: "모모",
      kind: "지시",
      content: "사용성 조사",
      at: 100,
    };
    const events = [
      line,
      { ...line, kind: "업무 분담", content: "@유나 화면 조사", at: 101 },
    ];
    if (complete)
      events.push({
        ...line,
        kind: "최종 보고",
        content: "사용성 결과",
        at: 102,
      });
    return route.fulfill({
      json: {
        leader: 1,
        text: line.content,
        tasks: [{ id: 6, task: "화면 조사", edit: false }],
        events,
        stage: complete ? "보고 완료" : "초안과 질문",
        busy: !complete,
        calls: 2,
      },
    });
  });
  await page.goto("/");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.click("#botChat");
  await page.click(".bots .assign");
  const permission = page.locator(".delegateForm input");
  await expect(permission).not.toBeChecked();
  await permission.check();
  await permission.uncheck();
  expect(
    await page
      .locator(".delegateForm textarea")
      .evaluate((el) => el.clientWidth),
  ).toBeGreaterThan(250);
  await page.selectOption(".delegateForm select[name=scope]", { index: 1 });
  await page.fill(".delegateForm textarea", "사용성 조사");
  await page.click(".delegateForm .primary");
  await expect(page.locator(".timeline")).toContainText("@유나");
  await page.click("#kanban");
  await expect(page.locator('.lane[data-column="1"] .taskCard')).toHaveCount(2);
  await expect(page.locator('.lane[data-column="1"]')).toContainText("유나");
  await page.reload();
  await page.click("#botChat");
  complete = true;
  await expect(page.locator(".timeline")).toContainText("사용성 결과");
  await expect(page.locator(".timeline .entry")).toHaveCount(2);
  expect(starts).toBe(1);
  await page.click("#kanban");
  await expect(page.locator('.lane[data-column="2"] .taskCard')).toHaveCount(2);
  await expect(page.locator('.lane[data-column="1"] .taskCard')).toHaveCount(0);
  expect(
    await page.evaluate(
      () => JSON.parse(sessionStorage.getItem("office-results-v1")!).length,
    ),
  ).toBe(1);
});
