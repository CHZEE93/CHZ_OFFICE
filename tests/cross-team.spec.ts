import { test, expect } from "@playwright/test";
import { delegations, type Run } from "../server/delegation";
import { defaults } from "../src/staff";
import type { Mission } from "../src/agents/mission";

const plans = [
  { lead: 0, brief: "시장 조사" },
  { lead: 2, brief: "설계 검토" },
];
const task = (id: number) => ({ id, task: "항목 " + id, edit: false });
function start(run: Run) {
  const busy = new Set<number>();
  const handle = delegations(
    busy,
    () => "",
    () => run,
  );
  const req = {
    action: "start",
    token: crypto.randomUUID(),
    text: "신규 서비스",
    mode: "cross" as const,
    leader: 1,
    development: false,
    parallel: 1,
    pool: [0, 2, 3, 4, 7],
    staff: defaults,
  };
  let job!: Mission;
  handle(req, (data) => (job = data as Mission));
  return {
    job,
    busy,
    stop: () => handle({ ...req, action: "stop" }, () => {}),
  };
}
function reply(id: number) {
  return JSON.stringify(
    id === 1
      ? { plans }
      : { proposal: "협의안" + id, tasks: (id === 0 ? [3, 4] : [7]).map(task) },
  );
}
test("team leads agree on criteria, assign own members and review their results", async () => {
  const calls: { id: number; prompt: string }[] = [];
  const { job, busy } = start(async (id, prompt, edit, schema) => {
    calls.push({ id, prompt });
    return { answer: schema ? reply(id) : "결과물" + calls.length };
  });
  await expect.poll(() => job.busy).toBe(false);
  expect(job.stage).toBe("보고 완료");
  expect(calls.map((c) => c.id)).toEqual([1, 0, 2, 1, 3, 4, 7, 0, 2, 1]);
  expect(calls[3].prompt).toContain("협의안2");
  expect(calls[6].prompt).toContain("결과물4");
  expect(calls[7].prompt).toContain("결과물5");
  expect(calls[7].prompt).not.toContain("결과물7");
  expect(calls[9].prompt).toContain("결과물9");
  expect(job.tasks.map((t) => t.manager)).toEqual([0, 0, 2]);
  expect(busy.size).toBe(0);
});
test("reject cross-department picks, duplicates and unapproved edits", async () => {
  for (const tasks of [
    [task(7)],
    [task(3), task(3)],
    [{ ...task(3), edit: true }],
  ]) {
    const { job, busy } = start(async (id) => ({
      answer:
        id === 1 ? reply(id) : JSON.stringify({ proposal: "배정", tasks }),
    }));
    await expect.poll(() => job.busy).toBe(false);
    expect(job.stage).toBe("실패");
    expect(job.calls).toBe(2);
    expect(busy.size).toBe(0);
  }
});
test("stop prevents queued work and late worker replies", async () => {
  let resume!: () => void;
  const { job, busy, stop } = start(async (id, prompt, edit, schema) => {
    if (id === 3) await new Promise<void>((resolve) => (resume = resolve));
    return { answer: schema ? reply(id) : "조율" };
  });
  await expect
    .poll(() => job.tasks.map((t) => t.phase))
    .toEqual(["진행 중", "대기", "대기"]);
  stop();
  resume();
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(job.stage).toBe("중단");
  expect(job.calls).toBe(5);
  expect(busy.size).toBe(0);
  expect(job.events.at(-1)?.kind).toBe("중단");
});
test("kanban starts a mission and follows queued, active and reviewed tasks", async ({
  page,
}) => {
  let step = 0,
    submitted: any;
  const line = {
    id: 1,
    author: "모모",
    at: 101,
    content: "시장 분석",
    kind: "지시",
  };
  await page.route("**/api/delegation", (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "start") submitted = body;
    const events = [
      line,
      {
        ...line,
        at: 102,
        id: 0,
        author: "루미",
        kind: "하위 업무 생성",
        content: "@하루 표본 확인",
      },
    ];
    if (step >= 2)
      events.push({
        ...line,
        id: 3,
        author: "하루",
        at: 103,
        kind: "결과 → 루미",
        content: "표본 확인 완료",
      });
    if (step === 3)
      events.push({
        ...line,
        at: 104,
        kind: "최종 보고",
        content: "분석 보고서",
      });
    return route.fulfill({
      json: {
        leader: 1,
        text: line.content,
        events,
        stage: step === 3 ? "보고 완료" : "하위 업무 수행",
        busy: step !== 3,
        calls: 5,
        limit: 15,
        groups: [{ lead: 0, brief: "시장 조사", phase: "결과 대기" }],
        tasks: [
          {
            ...task(3),
            task: "표본 확인",
            phase: ["대기", "진행 중", "팀장 검토", "최종 검토"][step],
            manager: 0,
          },
        ],
      },
    });
  });
  await page.goto("/");
  await page.click("#kanban");
  await page.getByRole("button", { name: "팀장에게 위임" }).click();
  await page.selectOption(".delegateForm [name=parallel]", "1");
  await page.fill(".delegateForm textarea", line.content);
  await page.click(".delegateForm .primary");
  await expect(page.locator(".missionBar")).toContainText("하위 업무 1건");
  expect(submitted).toMatchObject({
    mode: "cross",
    parallel: 1,
    development: false,
  });
  await page.getByText("칸반 보기", { exact: true }).click();
  for (const i of [0, 1, 2]) {
    step = i;
    await expect(page.locator('.lane[data-column="' + i + '"]')).toContainText(
      "표본 확인",
    );
  }
  step = 3;
  await expect(page.locator('.lane[data-column="1"] .taskCard')).toHaveCount(0);
  const card = page.locator(".taskCard").filter({ hasText: "표본 확인" });
  await card.getByText("협업 대화").click();
  await expect(page.locator(".timeline")).toContainText("분석 보고서");
});

test("interrupted tasks survive reload until dismissed together", async ({
  page,
}) => {
  const line = {
    id: 1,
    author: "모모",
    at: 201,
    content: "시장 분석",
    kind: "지시",
  };
  await page.route("**/api/delegation", (route) =>
    route.fulfill({
      json: {
        leader: 1,
        text: line.content,
        stage: "실패",
        busy: false,
        calls: 5,
        events: [
          line,
          { ...line, at: 202, kind: "실패", content: "연결 오류" },
        ],
        tasks: [{ ...task(3), manager: 0, phase: "실패" }],
      },
    }),
  );
  await page.goto("/");
  await page.click("#botChat");
  await page.click(".bots .assign");
  await page.fill(".delegateForm textarea", line.content);
  await page.click(".delegateForm .primary");
  await expect(page.locator(".missionBar")).toContainText("실패");
  await page.reload();
  await page.click("#kanban");
  const lane = page.locator('.lane[data-column="0"]');
  await expect(lane).toContainText("연결 오류");
  await expect(lane).toContainText("항목 3");
  await lane.getByText("보드에서 닫기").click();
  await expect(lane.locator(".taskCard")).toHaveCount(0);
});
