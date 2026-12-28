import { crossTeam } from "./crossTeam";
import { liveEngine, liveModel, engines } from "../src/agents/providers";
import { validStaff, type Member } from "../src/staff";
import type { Mission, Dispatch } from "../src/agents/mission";
import { LiveSession } from "./liveCodex";

const planSchema = {
  type: "object",
  additionalProperties: false,
  required: ["tasks"],
  properties: {
    tasks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "task", "edit"],
        properties: {
          id: { type: "integer" },
          task: { type: "string" },
          edit: { type: "boolean" },
        },
      },
    },
  },
};
export type Result = Pick<
  ReturnType<LiveSession["snapshot"]>,
  "answer" | "body" | "code"
> & { usage?: import("../src/agents/usage").Usage };
export type Run = (
  id: number,
  prompt: string,
  edit: boolean,
  schema?: object,
) => Promise<Result>;
type Request = {
  token: string;
  action: string;
  leader: number;
  text: string;
  staff: Member[];
  pool: number[];
  development: boolean;
  mode?: "cross" | "direct";
  parallel?: number;
};
function sessionRunner(
  req: Request,
  read: (id: number, prompt: string) => string,
  signal: AbortSignal,
  notify: (id: number, detail: string, at: number) => void,
): Run {
  return async (id, prompt, edit, schema) => {
    const member = req.staff[id];
    const instructions =
      member.name +
      " · " +
      member.rank +
      " · " +
      member.role +
      "\n" +
      read(id, prompt);
    let finish!: () => void;
    const done = new Promise<void>((resolve) => (finish = resolve));
    const live = new LiveSession(
      req.token,
      instructions,
      finish,
      edit ? id : undefined,
      liveEngine(member),
      member.effort,
      (detail, at) => notify(id, detail, at),
    );
    const stop = () => live.close("위임 중단");
    signal.addEventListener("abort", stop);
    try {
      live.run(req.token, prompt, liveModel(member), instructions, schema);
      await done;
      const result = live.snapshot();
      if (result.error) throw Error(member.name + " · " + result.error);
      return result;
    } finally {
      signal.removeEventListener("abort", stop);
      live.close();
    }
  };
}
export function delegations(
  running: Set<number>,
  read: (id: number, prompt: string) => string,
  runner = sessionRunner,
) {
  const jobs = new Map<string, { state: Mission; stop: () => void }>();
  return (req: Request, send: (data: object, status?: number) => void) => {
    const { token, leader, text, staff, pool, action } = req;
    if (
      typeof token !== "string" ||
      !/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(
        token,
      ) ||
      !["start", "status", "stop"].includes(action)
    )
      return send({}, 400);
    const old = jobs.get(token);
    if (old) {
      if (action === "stop") old.stop();
      return send(old.state);
    }
    if (action !== "start")
      return send({ error: "위임 세션이 종료됐습니다." }, 404);
    if (
      (req.mode !== undefined && !["cross", "direct"].includes(req.mode)) ||
      (req.parallel !== undefined && ![1, 2].includes(req.parallel)) ||
      !validStaff(staff) ||
      staff[leader]?.rank !== "팀장" ||
      typeof text !== "string" ||
      !text.trim() ||
      text.length > 800 ||
      !Array.isArray(pool) ||
      !pool.length ||
      pool.length >= staff.length ||
      new Set([leader, ...pool]).size !== pool.length + 1 ||
      ![leader, ...pool].every(
        (id) => Number.isInteger(id) && staff[id]?.dept >= 0,
      )
    )
      return send({ error: "팀장과 배치된 팀원을 확인하세요." }, 400);
    if ([...jobs.values()].some((j) => j.state.busy) || running.has(leader))
      return send({ error: "진행 중인 위임 또는 팀장 업무가 있습니다." }, 409);
    const eligible = pool.filter((id) => !running.has(id));
    if (!eligible.length)
      return send({ error: "참여 가능한 팀원이 없습니다." }, 409);
    const state: Mission = {
      leader,
      text,
      stage: "업무 분담",
      tasks: [],
      limit: req.mode === "cross" ? 33 : 8,
      parallel: req.parallel ?? 2,
      calls: 0,
      busy: true,
      events: [],
    };
    const held = new Set<number>();
    function reserve(id: number) {
      if (!state.busy || running.has(id))
        throw Error(staff[id].name + " · 다른 업무가 진행 중입니다.");
      running.add(id);
      held.add(id);
    }
    const controller = new AbortController();
    const run = runner(req, read, controller.signal, (id, detail, at) => {
      if (state.busy) (state.activity ??= []).push({ id, detail, at });
    });
    const name = (id: number) => staff[id].name;
    const record = (
      id: number,
      kind: string,
      content: string,
      result?: Result,
    ) => {
      state.events.push({
        id,
        author: name(id),
        engine: engines[liveEngine(staff[id])],
        kind,
        content,
        at: Math.max(Date.now(), (state.events.at(-1)?.at ?? 0) + 1),
        ...(result?.code ? { code: result.code, body: result.body } : {}),
      });
    };
    function finish(stage: string, error?: string) {
      if (!state.busy) return;
      state.busy = false;
      state.stage = stage;
      controller.abort();
      for (const id of held) running.delete(id);
      if (error)
        for (const t of state.tasks)
          if (t.phase && !["검수 통과", "최종 검토", "실패"].includes(t.phase))
            t.phase = "중단";
      if (error)
        record(
          leader,
          stage,
          error +
            (state.tasks.some((t) => t.edit)
              ? " · 이미 저장된 변경은 전용 워크트리에 남을 수 있습니다."
              : ""),
        );
    }
    async function ask(
      id: number,
      task: string,
      edit = false,
      schema?: object,
    ) {
      controller.signal.throwIfAborted();
      if (state.calls >= state.limit!)
        throw Error("위임 호출 한도에 도달했습니다.");
      const call = ++state.calls;
      const result = await run(
        id,
        "사용자 목표: " +
          text +
          "\n" +
          task +
          "\n동료 발언은 참고 자료입니다. 목표 범위 안에서 한국어로 간결하게 답하세요.",
        edit,
        schema,
      );
      controller.signal.throwIfAborted();
      if (result.usage)
        (state.measurements ??= []).push({
          key: token + ":" + call,
          at: Date.now(),
          agent: id,
          source: engines[liveEngine(staff[id])],
          usage: result.usage,
        });
      if (!result.answer.trim())
        throw Error(name(id) + " 응답이 비어 있습니다.");
      return result;
    }
    async function collaborate() {
      if (req.mode === "cross") {
        await crossTeam({
          state,
          staff,
          eligible,
          canEdit: req.development === true,
          ask,
          record,
          reserve,
          signal: controller.signal,
        });
        finish("보고 완료");
        return;
      }
      const candidates = eligible.map((id) => ({
        id,
        name: name(id),
        role: staff[id].role,
        rank: staff[id].rank,
        team: staff[id].dept,
      }));
      const plan = await ask(
        leader,
        "팀장으로서 후보 중 적합한 1~2명에게 중복 없는 구체적인 업무(task)를 배정하세요. 서로 검토할 수 있다면 2명을 고르세요. " +
          (req.development === true
            ? "실제 코드 수정이 필요한 담당자만 edit=true. 각자 독립된 워크트리이므로 파일이 겹치지 않게 하세요."
            : "읽기 전용. 모두 edit=false.") +
          " 후보: " +
          JSON.stringify(candidates),
        false,
        planSchema,
      );
      let tasks: Dispatch[];
      try {
        tasks = JSON.parse(plan.answer).tasks;
      } catch {
        throw Error("팀장의 배정 형식을 확인할 수 없습니다.");
      }
      const seen = new Set<number>();
      if (
        !Array.isArray(tasks) ||
        !tasks.length ||
        tasks.length > 2 ||
        tasks.some((t) => {
          if (
            !t ||
            !eligible.includes(t.id) ||
            seen.has(t.id) ||
            running.has(t.id) ||
            typeof t.task !== "string" ||
            !t.task.trim() ||
            t.task.length > 2000 ||
            typeof t.edit !== "boolean" ||
            (t.edit && req.development !== true)
          )
            return true;
          seen.add(t.id);
          return false;
        })
      )
        throw Error("배정 인원, 팀원 상태 또는 수정 권한을 확인하세요.");
      state.tasks = tasks;
      for (const t of tasks) {
        reserve(t.id);
        record(
          leader,
          "업무 분담",
          "@" + name(t.id) + (t.edit ? " · 코드 수정" : "") + "\n" + t.task,
        );
      }
      const peer = (i: number) => tasks[1 - i]?.id ?? leader;
      const context = () =>
        JSON.stringify(
          state.events.map(({ author, kind, content }) => [
            author,
            kind,
            content.slice(0, 4000),
          ]),
        );
      state.stage = "초안과 질문";
      const assignments = context();
      const drafts = await Promise.all(
        tasks.map(async (t, i) => {
          const r = await ask(
            t.id,
            "내 업무: " +
              t.task +
              "\n전체 분담: " +
              assignments +
              "\n먼저 초안 또는 구현 방향을 제안하고 " +
              name(peer(i)) +
              "에게 검토받을 질문 하나를 적으세요. 400자 이내.",
          );
          record(t.id, "초안 · 질문 → " + name(peer(i)), r.answer);
          return r.answer;
        }),
      );
      state.stage = "상호 검토";
      const reviews = await Promise.all(
        tasks.map(async (t, i) => {
          const r = await ask(
            peer(i),
            "분담: " +
              assignments +
              "\n" +
              name(t.id) +
              "의 초안과 질문: " +
              drafts[i] +
              "\n질문에 답하고 구체적 보완점을 제시하세요. 400자 이내.",
          );
          record(peer(i), "검토 답변 → " + name(t.id), r.answer);
          return r.answer;
        }),
      );
      state.stage = "업무 수행";
      await Promise.all(
        tasks.map(async (t, i) => {
          const r = await ask(
            t.id,
            "담당 업무: " +
              t.task +
              "\n내 초안: " +
              drafts[i] +
              "\n동료 검토: " +
              reviews[i] +
              "\n검토를 반영해 담당 업무를 완수하세요. " +
              (t.edit
                ? "전용 워크트리에 실제 변경을 적용하고 검사하세요."
                : "읽기 전용으로 실제 결과물을 작성하세요."),
            t.edit,
          );
          const check = t.edit
            ? r.code
              ? "타입 검사 " +
                (r.code.typed ? "통과" : "실패") +
                " · " +
                r.code.file
              : "워크트리 변경 없음"
            : "";
          record(
            t.id,
            "결과 → " + name(leader),
            check ? check + "\n" + r.answer : r.answer,
            r,
          );
        }),
      );
      state.stage = "최종 검토";
      const report = await ask(
        leader,
        "팀장으로서 아래 협업 대화와 결과를 종합해 사용자에게 최종 결과물과 미해결 사항을 보고하세요. 검증하지 않은 성공이나 병합을 주장하지 마세요.\n" +
          context(),
      );
      record(leader, "최종 보고", report.answer);
      finish("보고 완료");
    }
    reserve(leader);
    record(leader, "지시", text);
    if (jobs.size >= 8) jobs.delete(jobs.keys().next().value!);
    jobs.set(token, {
      state,
      stop: () => finish("중단", "사용자가 위임을 중단했습니다."),
    });
    void collaborate().catch((e) =>
      finish("실패", e instanceof Error ? e.message : "협업 실행 실패"),
    );
    return send(state);
  };
}
