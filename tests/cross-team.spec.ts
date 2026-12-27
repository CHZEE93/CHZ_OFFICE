import { test, expect } from "@playwright/test";
import { delegations, type Run } from "../server/delegation";
import { defaults } from "../src/staff";
import type { Mission } from "../src/agents/mission";

const plans = [
  { lead: 0, brief: "시장 조사" },
  { lead: 2, brief: "설계 검토" },
];
const task = (id: number) => ({ id, task: "항목 " + id, edit: false });
function start(run: Run, parallel = 1, development = false) {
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
    development,
    parallel,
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
function schedule(after: Record<number, number[]> = {}) {
  return JSON.stringify({
    criteria: "공통 근거",
    steps: [3, 4, 7].map((id) => ({
      id,
      after: after[id] ?? [],
      acceptance: "근거 확인" + id,
    })),
  });
}
const decision = (approved = true) =>
  JSON.stringify({ approved, feedback: approved ? "확인함" : "출처 보완" });
function structured(id: number, prompt: string) {
  if (prompt.includes("steps에")) return schedule();
  if (prompt.includes("approved=true")) return decision();
  return reply(id);
}
test("parallel tasks wait for all approvals and only hand off corrected results", async () => {
  let attempts = 0;
  let downstream = "";
  const { job } = start(async (id, prompt, edit, schema) => {
    if (prompt.includes("steps에")) return { answer: schedule({ 7: [3, 4] }) };
    if (prompt.includes("approved=true"))
      return { answer: decision(!prompt.includes("불완전")) };
    if (schema) return { answer: reply(id) };
    if (id === 3) {
      attempts++;
      if (attempts === 1) return { answer: "불완전" };
      return {
        answer: prompt.includes("출처 보완") ? "수정된 결과" : "피드백 없음",
      };
    }
    if (id === 7) downstream = prompt;
    return { answer: id === 4 ? "병렬 조사" : "의견" };
  }, 2);
  await expect.poll(() => job.busy).toBe(false);
  expect(job.stage, job.events.at(-1)?.content).toBe("보고 완료");
  expect(attempts).toBe(2);
  expect(downstream).toContain("수정된 결과");
  expect(downstream).toContain("병렬 조사");
  expect(downstream).not.toContain("불완전");
  expect(job.events.filter((e) => e.kind.startsWith("수정 요청"))).toHaveLength(
    1,
  );
});
test("repeated rejection blocks dependent tasks and releases staff", async () => {
  const calls: number[] = [];
  const { job, busy } = start(async (id, prompt, edit, schema) => {
    if (prompt.includes("steps에"))
      return { answer: schedule({ 4: [3], 7: [4] }) };
    if (prompt.includes("approved=true")) return { answer: decision(false) };
    if (id >= 3) calls.push(id);
    return { answer: schema ? reply(id) : "미완성" };
  }, 2);
  await expect.poll(() => job.busy).toBe(false);
  expect(job.stage).toBe("실패");
  expect(calls).toEqual([3, 3]);
  expect(job.events.at(-1)?.content).toContain("출처 보완");
  expect(busy.size).toBe(0);
});
test("reject circular and unknown dependencies before executing any tasks", async () => {
  for (const ids of [[7], [99], [3]]) {
    const { job } = start(async (id, prompt) => ({
      answer: prompt.includes("steps에")
        ? schedule({ 3: ids, 7: [3] })
        : reply(id),
    }));
    await expect.poll(() => job.busy).toBe(false);
    expect(job.stage).toBe("실패");
    expect(job.calls).toBe(4);
  }
});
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
    return {
      answer: schema ? structured(id, prompt) : "결과물" + calls.length,
    };
  });
  await expect.poll(() => job.busy).toBe(false);
  expect(job.stage, job.events.at(-1)?.content).toBe("보고 완료");
  expect(calls.map((c) => c.id)).toEqual([
    1, 0, 2, 1, 3, 0, 4, 0, 7, 2, 0, 2, 1,
  ]);
  expect(calls[3].prompt).toContain("협의안2");
  expect(calls[6].prompt).toContain("공통 근거");
  expect(calls[6].prompt).toContain("근거 확인4");
  expect(calls[10].prompt).toContain("결과물5");
  expect(calls[10].prompt).not.toContain("결과물9");
  expect(calls[12].prompt).toContain("결과물12");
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
    return { answer: schema ? structured(id, prompt) : "조율" };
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
        limit: 33,
        groups: [{ lead: 0, brief: "시장 조사", phase: "결과 대기" }],
        tasks: [
          {
            ...task(3),
            task: "표본 확인",
            after: [7],
            acceptance: "출처 표시",
            feedback: step === 1 ? "근거 추가" : undefined,
            phase: ["선행 업무 대기", "수정 중", "팀장 검토", "최종 검토"][
              step
            ],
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
    if (i === 0)
      await expect(page.locator(".lanes")).toContainText("선행 테오");
    if (i === 1)
      await expect(page.locator(".lanes")).toContainText("수정 요청 근거 추가");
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

test("failed type check overrides approval and only the corrected revision reaches review", async () => {
  let writes = 0;
  const { job } = start(
    async (id, prompt, edit, schema) => {
      if (edit) {
        writes++;
        return {
          answer: "수정",
          code: {
            live: true,
            typed: writes === 2,
            file: "src/sample.ts",
            revision: String(writes),
          },
        };
      }
      if (id === 0 && prompt.includes("proposal"))
        return {
          answer: JSON.stringify({
            proposal: "수정",
            tasks: [{ ...task(3), edit: true }, task(4)],
          }),
        };
      return { answer: schema ? structured(id, prompt) : "검토" };
    },
    1,
    true,
  );
  await expect.poll(() => job.busy).toBe(false);
  expect(job.stage, job.events.at(-1)?.content).toBe("보고 완료");
  expect(job.tasks[0].feedback).toContain("타입 검사 실패");
  expect(job.events.filter((e) => e.code).map((e) => e.code?.revision)).toEqual(
    ["2"],
  );
});
