import { storage, readSaved, writeSaved } from "../storage";
import { track } from "../agents/live";
import { openMonitor } from "./monitor";
import { team } from "../agents/team";
import { staff } from "../staff";
import { storeThread } from "../agents/history";
import { measure, log, records, resources, save } from "../agents/records";
import type { Mission } from "../agents/mission";
import "./delegation.css";

const key = "chz-delegation";
function publish(job: Mission, token: string) {
  for (const m of job.measurements ?? []) measure(m);
  const room = "delegate," + token;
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
      const title = (e.code ? "[코드] " : "[팀 보고] ") + job.text;
      const body = e.body ?? e.content;
      records.unshift({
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
  stop.before(watch);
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
    let received = 0;
    let action = payload ? "start" : "status";
    status(payload ? "팀장에게 전달 중…" : "진행 중인 위임 확인 중…");
    while (token) {
      try {
        if (stopping) action = "stop";
        const response = await fetch("/api/delegation", {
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
            publish(last, token);
          }
          release();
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
        const ids = [job.leader, ...job.tasks.map((t) => t.id)];
        if (!job.busy) release();
        else
          for (const a of team) {
            if (job.tasks.length) a.candidate = false;
            if (ids.includes(a.id)) a.delegate(job.stage);
          }
        if (stopping && job.busy) continue;
        status(
          ids.map((id) => team[id].name).join(" · ") +
            "　/　" +
            job.stage +
            "　" +
            job.calls +
            "/8턴",
        );
      } catch {
        status("서버 재연결 중…");
      }
      if (token) await new Promise((resolve) => setTimeout(resolve, 850));
    }
  }
  if (token) void follow();
  start.onclick = () => {
    const dialog = document.createElement("dialog");
    dialog.className = "delegateForm";
    dialog.innerHTML = `<form><h2>팀장에게 위임</h2>
 <p>팀장이 담당자를 최대 두 명 선정합니다. 초안과 질문을 주고받은 뒤 팀장이 최종 보고서를 대표실에 제출합니다.</p>
 <label>팀장<select name="leader"></select></label>
 <label>담당자 범위<select name="scope"><option>전체 팀</option><option>팀장 소속 팀만</option></select></label>
 <small class="candidates"></small>
 <label>업무 지시<textarea required maxlength="800" rows="5" autofocus placeholder="목표와 원하는 결과물을 알려주세요"></textarea></label>
 <label><input type="checkbox"> 담당자의 전용 워크트리에서 코드 수정 허용</label>
 <p>Claude Code 팀원은 Claude를, 그 외 팀원은 Codex를 사용합니다. 최대 8턴이 소요됩니다. 자동 병합은 하지 않습니다.</p>
 <div class="actions"><button type="button">취소</button><button class="primary">위임 시작</button></div></form>`;
    document.body.append(dialog);
    const form = dialog.querySelector("form")!;
    const [lead, scope] = dialog.querySelectorAll("select");
    const text = dialog.querySelector("textarea")!;
    const free = team.filter((a) => a.placed && !a.busy);
    for (const a of free)
      lead.add(
        new Option(
          a.name + " · " + a.role + " · " + a.department,
          String(a.id),
        ),
      );
    const mention = free.find((a) => box.value.startsWith("@" + a.name + " "));
    const chosen =
      mention ??
      free.find(
        (a) => String(a.id) === localStorage.getItem(key + "-leader"),
      ) ??
      free.find((a) => a.role.includes("팀장")) ??
      free.find((a) => a.id === 1) ??
      free[0];
    if (chosen) lead.value = String(chosen.id);
    text.value = mention ? box.value.slice(mention.name.length + 2) : box.value;
    function candidates() {
      const pool = free.filter(
        (a) =>
          !a.busy &&
          a.placed &&
          a.id !== Number(lead.value) &&
          (!scope.selectedIndex ||
            a.department === team[Number(lead.value)].department),
      );
      dialog.querySelector("small")!.textContent = pool.length
        ? "후보 · " + pool.map((a) => a.name).join(", ")
        : "참여 가능한 팀원이 없습니다.";
      dialog.querySelector<HTMLButtonElement>(".primary")!.disabled =
        !pool.length || !lead.value || team[Number(lead.value)].busy;
      return pool;
    }
    form.onchange = candidates;
    candidates();
    dialog.querySelector("button")!.onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    form.onsubmit = (e) => {
      e.preventDefault();
      const pool = candidates();
      if (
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
      localStorage.setItem(key + "-leader", lead.value);
      for (const a of pool) a.candidate = true;
      team[leader].delegate("업무 분담");
      dialog.close();
      show();
      void follow({
        leader,
        staff,
        pool: pool.map((a) => a.id),
        text: text.value.trim(),
        development: dialog.querySelector("input")!.checked,
      });
    };
    dialog.showModal();
  };
}
