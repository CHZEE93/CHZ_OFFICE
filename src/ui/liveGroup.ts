import { team, type Agent } from "../agents/team";
import { liveName, sessions, enabled, toggleLive } from "../agents/live";
import { staff, departments } from "../staff";
import "./liveGroup.css";

export function initLiveGroup(open: (a: Agent) => void) {
  const dialog = document.createElement("dialog");
  dialog.id = "liveGroup";
  dialog.setAttribute("aria-labelledby", "groupTitle");
  dialog.innerHTML = `<div class="top"><h2 id="groupTitle">AI 동시 작업</h2><button aria-label="닫기">×</button></div>
  <p>같은 요청을 각자 독립된 세션에서 처리합니다. 답변은 팀원별 개인 대화에 도착합니다.</p>
  <div class="groupTeams"></div>
  <textarea aria-label="공통 요청" placeholder="각자 맡은 직무의 관점에서 README.md를 검토해 줘." maxlength="800" rows="3"></textarea>
  <label class="devOption"><input type="checkbox">워크트리 수정 · 팀원별 브랜치에서 수정 및 타입 검사</label>
  <small>기본은 읽기 전용입니다. 팀원별로 Claude Code 또는 Codex 실시간 대화가 켜지며 인원별로 사용량이 발생합니다. 개발 결과는 대표실에서 검토하고 테스트하세요.</small>
  <div class="top"><button class="selectAll">전체 선택</button><button class="groupSend"></button></div>`;
  dialog.onclose = () => {
    if (!dialog.open) dialog.remove();
  };
  const [close, all, send] = dialog.querySelectorAll("button");
  const input = dialog.querySelector("textarea")!;
  const dev = dialog.querySelector<HTMLInputElement>(".devOption input")!;
  const container = dialog.querySelector(".groupTeams")!;
  const rows = new Map<Agent, HTMLLabelElement>();
  close.onclick = () => dialog.close();
  const selected = () =>
    [...rows]
      .filter(
        ([a, row]) =>
          !a.busy && a.placed && row.querySelector("input")!.checked,
      )
      .map(([a]) => a);
  function refresh() {
    if (!dialog.open) return;
    let available = 0;
    for (const [a, row] of rows) {
      const check = row.querySelector("input")!;
      check.disabled = a.busy || !a.placed;
      if (check.disabled) check.checked = false;
      else available++;
      const live = sessions[a.id];
      row.querySelector("small")!.textContent = a.busy
        ? a.status
        : liveName(a.id) +
          (["claude", "codex"].includes(staff[a.id].engine) && staff[a.id].model
            ? " · " + staff[a.id].model
            : "");
      row.querySelector("button")!.textContent = live.running
        ? "진행 보기 ↗"
        : "대화 ↗";
    }
    const n = selected().length;
    all.disabled = !available;
    all.textContent = n === available && n ? "선택 해제" : "전체 선택";
    send.disabled = !n || !input.value.trim();
    send.textContent = n + (dev.checked ? "명에게 수정 요청" : "명에게 요청");
  }
  all.onclick = () => {
    for (const row of rows.values()) {
      const check = row.querySelector("input")!;
      check.checked = !check.disabled && all.textContent === "전체 선택";
    }
    refresh();
  };
  send.onclick = () => {
    const group = selected(),
      question = input.value.trim();
    if (!question || !group.length) return;
    dialog.close();
    input.value = "";
    for (const a of group) {
      if (!enabled(a.id)) toggleLive(a.id);
      sessions[a.id].develop = dev.checked;
      a.send(question);
    }
  };
  dialog.oninput = refresh;
  window.addEventListener("thread-update", refresh);
  return () => {
    dev.checked = false;
    rows.clear();
    container.replaceChildren();
    for (const name of departments) {
      const members = team.filter((a) => a.placed && a.department === name);
      if (!members.length) continue;
      const section = document.createElement("section");
      section.innerHTML = "<h3></h3>";
      section.firstElementChild!.textContent = name;
      for (const a of members) {
        const row = document.createElement("label");
        row.innerHTML =
          '<input type="checkbox"><span><b></b><small></small></span><button type="button"></button>';
        row.querySelector("b")!.textContent = a.name;
        row.querySelector("input")!.ariaLabel = a.name;
        const view = row.querySelector("button")!;
        view.ariaLabel = a.name + " 개인 대화";
        view.onclick = () => {
          dialog.close();
          open(a);
        };
        section.append(row);
        rows.set(a, row);
      }
      container.append(section);
    }
    document.body.append(dialog);
    dialog.showModal();
    refresh();
  };
}
