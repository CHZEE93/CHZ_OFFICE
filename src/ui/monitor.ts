import { team } from "../agents/team";
import { traces, sessions, liveName, decide, stopLive } from "../agents/live";
import "./monitor.css";

export function openMonitor(id?: number) {
  const panel = document.createElement("dialog");
  panel.id = "monitor";
  panel.ariaLabel = "실시간 작업 기록";
  panel.innerHTML = `<div class="monitorTitle"><h2>실시간 작업 기록</h2><button aria-label="기록 닫기">×</button></div>
 <select aria-label="기록 팀원"><option value="">전체 팀원</option></select>
 <div class="monitorStatus"></div>
 <div class="monitorTabs"><button>터미널</button><button>변경 파일</button><button>검사 결과</button></div>
 <div class="monitorRows" role="log"></div>
 <div class="approval" hidden><strong></strong><pre></pre><button>수정 거절</button><button>수정 승인</button></div>
 <div class="monitorFoot"><small>읽기 전용 · 이 브라우저의 최근 600건</small><button>작업 중단</button></div>`;
  const select = panel.querySelector("select")!,
    rows = panel.querySelector<HTMLElement>(".monitorRows")!,
    approval = panel.querySelector<HTMLElement>(".approval")!;
  const tabs = panel.querySelectorAll<HTMLButtonElement>(".monitorTabs button");
  const stop = panel.querySelector<HTMLButtonElement>(".monitorFoot button")!;
  panel.querySelector("button")!.onclick = () => panel.close();
  for (const a of team.filter((a) => a.placed))
    select.add(new Option(a.name + " · " + liveName(a.id), String(a.id)));
  select.value = id == null ? "" : String(id);
  let tab = 0,
    last = "",
    previous = "";
  const filters = [
    /.*/,
    /^수정 완료|^워크트리 변경|^변경 없음/,
    /타입 검사|TypeScript|테스트/,
  ];
  function render() {
    const a = select.value === "" ? undefined : team[Number(select.value)];
    const live = a && sessions[a.id];
    const pendingId = sessions.findIndex(
      (s, i) => s.pending && (!a || i === a.id),
    );
    const pending = sessions[pendingId]?.pending;
    const status = panel.querySelector(".monitorStatus")!;
    const active = team.filter((m) => m.delegation || sessions[m.id].running);
    status.textContent = a
      ? [
          a.name,
          a.delegation || live?.detail || a.status,
          !a.delegation && live?.model,
        ]
          .filter(Boolean)
          .join(" · ")
      : active.length
        ? "진행 중 " +
          active.length +
          "명 · " +
          active.map((m) => m.name).join(", ")
        : "진행 중인 실시간 작업이 없습니다.";
    stop.hidden = !live?.running;
    stop.disabled = !!live?.stopping;
    stop.onclick = () => {
      if (a) stopLive(a.id);
    };
    approval.hidden = !pending;
    if (pending && approval.dataset.request !== pending.id) {
      approval.dataset.request = pending.id;
      approval.querySelector("strong")!.textContent =
        team[pendingId].name + " · " + pending.path;
      approval.querySelector("pre")!.textContent =
        "− " +
        pending.from.replaceAll("\n", "\n− ") +
        "\n+ " +
        pending.to.replaceAll("\n", "\n+ ");
      approval.querySelectorAll("button").forEach(
        (b, i) =>
          (b.onclick = () => {
            if (sessions[pendingId].pending?.id === pending.id)
              void decide(pendingId, i === 1);
          }),
      );
    }
    const view = select.value + "-" + tab;
    const key =
      view +
      "-" +
      traces.length +
      "-" +
      traces.at(-1)?.at +
      "-" +
      traces.at(-1)?.detail;
    if (key === last) return;
    const follow =
      previous !== view ||
      rows.scrollHeight - rows.scrollTop - rows.clientHeight < 42;
    previous = view;
    last = key;
    tabs.forEach((b, i) => b.setAttribute("aria-pressed", String(i === tab)));
    rows.replaceChildren();
    for (const e of [...traces].sort((a, b) => a.at - b.at)) {
      if ((a && a.id !== e.id) || !filters[tab].test(e.detail)) continue;
      const line = document.createElement("div");
      const meta = document.createElement("small");
      meta.textContent =
        new Date(e.at).toTimeString().slice(0, 8) +
        "  " +
        e.name +
        " · " +
        e.engine +
        " · " +
        e.scope;
      const body = document.createElement("p");
      body.textContent = e.detail;
      if (/실패|거절|오류|중단|만료/.test(e.detail)) body.className = "bad";
      else if (/완료|통과|연결됨/.test(e.detail)) body.className = "ok";
      line.append(meta, body);
      rows.append(line);
    }
    if (!rows.childElementCount)
      rows.textContent = [
        "실시간 대화나 팀 위임을 시작하면 실행 기록이 표시됩니다.",
        "아직 수정한 파일이 없습니다.",
        "타입 검사 기록이 없습니다.",
      ][tab];
    if (follow) rows.scrollTop = rows.scrollHeight;
  }
  select.onchange = render;
  tabs.forEach(
    (button, i) =>
      (button.onclick = () => {
        tab = i;
        render();
      }),
  );
  document.body.append(panel);
  panel.showModal();
  render();
  const events = ["live-update", "thread-update"];
  for (const e of events) window.addEventListener(e, render);
  panel.onclose = () => {
    for (const e of events) window.removeEventListener(e, render);
    panel.remove();
  };
}
