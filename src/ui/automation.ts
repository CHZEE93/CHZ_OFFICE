import {
  choose,
  dayStart,
  initial,
  nextTime,
  reason,
  resetTimes,
  type Options,
} from "../agents/automation";
import { team } from "../agents/team";
import { staff } from "../staff";
import { measurements, records, log } from "../agents/records";
import { readSaved, writeSaved, storage } from "../storage";
import type { Scheduled } from "./planning";
import "./automation.css";

const key = "automation-v1";
const config = readSaved<Options>(key, structuredClone(initial));
const save = () => writeSaved(key, config);
const days = ["일", "월", "화", "수", "목", "금", "토"];
const frequency = (f: string) =>
  f === "daily"
    ? "매일"
    : f === "weekdays"
      ? "평일"
      : "매주 " + days[+f] + "요일";
const stamp = (n: number) =>
  new Date(n).toLocaleString("ko-KR", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
let queue: Scheduled[] = [];
let refresh: () => void;
let updateVisible: (() => void) | undefined;
let handoff: (text: string) => void;
function usage(now: number) {
  const since = dayStart(now);
  return (
    measurements.reduce((n, m) => n + (m.at >= since ? m.usage.total : 0), 0) +
    records.reduce((n, r) => n + (r.at >= since ? (r.tokens ?? 0) : 0), 0)
  );
}
function brief(now: number) {
  const today = records.filter(
    (r) => r.at >= dayStart(now) && r.status !== "대화",
  );
  const waiting = records.filter((r) => r.status === "승인 대기");
  const stalled = queue.filter((q) => q.since && now - q.since >= 3600000);
  const failed = team.filter((a) => a.failure).map((a) => a.name);
  const late = queue.filter((q) => !q.manual && q.due < now);
  const issues = readSaved<unknown[]>("mission-issues", []);
  return [
    "오늘 제출 " +
      today.length +
      "건 · 승인 대기 " +
      waiting.length +
      "건 · 작업 중 " +
      team.filter((a) => a.busy).length +
      "명",
    "칸반 대기 " +
      queue.filter((q) => q.manual).length +
      "건 · 지난 예약 " +
      late.length +
      "건 · 중단된 위임 " +
      issues.length +
      "건",
    failed.length ? "실패 확인 · " + failed.join(", ") : "",
    ...stalled
      .slice(0, 3)
      .map(
        (q) =>
          "1시간 이상 대기 · " +
          team[q.agent].name +
          " / " +
          q.title.slice(0, 90),
      ),
    ...waiting
      .slice(0, 4)
      .map((r) => "승인 필요 · " + r.author + " / " + r.title.slice(0, 90)),
    ...today
      .filter((r) => r.status !== "승인 대기")
      .slice(0, 4)
      .map((r) => r.status + " · " + r.title.slice(0, 90)),
  ]
    .filter(Boolean)
    .join("\n");
}
function tick() {
  if (
    !config.enabled ||
    storage.getItem("chz-delegation") ||
    team.some((a) => a.assignment?.automatic) ||
    document.querySelector("dialog[open]:not(#projectHub)") ||
    document.querySelector("#projectHub[aria-busy]")
  )
    return;
  const now = Date.now();
  if (reason(config, now, usage(now))) return;
  const members = team.map((a) => ({
    id: a.id,
    dept: staff[a.id].dept,
    free:
      a.placed &&
      !a.busy &&
      !a.failure &&
      !queue.some(
        (q) => q.agent === a.id && !q.manual && q.due <= now && !q.paused,
      ),
  }));
  function dispatch(
    agent: number,
    kind: string,
    title: string,
    attachment?: string,
  ) {
    config.history.unshift({ agent, kind, title, at: now });
    config.history = config.history.slice(0, 100);
    save();
    log(team[agent].name, "자동화 · " + kind + " · " + title);
    team[agent].send(title, { title, attachment, automatic: true });
    refresh();
  }
  const ready = (id: number) => members.some((m) => m.id === id && m.free);
  if (config.secretary && config.nextReport <= now) {
    const due = config.nextReport;
    if (due < dayStart(now) || ready(config.reportAgent)) {
      config.nextReport = nextTime(config.reportAt, "daily", now);
      save();
      if (due >= dayStart(now))
        return dispatch(
          config.reportAgent,
          "대표 비서",
          "일일 업무 보고 · 첨부 현황에서 완료 사항, 승인할 일, 위험과 내일 우선순위를 정리하세요. 확인되지 않은 사실은 추측하지 마세요.",
          brief(now),
        );
    }
  }
  if (config.repeat)
    for (const rule of config.rules
      .filter((r) => r.enabled && r.next <= now)
      .sort((a, b) => a.next - b.next)) {
      if (rule.next < dayStart(now)) {
        rule.next = nextTime(rule.time, rule.frequency, now);
        save();
        continue;
      }
      if (!ready(rule.agent)) continue;
      rule.next = nextTime(rule.time, rule.frequency, now);
      return dispatch(rule.agent, "반복 업무", rule.title);
    }
  if (config.board)
    for (const item of queue) {
      if (!item.manual || !item.automatic || !item.paused || item.attachment)
        continue;
      const agent = choose(item.agent, members, config.history, config.balance);
      if (agent === undefined) continue;
      queue.splice(queue.indexOf(item), 1);
      writeSaved("schedule", queue);
      return dispatch(
        agent,
        agent === item.agent ? "칸반" : team[item.agent].name + " → 재배정",
        item.title,
      );
    }
}
export function startAutomation(
  tasks: Scheduled[],
  render: () => void,
  delegate: (text: string) => void,
) {
  queue = tasks;
  refresh = render;
  handoff = delegate;
  resetTimes(config, Date.now());
  setInterval(() => {
    tick();
    updateVisible?.();
  }, 1000);
  indicator();
}
function indicator() {
  const launcher = document.getElementById("projects")!;
  launcher.classList.toggle("autoOn", config.enabled);
  launcher.ariaLabel = config.enabled
    ? "프로젝트 관리 · 자동화 켜짐"
    : "프로젝트 관리";
}
function add(p: HTMLElement, tag: string, text: string) {
  const e = document.createElement(tag);
  e.textContent = text;
  p.append(e);
  return e;
}
export function automation(body: HTMLElement, close: () => void) {
  const dialog = body.closest("dialog")!;
  const root = document.createElement("section");
  root.className = "automation";
  body.replaceChildren(root);
  root.innerHTML = `
 <div class="hubLine"><h3>자율 업무 및 자동화</h3><button id="autoPower" class="hubStrong"></button></div>
 <p id="autoStatus"></p>
 <p>이 프로젝트가 열려 있을 때만 읽기 전용 업무를 한 건씩 시작합니다. 설정된 AI의 사용량이 발생할 수 있습니다. 일시정지는 새 자동 실행을 막으며 이미 시작한 업무와 직접 예약한 업무는 계속됩니다.</p>
 <form class="autoSettings">
 <div class="hubCard">
 <label><input type="checkbox" name="board"> 칸반 자동 시작</label>
 <p>대기 카드에서 ‘자동 허용’을 누른 업무만 실행합니다. 첨부 자료가 있는 업무는 제외합니다.</p>
 <label><input type="checkbox" name="balance"> 담당자가 바쁘면 같은 팀의 여유 있는 팀원에게 재배정</label>
 </div>
 <div class="hubCard">
 <label><input type="checkbox" name="repeat"> 반복 업무 실행</label>
 <div id="rules"></div>
 <div class="autoFields"><label>담당자<select name="agent"></select></label><label>주기<select name="frequency"><option value="daily">매일</option><option value="weekdays">평일</option></select></label><label>시각<input type="time" name="time" value="09:00" required></label></div>
 <input name="title" maxlength="800" aria-label="반복 업무 내용" placeholder="예시  이번 주 제품 개선 과제 세 가지를 제안해 줘">
 <button type="button" id="addRoutine">반복 목록에 추가</button>
 </div>
 <div class="hubCard">
 <label><input type="checkbox" name="secretary"> 대표 비서 일일 보고</label>
 <p>아래 현황의 제목과 통계를 선택한 팀원의 AI 서비스에 전달하고 대표실에 보고서를 제출합니다.</p>
 <div class="autoFields"><label>비서 담당<select name="reportAgent"></select></label><label>보고 시각<input type="time" name="reportAt" required></label></div>
 <pre id="dailyBrief"></pre>
 <button type="button" id="briefDelegate">팀장에게 후속 업무 작성</button>
 </div>
 <div class="hubCard"><h3>새 업무 시작 조건</h3>
 <div class="autoFields"><label>시작<input name="start" type="time" required></label><label>종료<input name="end" type="time" required></label>
 <label>일일 실행 한도<input type="number" name="limit" min="1" max="50" required></label>
 <label>일일 토큰 기준<input name="tokens" type="number" min="0" max="100000000" required></label></div>
 <small>0은 토큰 제한 없음 · 프로젝트의 오늘 측정량을 기준으로 다음 실행을 보류합니다. 실행 중인 요청은 기준을 넘을 수 있습니다.</small></div>
 <div class="hubLine"><button class="hubStrong">설정 저장</button><span role="status"></span></div>
 </form>
 <h3>최근 자동 실행</h3><div id="autoHistory"></div>`;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
    root.querySelector<T>(s)!;
  const field = (key: string) => $<HTMLInputElement>('[name="' + key + '"]');
  const form = $<HTMLFormElement>("form");
  const msg = $('[role="status"]');
  const power = $<HTMLButtonElement>("#autoPower");
  const draw = () => automation(body, close);
  power.textContent = config.enabled ? "전체 일시정지" : "자동화 켜기";
  let dirty = false;
  form.oninput = () => {
    dirty = true;
    msg.textContent = "저장 전 변경 사항이 있습니다.";
  };
  power.onclick = () => {
    if (!config.enabled && dirty) {
      msg.textContent = "변경한 설정을 먼저 저장하세요.";
      msg.scrollIntoView({ block: "nearest" });
      return;
    }
    if (
      !config.enabled &&
      !(config.repeat || config.board || config.secretary)
    ) {
      msg.textContent = "원하는 기능을 선택하고 설정을 저장하세요.";
      msg.scrollIntoView({ block: "nearest" });
      return;
    }
    config.enabled = !config.enabled;
    if (config.enabled) resetTimes(config, Date.now());
    save();
    indicator();
    if (!dirty) draw();
    else {
      power.textContent = "자동화 켜기";
      updatePanel();
    }
    refresh();
  };
  function updatePanel() {
    const now = Date.now();
    const status = reason(config, now, usage(now));
    $("#autoStatus").textContent =
      (config.enabled ? "켜짐 · " + (status || "실행 가능") : "꺼짐") +
      " · 오늘 " +
      config.history.filter((h) => h.at >= dayStart(now)).length +
      "/" +
      config.limit +
      "건 · " +
      usage(now).toLocaleString() +
      "토큰";
    $("#dailyBrief").textContent = brief(now);
    $("#autoHistory").replaceChildren();
    for (const h of config.history.slice(0, 15))
      add(
        $("#autoHistory"),
        "p",
        stamp(h.at) +
          " · " +
          h.kind +
          " · " +
          team[h.agent].name +
          " · " +
          h.title,
      );
    if (!config.history.length)
      add($("#autoHistory"), "small", "실행 내역이 없습니다.");
  }
  updatePanel();
  updateVisible = () => {
    if (dialog.open && root.isConnected) updatePanel();
  };
  $("#briefDelegate").onclick = () => {
    if (storage.getItem("chz-delegation")) {
      msg.textContent = "기존 위임이 끝난 후 요청하세요.";
      msg.scrollIntoView({ block: "nearest" });
      return;
    }
    close();
    handoff(
      (
        "다음 현황을 바탕으로 우선순위를 정하고 후속 업무를 분담해 주세요.\n" +
        brief(Date.now())
      ).slice(0, 800),
    );
  };
  for (const key of ["agent", "reportAgent"]) {
    const select = $<HTMLSelectElement>('[name="' + key + '"]');
    for (const a of team)
      if (a.placed)
        select.add(new Option(a.name + " · " + a.role, String(a.id)));
  }
  days.forEach((d, i) =>
    $<HTMLSelectElement>('[name="frequency"]').add(
      new Option("매주 " + d + "요일", String(i)),
    ),
  );
  for (const k of ["board", "balance", "repeat", "secretary"] as const)
    field(k).checked = config[k];
  for (const k of [
    "start",
    "end",
    "tokens",
    "limit",
    "reportAt",
    "reportAgent",
  ] as const)
    field(k).value = String(config[k]);
  const rules = structuredClone(config.rules);
  function list() {
    const container = $("#rules");
    container.replaceChildren();
    for (const r of rules) {
      const row = add(container, "div", "");
      row.className = "hubLine";
      const label = add(row, "label", "");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = r.enabled;
      check.onchange = () => (r.enabled = check.checked);
      label.append(
        check,
        team[r.agent].name +
          " · " +
          frequency(r.frequency) +
          " " +
          r.time +
          " · " +
          r.title,
      );
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "삭제";
      remove.onclick = () => {
        dirty = true;
        rules.splice(rules.indexOf(r), 1);
        list();
      };
      row.append(remove);
    }
  }
  list();
  $("#addRoutine").onclick = () => {
    const agent = field("agent").value,
      title = field("title").value.trim(),
      time = field("time").value,
      frequency = field("frequency").value;
    if (!title || !time || !agent) {
      field("title").focus();
      field("title").placeholder = "담당자와 시간, 업무 내용을 입력하세요";
      return;
    }
    dirty = true;
    rules.push({
      id: crypto.randomUUID(),
      agent: +agent,
      title,
      time,
      frequency,
      next: nextTime(time, frequency, Date.now()),
      enabled: true,
    });
    field("title").value = "";
    list();
    msg.textContent = "저장하면 목록이 반영됩니다.";
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (field("title").value.trim()) {
      msg.textContent = "반복 목록에 추가하거나 입력 내용을 비워 주세요.";
      return;
    }
    if (field("secretary").checked && !field("reportAgent").value) {
      msg.textContent = "비서 담당자를 선택하세요.";
      return;
    }
    for (const k of ["board", "balance", "repeat", "secretary"] as const)
      config[k] = field(k).checked;
    for (const k of ["start", "end", "reportAt"] as const)
      config[k] = field(k).value;
    for (const k of ["limit", "tokens", "reportAgent"] as const)
      config[k] = Number(field(k).value);
    config.rules = rules;
    if (!config.repeat && !config.board && !config.secretary)
      config.enabled = false;
    resetTimes(config, Date.now());
    save();
    indicator();
    draw();
    refresh();
    body.scrollTop = 0;
    body.querySelector("#autoStatus")!.prepend("저장 완료 · ");
  };
}
