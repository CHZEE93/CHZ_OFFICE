import { initManager } from "./manager";
import { departments } from "../staff";
import { team } from "../agents/team";
import { records, save, log, type RecordItem } from "../agents/records";
import * as panel from "./panel";
const $ = <T extends HTMLElement = HTMLElement>(q: string) =>
  document.querySelector<T>(q)!;
const workspace = $("#workspace"),
  dialog = $<HTMLDialogElement>("#compose");
const scheduled: { agent: number; title: string; due: number }[] = [];
let view = "office";
export const inOffice = () => view === "office";
function node(parent: HTMLElement, tag: string, text: string, cls = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  parent.append(el);
  return el;
}
function action(
  parent: HTMLElement,
  label: string,
  click: () => void,
  cls = "",
) {
  const btn = node(parent, "button", label, cls);
  btn.onclick = click;
}
function change(next: string) {
  view = next;
  document
    .querySelectorAll("#views button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.id === view)));
  workspace.hidden = inOffice();
  $("main").hidden = $("footer").hidden = !inOffice();
  $("aside").classList.remove("visible");
  workspace.scrollTop = 0;
  render();
}
function submit(agent: number, title: string, original?: RecordItem) {
  const a = team[agent];
  if (original) {
    original.status = "수정 요청";
    original.feedback = title;
  }
  a.send(title, { title: original?.title ?? title, original });
  log(a.name, (original ? "수정 요청 · " : "업무 접수 · ") + title);
  render();
}
function compose(original?: RecordItem) {
  if (!team.some((a) => a.placed)) {
    $("#manage").click();
    return;
  }
  dialog.innerHTML = `<form><div class="top"><h2>${original ? "수정 요청" : "새 업무"}</h2><button type="button" aria-label="창 닫기">×</button></div>
 <label>담당자<select></select></label>
 <label>${original ? "수정할 내용" : "업무 내용"}<textarea required maxlength="800" placeholder="원하는 결과물과 조건을 입력하세요"></textarea></label>
 ${original ? "" : '<label>예약 시각 (선택)<input type="datetime-local"></label><small>비우면 바로 실행합니다. 예약은 이 탭을 유지하는 동안만 유효하며 새로고침하면 취소됩니다.</small>'}
 <p role="alert"></p><button class="primary">${original ? "수정 보내기" : "업무 배정"}</button></form>`;
  const select = $<HTMLSelectElement>("#compose select"),
    text = $<HTMLTextAreaElement>("#compose textarea");
  for (const dept of departments) {
    const group = document.createElement("optgroup");
    group.label = dept;
    for (const a of team.filter((a) => a.department === dept))
      group.append(new Option(a.name + " · " + a.role, String(a.id)));
    if (group.children.length) select.append(group);
  }
  select.value = String(
    (original && team[original.agent].placed ? original.agent : undefined) ??
      panel.active?.id ??
      team.find(
        (a) =>
          a.department ===
          document.querySelector(".filters [aria-pressed=true]")?.textContent,
      )?.id ??
      team.find((a) => a.placed)!.id,
  );
  select.disabled = !!original && team[original.agent].placed;
  $("#compose button").onclick = () => dialog.close();
  $<HTMLFormElement>("#compose form").onsubmit = (e) => {
    e.preventDefault();
    const title = text.value.trim(),
      agent = +select.value,
      when = dialog.querySelector("input")?.value,
      alert = $("#compose p");
    if (!title) {
      alert.textContent = "내용을 입력하세요.";
      return;
    }
    if (when) {
      const due = new Date(when).getTime();
      if (!(due > Date.now())) {
        alert.textContent = "현재 시간 이후로 설정하세요.";
        return;
      }
      scheduled.push({ agent, title, due });
      log(team[agent].name, "예약 등록 · " + title);
      change("review");
    } else {
      if (team[agent].busy) {
        alert.textContent = "담당자가 작업 중입니다. 완료 후 다시 보내 주세요.";
        return;
      }
      submit(agent, title, original);
      if (!original) change("office");
    }
    dialog.close();
  };
  dialog.showModal();
  text.focus();
}
function render() {
  const waiting = records.filter((r) => r.status === "승인 대기");
  $("#review span").textContent = String(waiting.length);
  $("#pending").textContent = "승인 대기 " + waiting.length + "건  ›";
  if (inOffice()) return;
  workspace.replaceChildren();
  if (view === "review") {
    node(workspace, "h2", "대표실");
    node(
      workspace,
      "p",
      "결과를 검토하고 승인한 문서를 내려받으세요. 외부로 자동 전송되지 않습니다.",
    );
    for (const s of scheduled) {
      const row = node(workspace, "article", "");
      node(
        row,
        "small",
        team[s.agent].name +
          " · 예약 " +
          new Date(s.due).toLocaleString("ko-KR"),
      );
      node(row, "h3", s.title);
      action(row, "예약 취소", () => {
        scheduled.splice(scheduled.indexOf(s), 1);
        log(team[s.agent].name, "예약 취소 · " + s.title);
        render();
      });
    }
    for (const a of team)
      if (a.assignment)
        node(
          workspace,
          "article",
          a.name + " · 진행 중  /  " + a.assignment.title,
        );
    node(workspace, "h3", "승인 대기 " + waiting.length + "건");
    if (!waiting.length) {
      const empty = node(
        workspace,
        "article",
        "검토할 결과가 없습니다. 새 업무를 배정하면 완료 후 여기에 표시됩니다.",
      );
      action(empty, "＋ 새 업무", () => compose(), "primary");
    }
    const history = records.filter(
      (r) => r.status !== "대화" && r.status !== "승인 대기",
    );
    for (const r of waiting) card(r);
    if (history.length) node(workspace, "h3", "처리 내역");
    for (const r of history) card(r);
  } else {
    node(workspace, "h2", "오늘의 대시보드");
    const today = new Date().toDateString(),
      items = records.filter((r) => new Date(r.at).toDateString() === today);
    node(
      workspace,
      "p",
      new Date().toLocaleDateString("ko-KR") + " · 이 탭에서 완료된 응답 기준",
    );
    const grid = node(workspace, "div", "", "metrics");
    for (const [label, n] of [
      ["업무 결과", items.filter((r) => r.status !== "대화").length],
      ["대화 응답", items.filter((r) => r.status === "대화").length],
      ["승인 완료", items.filter((r) => r.status === "승인 완료").length],
      ["전체 승인 대기", waiting.length],
    ]) {
      const tile = node(grid, "article", "");
      node(tile, "small", String(label));
      node(tile, "b", n + "건");
    }
    node(workspace, "h3", "팀원별 응답 및 사용량");
    for (const a of team) {
      const rows = items.filter((r) => r.agent === a.id);
      const row = node(workspace, "article", "");
      node(row, "b", a.department + " / " + a.name + " · " + a.role);
      const meter = node(row, "div", "", "meter");
      node(meter, "div", "").style.width =
        (rows.length / Math.max(items.length, 1)) * 100 + "%";
      const measured = rows.filter((r) => r.tokens !== null);
      node(
        row,
        "small",
        rows.length +
          "건  ·  모의 응답 " +
          rows.filter((r) => r.source !== "OpenAI").length +
          "건  ·  " +
          (measured.length
            ? measured.reduce((n, r) => n + r.tokens!, 0).toLocaleString() +
              " 토큰"
            : "토큰 기록 없음"),
      );
    }
    node(
      workspace,
      "p",
      "막대는 전체 응답 중 팀원별 비중입니다. 토큰 수는 OpenAI가 반환한 사용량만 합산합니다.",
    );
  }
}
function card(r: RecordItem) {
  const row = node(workspace, "article", "");
  node(
    row,
    "small",
    (r.author ?? team[r.agent].name) +
      " · " +
      r.source +
      " · " +
      new Date(r.at).toLocaleString("ko-KR") +
      " · " +
      r.status,
  );
  node(row, "h3", r.title);
  node(row, "p", r.body);
  if (r.feedback) node(row, "p", "수정 요청 · " + r.feedback);
  const buttons = node(row, "div", "", "actions");
  function decide(status: "승인 완료" | "반려") {
    r.status = status;
    log(team[r.agent].name, status + " · " + r.title);
    save();
  }
  if (r.status === "승인 대기") {
    action(buttons, "승인", () => decide("승인 완료"), "primary");
    action(buttons, "수정 요청", () => compose(r));
    action(buttons, "반려", () => decide("반려"));
  }
  if (r.status === "승인 완료")
    action(buttons, "결과 다운로드", () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([r.title + "\n" + r.source + "\n\n" + r.body], {
          type: "text/plain;charset=utf-8",
        }),
      );
      a.download = "office-" + r.at + ".txt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
}
export function initDesk(stop: () => void) {
  for (const b of document.querySelectorAll<HTMLButtonElement>("#views button"))
    b.onclick = () => {
      stop();
      change(b.id);
    };
  const bar = document.createElement("div");
  bar.className = "taskbar";
  bar.innerHTML =
    '<button id="pending"></button><button class="primary">＋ 새 업무</button>';
  $("aside nav").before(bar);
  $("#pending").onclick = () => change("review");
  $(".taskbar .primary").onclick = () => {
    stop();
    compose();
  };
  initManager(
    stop,
    (id) => scheduled.some((s) => s.agent === id),
    () => {
      panel.syncRoster();
      render();
    },
  );
  window.addEventListener("office-update", render);
  let day = new Date().toDateString();
  setInterval(() => {
    const now = new Date().toDateString();
    if (day !== now) {
      day = now;
      render();
    }
    for (const s of [...scheduled])
      if (s.due <= Date.now() && !team[s.agent].busy) {
        scheduled.splice(scheduled.indexOf(s), 1);
        submit(s.agent, s.title);
      }
  }, 1000);
  render();
}
