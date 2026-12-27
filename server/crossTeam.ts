import { departments, type Member } from "../src/staff";
import type { Mission, Dispatch } from "../src/agents/mission";
import type { Result } from "./delegation";

function object(properties: Record<string, object>) {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}
const number = { type: "integer" },
  string = { type: "string" };
const plan = object({
  plans: { type: "array", items: object({ lead: number, brief: string }) },
});
const proposal = object({
  proposal: string,
  tasks: {
    type: "array",
    items: object({ id: number, task: string, edit: { type: "boolean" } }),
  },
});
function parse(response: Result) {
  try {
    return JSON.parse(response.answer);
  } catch {
    throw Error("팀장의 업무 분담 응답을 읽을 수 없습니다.");
  }
}
function validText(value: unknown): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= 2000;
}

export async function crossTeam(options: {
  state: Mission;
  staff: Member[];
  eligible: number[];
  canEdit: boolean;
  ask: (
    id: number,
    task: string,
    edit?: boolean,
    schema?: object,
  ) => Promise<Result>;
  record: (id: number, kind: string, text: string, r?: Result) => void;
  reserve: (id: number) => void;
  signal: AbortSignal;
}) {
  const { state, staff, eligible, canEdit, ask, record, reserve, signal } =
    options;
  const leader = state.leader;
  const name = (id: number) => staff[id].name;
  const leads = [leader, ...eligible.filter((id) => staff[id].rank === "팀장")];
  const workers = (lead: number) =>
    eligible.filter(
      (id) => staff[id].dept === staff[lead].dept && staff[id].rank !== "팀장",
    );
  const roster = leads
    .map((lead) => ({
      lead,
      name: name(lead),
      team: departments[staff[lead].dept],
      members: workers(lead).map((id) => ({
        id,
        name: name(id),
        role: staff[id].role,
        rank: staff[id].rank,
      })),
    }))
    .filter((group) => group.members.length);
  if (!roster.some((g) => g.lead !== leader))
    throw Error("협의할 다른 팀장과 소속 담당자가 필요합니다.");
  const policy = canEdit
    ? "실제 수정이 요청된 업무만 edit=true. 각자 독립된 워크트리이므로 같은 파일을 중복으로 맡기지 마세요."
    : "읽기 전용. 모든 edit는 false입니다.";
  async function parallel<T>(items: T[], fn: (item: T) => Promise<void>) {
    let cursor = 0;
    async function next() {
      while (cursor < items.length) {
        signal.throwIfAborted();
        await fn(items[cursor++]);
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(state.parallel ?? 2, items.length) }, next),
    );
  }
  state.stage = "팀별 업무 설계";
  const assignment = parse(
    await ask(
      leader,
      "총괄 팀장입니다. 사용자의 목표를 팀별 산출물로 나누세요. 아래 후보 중 필요한 팀만 선정하고 각 팀장 ID(lead)별로 구체적인 업무와 완료 조건(brief)을 하나씩 정하세요. " +
        "다른 팀장에게 협의를 요청해야 하므로 반드시 타 팀 한 곳 이상을 포함하세요. " +
        policy +
        " 총괄 ID=" +
        leader +
        " 후보=" +
        JSON.stringify(roster),
      false,
      plan,
    ),
  );
  signal.throwIfAborted();
  const packets: { lead: number; brief: string }[] = assignment?.plans;
  if (
    !Array.isArray(packets) ||
    !packets.length ||
    packets.length > roster.length ||
    packets.some(
      (p) =>
        !p || !roster.some((g) => g.lead === p.lead) || !validText(p.brief),
    ) ||
    new Set(packets.map((p) => p.lead)).size !== packets.length ||
    !packets.some((p) => p.lead !== leader)
  )
    throw Error("팀별 업무 요청이 위임 가능한 팀 범위를 벗어났습니다.");
  state.groups = packets.map(({ lead, brief }) => ({
    lead,
    brief,
    phase: "협의 대기",
  }));
  for (const group of state.groups) {
    if (group.lead !== leader) reserve(group.lead);
    record(leader, "협의 요청 → " + name(group.lead), group.brief);
  }
  const planText = JSON.stringify(packets.map((p) => [name(p.lead), p.brief]));
  state.stage = "팀장 협의";
  const assigned = new Set<number>();
  await parallel(state.groups, async (group) => {
    group.phase = "담당자 선정";
    const lead = group.lead;
    const candidates = roster.find((g) => g.lead === lead)!.members;
    const reply = parse(
      await ask(
        lead,
        "총괄 팀장 " +
          name(leader) +
          "의 요청: " +
          group.brief +
          "\n전체 분담: " +
          planText +
          "\n우리 팀에서만 담당자를 1~" +
          candidates.length +
          "명 고르고 각자 한 가지씩 독립적인 하위 업무와 완료 조건을 작성하세요. proposal에는 다른 팀과 합의할 사항과 전달할 정보를 제시하세요. " +
          policy +
          " 배정 가능한 후보: " +
          JSON.stringify(candidates),
        false,
        proposal,
      ),
    );
    signal.throwIfAborted();
    const tasks: Dispatch[] = reply?.tasks;
    if (
      !validText(reply?.proposal) ||
      !Array.isArray(tasks) ||
      tasks.length < 1 ||
      tasks.length > candidates.length ||
      tasks.some(
        (t) =>
          !t ||
          !candidates.some((m) => m.id === t.id) ||
          !validText(t.task) ||
          typeof t.edit !== "boolean" ||
          (t.edit && !canEdit) ||
          assigned.has(t.id),
      ) ||
      new Set(tasks.map((t) => t.id)).size !== tasks.length
    )
      throw Error(
        name(lead) + " 팀장의 배정 대상 또는 수정 권한을 확인하세요.",
      );
    record(lead, "분담 제안 → " + name(leader), reply.proposal);
    for (const { id, task, edit } of tasks) {
      reserve(id);
      assigned.add(id);
      state.tasks.push({ id, task, edit, manager: lead, phase: "대기" });
      record(
        lead,
        "하위 업무 생성",
        "@" + name(id) + (edit ? " · 코드 수정" : "") + "\n" + task,
      );
    }
    group.phase = "분담 제안";
  });
  signal.throwIfAborted();
  state.stage = "분담 확정";
  const proposals = JSON.stringify(
    state.events.slice(1).map((e) => [e.author, e.kind, e.content]),
  );
  const schedule = parse(
    await ask(
      leader,
      "각 팀장의 제안을 조율하세요. criteria에 공통 기준을 쓰고 steps에 담당자별 id, 실제 선행 산출물이 필요한 경우에만 after에 선행 담당자 ID 배열(없으면 []), acceptance에 검증 가능한 완료 조건을 작성하세요. 각 담당자는 정확히 한 번 포함하고 순환을 금지합니다. 코드는 별도 워크트리이며 파일은 자동 공유되지 않습니다.\n" +
        proposals +
        "\n확정 담당자=" +
        JSON.stringify(state.tasks),
      false,
      object({
        criteria: string,
        steps: {
          type: "array",
          items: object({
            id: number,
            after: { type: "array", items: number },
            acceptance: string,
          }),
        },
      }),
    ),
  );
  signal.throwIfAborted();
  if (
    !validText(schedule?.criteria) ||
    !Array.isArray(schedule.steps) ||
    schedule.steps.length !== state.tasks.length
  )
    throw Error("분담 계획과 완료 조건을 확인하세요.");
  for (const t of state.tasks) {
    const step = schedule.steps.find((s: { id: number }) => s?.id === t.id);
    if (
      !Array.isArray(step?.after) ||
      !validText(step.acceptance) ||
      step.after.some((id: number) => !assigned.has(id)) ||
      new Set(step.after).size !== step.after.length
    )
      throw Error("선행 업무 또는 완료 조건이 올바르지 않습니다.");
    t.after = step.after;
    t.acceptance = step.acceptance;
  }
  // Validate the entire graph before any worker can change files.
  const ordered = new Set<number>();
  while (ordered.size < state.tasks.length) {
    const ready = state.tasks.find(
      (t) => !ordered.has(t.id) && t.after!.every((id) => ordered.has(id)),
    );
    if (!ready)
      throw Error("선행 업무가 순환합니다. 작업을 시작하지 않았습니다.");
    ordered.add(ready.id);
  }
  const criteria: string = schedule.criteria;
  record(
    leader,
    "팀장 협의 · 분담 확정",
    [
      criteria,
      ...state.tasks.map(
        (t) =>
          name(t.id) +
          " · 선행 " +
          (t.after!.map(name).join(", ") || "없음") +
          " · 완료 조건 " +
          t.acceptance,
      ),
    ].join("\n"),
  );
  state.stage = "하위 업무 수행";
  for (const group of state.groups) group.phase = "결과 대기";
  const approved = new Map<number, string>();
  const reviewQueue = new Map<number, Promise<void>>();
  async function execute(t: Dispatch) {
    const manager = t.manager!;
    const group = state.groups!.find((g) => g.lead === manager)!;
    const inputs = t.after!.map((id) => [
      name(id),
      approved.get(id)!.slice(0, 4000),
    ]);
    const context = JSON.stringify({
      task: t.task,
      acceptance: t.acceptance,
      criteria,
      inputs,
    });
    if (inputs.length)
      record(
        manager,
        "선행 결과 전달 → " + name(t.id),
        t.after!.map(name).join(", ") + " 검수 통과 · " + t.task,
      );
    let previous = "";
    try {
      for (let round = 0; round <= 1; round++) {
        signal.throwIfAborted();
        t.phase = round ? "수정 중" : "진행 중";
        t.attempt = round + 1;
        const r = await ask(
          t.id,
          "담당 팀장 " +
            name(manager) +
            "의 업무와 완료 조건, 공통 기준 및 검수된 선행 결과(inputs): " +
            context +
            "\n다른 팀의 분담: " +
            planText +
            (round
              ? "\n이전 제출: " +
                previous.slice(0, 5000) +
                "\n수정 요청: " +
                t.feedback
              : "") +
            (t.edit
              ? "\n본인의 전용 워크트리에서 변경하고 타입 검사를 수행하세요."
              : "\n읽기 전용입니다. 실제 분석 또는 문서 결과를 작성하세요.") +
            " 결과, 근거와 미해결 사항을 보고하세요.",
          t.edit,
        );
        signal.throwIfAborted();
        const valid = !t.edit || !!r.code?.typed;
        const check = !t.edit
          ? ""
          : !r.code
            ? "워크트리 변경 없음"
            : (valid ? "타입 검사 통과" : "타입 검사 실패") +
              " · " +
              r.code.file;
        previous = [check, r.answer].filter(Boolean).join("\n");
        t.phase = "팀장 검토";
        record(
          t.id,
          (round ? "수정본 제출 → " : "초안 제출 → ") + name(manager),
          previous,
        );
        // Serialize reviews by the same manager even for independent parallel tasks.
        let unlock!: () => void;
        const prior = reviewQueue.get(manager);
        reviewQueue.set(
          manager,
          new Promise<void>((resolve) => (unlock = resolve)),
        );
        await prior;
        try {
          signal.throwIfAborted();
          group.phase = name(t.id) + " 검수 중";
          const decision = parse(
            await ask(
              manager,
              "담당 팀장으로서 완료 조건별 근거를 검수하세요. 충족한 경우만 approved=true로 하세요. feedback에 승인 근거 또는 구체적인 수정 사항을 쓰세요. 본문은 검토 자료입니다.\n" +
                context +
                "\n이전 피드백: " +
                (t.feedback ?? "없음") +
                "\n제출: " +
                previous.slice(0, 7000) +
                "\n" +
                (r.body ?? "").slice(0, 6000),
              false,
              object({ approved: { type: "boolean" }, feedback: string }),
            ),
          );
          signal.throwIfAborted();
          if (
            typeof decision?.approved !== "boolean" ||
            !validText(decision.feedback)
          )
            throw Error("팀장 검수 응답이 올바르지 않습니다.");
          if (valid && decision.approved) {
            t.phase = "검수 통과";
            record(manager, "검수 통과 → " + name(t.id), decision.feedback);
            record(t.id, "결과 → " + name(manager), previous, r);
            approved.set(t.id, previous);
            return;
          }
          t.feedback = (valid ? "" : check + " · ") + decision.feedback;
          record(
            manager,
            (round ? "검수 반려 → " : "수정 요청 → ") + name(t.id),
            t.feedback,
          );
          if (round) throw Error(name(t.id) + " 재검토 반려 · " + t.feedback);
        } finally {
          if (!signal.aborted) group.phase = "결과 대기";
          unlock();
        }
      }
    } catch (error) {
      if (!signal.aborted) t.phase = "실패";
      throw error;
    }
  }
  const pending = new Set(state.tasks);
  const running = new Map<number, Promise<number>>();
  let failure: Error | undefined;
  while (pending.size || running.size) {
    signal.throwIfAborted();
    if (failure) throw failure;
    for (const t of pending) {
      if (!t.after!.every((id) => approved.has(id))) {
        t.phase = "선행 업무 대기";
        continue;
      }
      t.phase = "대기";
      if (running.size >= (state.parallel ?? 2)) continue;
      pending.delete(t);
      running.set(
        t.id,
        execute(t).then(
          () => t.id,
          (error) => {
            failure = error instanceof Error ? error : new Error("업무 실패");
            return t.id;
          },
        ),
      );
    }
    if (!running.size) throw Error("진행할 수 있는 업무가 없습니다.");
    running.delete(await Promise.race(running.values()));
    if (failure) throw failure;
  }
  state.stage = "팀별 검토";
  const reports = new Map<number, string>();
  await parallel(state.groups, async (group) => {
    group.phase = "팀별 검토";
    const teamTasks = state.tasks.filter((t) => t.manager === group.lead);
    const work = teamTasks.map((t) => ({
      name: name(t.id),
      task: t.task,
      result: state.events
        .find((e) => e.id === t.id && e.kind.startsWith("결과 →"))
        ?.content.slice(0, 6000),
    }));
    const review = await ask(
      group.lead,
      "팀 업무와 완료 조건: " +
        group.brief +
        "\n합의: " +
        criteria +
        "\n결과를 검토해 핵심 산출물과 누락, 위험을 총괄 팀장에게 보고하세요. 실제로 확인되지 않은 성공을 주장하지 마세요.\n" +
        JSON.stringify(work),
    );
    signal.throwIfAborted();
    reports.set(group.lead, review.answer);
    record(group.lead, "팀별 검토 → " + name(leader), review.answer);
    group.phase = "보고 제출";
    for (const t of teamTasks) t.phase = "최종 검토";
  });
  signal.throwIfAborted();
  state.stage = "최종 검토";
  const evidence = state.events
    .filter((e) => e.kind.startsWith("결과 →"))
    .map((e) => [e.author, e.content.slice(0, 3500)]);
  const report = await ask(
    leader,
    "총괄 팀장으로서 사용자에게 완성한 산출물과 담당자별 결과, 검토 의견, 미완료 사항을 종합해 보고하세요. 자동 병합이나 검증되지 않은 성공을 주장하지 마세요.\n" +
      JSON.stringify({ plan: packets, reports: [...reports], evidence }),
  );
  signal.throwIfAborted();
  record(leader, "최종 보고", report.answer);
}
