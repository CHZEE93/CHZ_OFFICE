import { api, scoped } from "../project";
import { storage, readSaved, writeSaved } from "../storage";
import { track } from "../agents/live";
import { openMonitor } from "./monitor";
import { team } from "../agents/team";
import { staff } from "../staff";
import { storeThread } from "../agents/history";
import { measure, log, records, resources, save } from "../agents/records";
import type { Mission, Interrupted } from "../agents/mission";
import "./delegation.css";

const key = "chz-delegation";
function publish(job: Mission, token: string) {
  for (const m of job.measurements ?? []) measure(m);
  const room = "delegate," + token;
  if (
    !job.busy &&
    job.stage !== "보고 완료" &&
    !job.events.some((e) => e.kind === "최종 보고")
  ) {
    const issues = readSaved<Interrupted[]>("mission-issues", []);
    if (!issues.some((item) => item.room === room)) {
      issues.unshift({
        room,
        leader: job.leader,
        text: job.text,
        stage: job.stage,
        reason: job.events.at(-1)?.content ?? "",
        tasks: (job.tasks ?? []).filter(
          (t) => !job.events.some((e) => e.id === t.id && e.code),
        ),
      });
      writeSaved("mission-issues", issues);
    }
  }
  const audience = job.events[0].author + " 팀장";

  for (const e of job.events) {
    const source = (e.engine || "Codex") + " · 팀 위임";
    const a = team[e.id];
    if (a.messages.some((m) => m.room === room && m.at === e.at)) continue;
    const user = e.kind === "지시";
    a.messages.push({
      role: user ? "user" : "assistant",
      at: e.at,
      content: e.content,
      kind: e.kind,
      author: user ? "나" : e.author,
      room,
      audience,
      source,
      live: true,
    });
    storeThread(a.id, a.messages, a.contextStart);
    log(e.author, e.kind, e.at);
    if (e.kind === "최종 보고" || e.code) {
      const task = job.tasks?.find((t) => t.id === e.id);
      const title = e.code
        ? "[코드] " + (task?.task ?? job.text)
        : "[팀 보고] " + job.text;
      const body = e.body ?? e.content;
      records.unshift({
        room,
        contributions:
          e.kind === "최종 보고"
            ? job.tasks
                .filter(
                  (t) =>
                    !job.events.some(
                      (event) => event.id === t.id && event.code,
                    ),
                )
                .map((t) => ({
                  id: t.id,
                  task: t.task,
                  author: team[t.id].name,
                  manager: t.manager != null ? team[t.manager].name : undefined,
                }))
            : undefined,
        agent: e.id,
        author: e.author,
        at: e.at,
        title,
        body,
        code: e.code,
        source,
        status: "승인 대기",
        tokens: null,
      });
      resources.unshift({ title, body, origin: e.author + " · " + source });
      save();
    }
  }
}
export function initDelegation(
  root: HTMLElement,
  box: HTMLTextAreaElement,
  show: () => void,
) {
  const start = root.querySelector<HTMLButtonElement>(".assign")!;
  start.textContent = "팀장에게 위임";
  const bar = document.createElement("div");
  bar.className = "missionBar";
  bar.innerHTML = '<span role="status"></span><button>전체 중단</button>';
  bar.hidden = true;
  root.querySelector(".readerHead")!.after(bar);
  const stop = bar.querySelector("button")!;
  const watch = document.createElement("button");
  watch.textContent = "실시간 로그";
  watch.onclick = () => openMonitor();
  const board = document.createElement("button");
  board.textContent = "칸반 보기";
  board.onclick = () => document.getElementById("kanban")!.click();
  stop.before(board, watch);
  let token = storage.getItem(key) || "",
    stopping = false;
  function status(text: string) {
    bar.hidden = false;
    bar.querySelector("span")!.textContent = text;
    start.disabled = !!token;
    stop.hidden = !token;
    stop.disabled = stopping;
    window.dispatchEvent(new Event("thread-update"));
  }
  function release() {
    for (const a of team) {
      a.candidate = false;
      if (a.delegation) a.delegate("");
    }
    token = "";
    storage.removeItem(key);
    storage.removeItem("mission-progress");
    stopping = false;
  }
  stop.onclick = () => {
    stopping = true;
    status("중단 요청 중…");
  };
  async function follow(payload?: object) {
    let received = 0,
      lastState = "";
    let action = payload ? "start" : "status";
    status(payload ? "팀장에게 전달 중…" : "진행 중인 위임 확인 중…");
    while (token) {
      try {
        if (stopping) action = "stop";
        const response = await api("/api/delegation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            action,
            ...(action === "start" ? payload : {}),
          }),
          signal: AbortSignal.timeout(10000),
        });
        const job: Mission & { error?: string } = await response.json();
        if (!response.ok) {
          const last = readSaved<Mission | undefined>(
            "mission-progress",
            undefined,
          );
          if (last && last.busy) {
            const entry = last.events[0];
            last.events.push({
              ...entry,
              at: Math.max(Date.now(), last.events.at(-1)!.at + 1),
              kind: "연결 끊김",
              content:
                "위임 중단 · 마지막 단계 " +
                last.stage +
                " · 자동 재실행하지 않습니다. 작업 내역을 확인하고 다시 위임하세요.",
            });
            last.busy = false;
            last.stage = "연결 끊김";
            publish(last, token);
          }
          release();
          window.dispatchEvent(new Event("office-update"));
          status(job.error || "위임 요청을 처리하지 못했습니다.");
          return;
        }
        action = "status";
        if (job.busy) writeSaved("mission-progress", job);
        publish(job, token);
        const events = job.activity ?? [];
        for (const e of events.slice(received)) {
          track(e.id, e.detail, e.at, "위임");
          log(team[e.id].name, e.detail, e.at);
        }
        received = events.length;
        const ids = [
          ...new Set([
            job.leader,
            ...(job.groups ?? []).map((g) => g.lead),
            ...job.tasks.map((t) => t.id),
          ]),
        ];
        if (!job.busy) release();
        else
          for (const a of team) {
            if (job.tasks.length && job.stage !== "팀장 협의")
              a.candidate = false;
            const phase = job.tasks.find((t) => t.id === a.id)?.phase;
            if (ids.includes(a.id))
              a.delegate(
                a.id === job.leader
                  ? job.stage
                  : (phase ??
                      job.groups?.find((g) => g.lead === a.id)?.phase ??
                      job.stage),
              );
          }
        const signature = JSON.stringify([
          job.busy,
          job.stage,
          job.tasks,
          job.groups,
          job.events.length,
        ]);
        if (lastState !== signature) {
          lastState = signature;
          window.dispatchEvent(new Event("office-update"));
        }
        if (stopping && job.busy) continue;
        status(
          team[job.leader].name +
            " 팀장 · " +
            ids.length +
            "명 · 하위 업무 " +
            job.tasks.length +
            "건" +
            "　/　" +
            job.stage +
            "　" +
            job.calls +
            "/" +
            (job.limit ?? 8) +
            "턴",
        );
      } catch {
        status("서버 재연결 중…");
      }
      if (token) await new Promise((resolve) => setTimeout(resolve, 850));
    }
  }
  if (token) {
    const saved = readSaved<Mission | null>("mission-progress", null);
    if (saved)
      for (const a of team) {
        if (
          a.id === saved.leader ||
          saved.tasks?.some((t) => t.id === a.id) ||
          saved.groups?.some((g) => g.lead === a.id)
        )
          a.delegate(saved.stage);
        else if (!saved.tasks?.length || saved.stage === "팀장 협의")
          a.candidate = true;
      }
    void follow();
  }
  start.onclick = () => {
    const dialog = document.createElement("dialog");
    dialog.className = "delegateForm";
    dialog.innerHTML = `<form><h2>팀장에게 위임</h2>
 <p class="explain"></p>
 <label>팀장<select name="leader"></select></label>
 <div class="scopeRow"><label>협업 방식<select name="scope"><option>팀장 간 자동 협업</option><option>팀장 소속 팀만</option><option>전체 팀 직접 배정</option></select></label>
 <label>동시 실행<select name="parallel"><option value="2">최대 2명</option><option value="1">한 명씩</option></select></label></div>
 <small class="candidates"></small>
 <label>업무 지시<textarea required maxlength="800" rows="3" autofocus placeholder="목표와 원하는 결과물을 알려주세요"></textarea></label>
 <label><input type="checkbox"> 담당자의 전용 워크트리에서 코드 수정 허용</label>
 <p>Claude Code 팀원은 Claude를, 그 외 팀원은 Codex를 사용합니다. 자동 병합은 하지 않습니다.</p>
 <div class="actions"><button type="button">취소</button><button class="primary">위임 시작</button></div></form>`;
    document.body.append(dialog);
    const form = dialog.querySelector("form")!;
    const [lead, scope, parallel] = dialog.querySelectorAll("select");
    const text = dialog.querySelector("textarea")!;
    const free = team.filter((a) => a.placed && !a.busy);
    const leaders = free.filter((a) => staff[a.id].rank === "팀장");
    for (const a of leaders)
      lead.add(
        new Option(
          a.name + " · " + a.role + " · " + a.department,
          String(a.id),
        ),
      );
    const mention = leaders.find((a) =>
      box.value.startsWith("@" + a.name + " "),
    );
    const chosen =
      mention ??
      leaders.find(
        (a) => String(a.id) === localStorage.getItem(scoped(key + "-leader")),
      ) ??
      leaders.find((a) => a.id === 1) ??
      leaders[0];
    if (chosen) lead.value = String(chosen.id);
    text.value = mention ? box.value.slice(mention.name.length + 2) : box.value;
    function candidates() {
      const cross = scope.selectedIndex === 0;
      parallel.parentElement!.hidden = !cross;
      dialog.querySelector(".explain")!.textContent = cross
        ? "총괄 팀장이 다른 팀장과 협의한 뒤 칸반에 최대 6건을 생성합니다. 선행 업무가 검수를 통과하면 결과를 다음 담당자에게 전달합니다. 업무별 자동 수정 1회, 최대 33턴입니다."
        : "선택한 팀장이 직접 최대 두 명을 배정합니다. 동료 검토와 최종 보고까지 최대 8턴입니다.";
      const groups = leaders.filter(
        (l) =>
          !l.busy &&
          free.some(
            (a) =>
              !a.busy &&
              a.department === l.department &&
              staff[a.id].rank !== "팀장",
          ),
      );
      const external = groups.some((l) => l.id !== Number(lead.value));
      const pool = free.filter(
        (a) =>
          !a.busy &&
          a.placed &&
          a.id !== Number(lead.value) &&
          (!cross || groups.some((l) => l.department === a.department)) &&
          (scope.selectedIndex !== 1 ||
            a.department === team[Number(lead.value)].department),
      );
      dialog.querySelector("small")!.textContent = !lead.value
        ? "위임 가능한 팀장이 없습니다. 팀원 관리에서 직급과 작업 상태를 확인하세요."
        : cross && !external
          ? "다른 팀의 팀장과 담당자가 필요합니다. 직접 배정도 가능합니다."
          : pool.length
            ? cross
              ? "참여 가능 · " +
                groups.map((l) => l.department + " " + l.name).join(", ")
              : "후보 · " + pool.map((a) => a.name).join(", ")
            : "참여 가능한 팀원이 없습니다.";
      dialog.querySelector<HTMLButtonElement>(".primary")!.disabled =
        (cross && !external) ||
        !pool.length ||
        !lead.value ||
        team[Number(lead.value)].busy;
      return cross && !external ? [] : pool;
    }
    form.onchange = candidates;
    candidates();
    dialog.querySelector("button")!.onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    form.onsubmit = (e) => {
      e.preventDefault();
      const pool = candidates();
      if (
        !lead.value ||
        !pool.length ||
        !text.value.trim() ||
        token ||
        team[Number(lead.value)].busy
      )
        return;
      const leader = Number(lead.value);
      token = crypto.randomUUID();
      storage.setItem(key, token);
      writeSaved("mission-progress", {
        leader,
        text: text.value.trim(),
        busy: true,
        stage: "요청 전달",
        tasks: [],
        calls: 0,
        events: [
          {
            id: leader,
            author: team[leader].name,
            kind: "지시",
            content: text.value.trim(),
            at: Date.now(),
          },
        ],
      });
      localStorage.setItem(scoped(key + "-leader"), lead.value);
      for (const a of pool) a.candidate = true;
      team[leader].delegate("업무 분담");
      dialog.close();
      show();
      void follow({
        leader,
        mode: scope.selectedIndex === 0 ? "cross" : "direct",
        parallel: scope.selectedIndex === 0 ? Number(parallel.value) : 2,
        staff,
        pool: pool.map((a) => a.id),
        text: text.value.trim(),
        development: dialog.querySelector("input")!.checked,
      });
    };
    dialog.showModal();
  };
}
