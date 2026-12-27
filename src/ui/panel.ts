import { openMonitor } from "./monitor";
import { label } from "../agents/providers";
import { liveBar } from "./liveBar";
import { enabled, sessions } from "../agents/live";
import { initLiveGroup } from "./liveGroup";
import { staff } from "../staff";
import { departments } from "../staff";
import { Agent, team } from "../agents/team";
import { activity, resources } from "../agents/records";
import { Actor, sprite } from "../world/actors";
const panel = document.querySelector("aside")!;
panel.innerHTML = `<div class="top"><h2>오피스 팀 <small></small></h2><button id="manage">팀원 관리</button><button id="hide" aria-label="패널 닫기">×</button></div>
<div class="filters"></div><div class="roster"></div><p id="emptyTeam" hidden>배치된 팀원이 없습니다.</p>
<div class="chat" hidden><div class="top"><strong></strong><button id="expandChat" aria-label="대화 모드로 열기" title="대화 모드로 열기">⤢</button><button aria-label="대화 닫기">×</button></div>
<div class="messages" aria-live="polite"></div><div class="liveBar" hidden></div>
<form><input maxlength="800" aria-label="메시지" placeholder="메시지를 입력하세요" autocomplete="off"><button>전송</button></form></div>
<button id="liveOpen"></button><button id="monitorOpen">실시간 작업 기록 ↗</button>
<nav><button aria-pressed="true">작업 로그</button><button aria-pressed="false">자료 <span>0</span></button></nav>
<div class="logs"></div>
<div class="library" hidden><label>＋ 파일 열기 (.txt, .md)<input type="file" accept=".txt,.md"></label><p id="hint">답변은 이 브라우저에 보관돼요. 직접 연 파일은 새로고침하면 사라져요.</p><div id="docs"></div></div>`;
const el = <T extends HTMLElement = HTMLElement>(q: string) =>
  panel.querySelector<T>(q)!;
const chat = el(".chat"),
  input = el<HTMLInputElement>("form input"),
  form = el<HTMLFormElement>("form"),
  messages = el(".messages"),
  logs = el(".logs"),
  library = el(".library");
const tabs = panel.querySelectorAll("nav button");
const renderLive = liveBar(el(".liveBar"), input);
el("#monitorOpen").onclick = () => openMonitor(active?.id);
el("#liveOpen").onclick = initLiveGroup(open);
tabs.forEach((tab, i) =>
  tab.addEventListener("click", () => {
    tabs.forEach((b) => b.setAttribute("aria-pressed", String(tab === b)));
    logs.hidden = i === 1;
    library.hidden = i === 0;
  }),
);
document.querySelector<HTMLButtonElement>("#drawer")!.onclick = () =>
  panel.classList.add("visible");
el("#hide").onclick = () => {
  close();
  panel.classList.remove("visible");
};
const roster = team.map((a) => {
  const btn = document.createElement("button");
  btn.innerHTML =
    '<canvas width="32" height="38"></canvas><b></b><small></small><span></span>';
  btn.onclick = () => open(a);
  el(".roster").append(btn);
  return btn;
});
const filters = departments.map((name) => {
  const btn = document.createElement("button");
  btn.textContent = name;
  btn.onclick = () => selectDept(name);
  el(".filters").append(btn);
  return btn;
});
let selected = departments[0];
function selectDept(name: string) {
  selected = name;
  el("#emptyTeam").hidden = team.some((a) => a.department === name);
  filters.forEach((btn, i) =>
    btn.setAttribute("aria-pressed", String(name === departments[i])),
  );
  roster.forEach((btn, i) => (btn.hidden = team[i].department !== name));
}
export function syncRoster() {
  el("h2 small").textContent = team.filter((a) => a.placed).length + "명";
  roster.forEach((btn, i) => {
    const a = team[i];
    btn.querySelector("b")!.textContent = a.name;
    btn.querySelector("small")!.textContent = staff[i].rank + " · " + a.role;
    btn.title = label(staff[i]);
    btn.ariaLabel = a.name + " 대화 열기";
    const c = btn.querySelector("canvas")!.getContext("2d")!;
    c.resetTransform();
    c.clearRect(0, 0, 32, 38);
    c.translate(16, 39);
    c.scale(0.91, 0.91);
    sprite(c, new Actor(0, 0, i), 1);
  });
  if (active && !active.placed) close();
  selectDept(active?.department ?? selected);
  last = "";
  lastStates = "";
}
const file = el<HTMLInputElement>("[type=file]");
file.onchange = async () => {
  const f = file.files?.[0];
  if (!f) return;
  file.value = "";
  const hint = el("#hint");
  if (!/\.(txt|md)$/i.test(f.name) || f.size > 1024 * 1024) {
    hint.textContent = "1MB 이하의 TXT 또는 MD 파일을 선택하세요.";
    return;
  }
  try {
    resources.unshift({
      title: f.name,
      body: await f.text(),
      origin: "내 파일",
    });
    hint.textContent = "이 탭에서만 열었어요. 새로고침하면 사라져요.";
    refresh();
  } catch {
    hint.textContent = "파일을 읽을 수 없어요.";
  }
};
export let active: Agent | undefined;
export const drafts = new Map<Agent, string>();
let last = "",
  lastStates = "",
  lastEvent: unknown,
  docCount = 0;
syncRoster();
export function open(a: Agent) {
  if (!a.placed) return;
  if (document.querySelector("main")!.hidden)
    document.querySelector<HTMLButtonElement>("#office")!.click();
  panel.classList.add("visible");
  if (active === a) return;
  if (active) close();
  selectDept(a.department);
  active = a;
  last = "";
  chat.hidden = false;
  input.value = drafts.get(a)?.replaceAll("\n", " ") || "";
  refresh();
}
input.oninput = () => {
  if (active) drafts.set(active, input.value);
};
export function close() {
  if (!active) panel.classList.remove("visible");
  active = undefined;
  lastStates = "";
  chat.hidden = true;
  input.blur();
}
el('[aria-label="대화 닫기"]').onclick = close;
el("#expandChat").onclick = () =>
  document.querySelector<HTMLButtonElement>("#talk")!.click();
form.onsubmit = (e) => {
  e.preventDefault();
  if (!active || active.busy || !input.value.trim()) return;
  active.send((drafts.get(active) ?? input.value).trim());
  drafts.delete(active);
  input.value = "";
  input.blur();
  refresh();
};
export function refresh() {
  const s =
    team.map((a) => a.status + "-" + a.messages.length).join(",") +
    active?.id +
    (active ? sessions[active.id].detail + enabled(active.id) : "");
  if (lastStates !== s) {
    lastStates = s;
    el("#liveOpen").hidden = !team.some((a) => a.placed) || !!active;
    const count = sessions.filter((s) => s.running).length;
    el("#liveOpen").textContent =
      "✦ AI 동시 작업" + (count ? " · " + count + "명 진행 중" : "  ↗");
    el("#monitorOpen").hidden = !!active;
    renderLive(active);
    window.dispatchEvent(new Event("thread-update"));
    roster.forEach((btn, i) => {
      const state = team[i].state;
      btn.dataset.state = String(state);
      btn.querySelector("span")!.innerHTML = "<i></i>" + team[i].status;
    });
  }
  if (lastEvent !== activity[0] || !logs.childElementCount) {
    lastEvent = activity[0];
    logs.replaceChildren();
    const items = activity.length
      ? activity
      : [
          {
            time: new Date().toTimeString().slice(0, 8),
            name: "오피스",
            detail: `팀원 ${team.filter((a) => a.placed).length}명이 출근했어요.`,
          },
          {
            time: "",
            name: "도움말",
            detail: "팀원과 대화하거나 새 업무를 배정하세요.",
          },
        ];
    for (const item of items) {
      const row = document.createElement("div");
      row.innerHTML = "<b></b><small></small><p></p>";
      row.children[0].textContent = item.name;
      row.children[1].textContent = item.time;
      row.children[2].textContent = item.detail;
      logs.append(row);
    }
    logs.scrollTop = 0;
  }
  while (docCount < resources.length) {
    const doc = resources[resources.length - 1 - docCount++];
    const item = document.createElement("details");
    item.innerHTML = "<summary></summary><small></small><p></p>";
    item.children[0].textContent = doc.title;
    item.children[1].textContent = doc.origin;
    item.children[2].textContent = doc.body;
    el("#docs").prepend(item);
    el("nav span").textContent = String(docCount);
  }
  const a = active;
  if (!a) return;
  const key = a.status + "-" + a.messages.length + enabled(a.id);
  if (key === last) return;
  last = key;
  el("strong").textContent =
    a.name +
    " · " +
    a.role +
    " / " +
    a.status +
    (enabled(a.id) || staff[a.id].engine === "auto"
      ? ""
      : " · " + label(staff[a.id]));
  messages.replaceChildren();
  for (const m of a.messages) {
    const p = document.createElement("p");
    p.className = m.role;
    p.textContent = m.content;
    messages.append(p);
  }
  form.querySelector("button")!.disabled = a.busy;
  messages.scrollTop = messages.scrollHeight;
}
