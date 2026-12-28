import { startAutomation } from "./automation";
import { initHub, commit, saveMemory } from "./hub";
import { api } from "../project";
import { kanban, organization, selectPerson, type Scheduled } from "./planning";
import { readSaved, writeSaved } from "../storage";
import { usagePanel } from "./usagePanel";
import { initTalk } from "./talk";
import { label } from "../agents/providers";
import { staff } from "../staff";
import { enabled, sessions, toggleLive } from "../agents/live";
import { initManager } from "./manager";
import { departments } from "../staff";
import { team } from "../agents/team";
import { records, save, log, type RecordItem } from "../agents/records";
import * as panel from "./panel";
const $ = <T extends HTMLElement = HTMLElement>(q: string) =>
  document.querySelector<T>(q)!;
const workspace = $("#workspace"),
  dialog = $<HTMLDialogElement>("#compose");
let manage: ReturnType<typeof initManager>;
const planning = () => view === "organization" || view === "kanban";
const scheduled = readSaved<Scheduled[]>("schedule", []);
const saveQueue = () => writeSaved("schedule", scheduled);
for (const s of scheduled) if (s.due <= Date.now()) s.paused = true;
let view = "office";
let talk: ReturnType<typeof initTalk>;
let bots: ReturnType<typeof initTalk>;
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
  const previous = view;
  view = next;
  document.body.classList.toggle("planning", planning());
  const chatting = view === "talk" || view === "botChat";
  if (view !== "botChat") bots.close();
  if (view !== "talk") talk.close();
  document.body.classList.toggle("talking", chatting);
  if (chatting) {
    const active = panel.active;
    if (active) panel.close();
    if (view === "botChat") bots.open();
    else talk.open(active);
  }
  document
    .querySelectorAll("#views button")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(b.id === (chatting ? "botChat" : view)),
      ),
    );
  workspace.hidden = inOffice() || chatting;
  $("main").hidden = $("footer").hidden = !inOffice();
  $("aside").classList.remove("visible");
  if (previous === "talk" && inOffice() && talk.current?.placed)
    panel.open(talk.current);
  workspace.scrollTop = 0;
  render();
}
function submit(
  agent: number,
  title: string,
  original?: RecordItem,
  attachment?: string,
  file?: string,
) {
  const a = team[agent];
  if (original) {
    original.status = "수정 요청";
    original.feedback = title;
  }
  a.send(title, {
    title: original?.title ?? title,
    original,
    attachment,
    file,
  });
  log(a.name, (original ? "수정 요청 · " : "업무 접수 · ") + title);
  render();
}
function compose(
  original?: RecordItem,
  prior?: RecordItem,
  preferred?: number,
  reviewBody?: string,
) {
  if (!team.some((a) => a.placed)) {
    $("#manage").click();
    return;
  }
  dialog.innerHTML = `<form><div class="top"><h2>${original ? "수정 요청" : "새 업무"}</h2><button type="button" aria-label="창 닫기">×</button></div>
  ${prior || reviewBody ? '<details id="handoff"><summary>승인 자료 첨부 · 내용 확인</summary><small>선택한 팀원의 서비스로 아래 자료도 전송됩니다.</small><pre></pre></details>' : ""}
 <label>담당자<select></select></label>
 ${original ? "" : '<details id="parallel"><summary>함께 배정할 팀원 선택</summary><small>각자 같은 요청을 받아 별도 결과를 제출합니다. 선택 인원별로 사용량이 발생할 수 있습니다.</small><div></div></details>'}
 ${original ? "" : '<button type="button" id="coding" aria-pressed="false">〈 / 〉 코드 수정 · 워크트리</button><div id="codeForm" hidden><small>전용 브랜치의 선택 파일 전체를 지정한 AI에 전송합니다. 수정 후 타입 검사까지 실행합니다. 자동·모의 서비스는 팀원 관리에서 변경하세요.</small><div id="files"></div></div>'}
 <label>${original ? "수정할 내용" : "업무 내용"}<textarea required maxlength="800" placeholder="원하는 결과물과 조건을 입력하세요"></textarea></label>
 ${original ? "" : '<label>예약 시각 (선택)<input type="datetime-local"></label><small>비우면 바로 실행합니다. 예약 시각에 오피스가 닫혀 있으면 다음 실행 시 대표실에서 확인합니다.</small>'}
 ${!original && view === "kanban" ? '<button type="button" id="queueTask">대기에 추가</button>' : ""}
 <p role="alert"></p><button class="primary">${original ? "수정 보내기" : "업무 배정"}</button></form>`;
  const select = $<HTMLSelectElement>("#compose select"),
    text = $<HTMLTextAreaElement>("#compose textarea");
  for (const dept of departments) {
    const group = document.createElement("optgroup");
    group.label = dept;
    for (const a of team.filter((a) => a.department === dept))
      group.append(
        new Option(
          a.name + " · " + a.role + " / " + label(staff[a.id]),
          String(a.id),
        ),
      );
    if (group.children.length) select.append(group);
  }
  select.value = String(
    (preferred != null && team[preferred]?.placed ? preferred : undefined) ??
      (original && team[original.agent].placed ? original.agent : undefined) ??
      (view === "talk" ? talk.current?.id : panel.active?.id) ??
      team.find(
        (a) =>
          a.department ===
          document.querySelector(".filters [aria-pressed=true]")?.textContent,
      )?.id ??
      team.find((a) => a.placed)!.id,
  );
  const attachment = (reviewBody ?? prior?.body)?.slice(0, 10000);
  if (reviewBody) {
    $("#handoff summary").textContent = "리뷰할 변경 · 앞 10,000자";
    $("#handoff pre").textContent = attachment ?? "";
  }
  if (prior) {
    select.value = String(
      team.find((a) => a.placed && a.id !== prior.agent && !a.busy)?.id ??
        select.value,
    );
    $("#handoff pre").textContent = attachment ?? "";
    $("#handoff summary").textContent =
      (prior.author ?? "팀원") +
      "의 승인 자료 첨부 · " +
      (prior.body.length > 10000 ? "앞 10,000자만 전달" : "내용 확인");
    text.placeholder = "첨부한 결과를 바탕으로 진행할 후속 업무를 입력하세요";
  }
  select.disabled = !!original && team[original.agent].placed;
  const extra = new Set<number>();
  if (!original) {
    const box = $("#parallel div");
    const draw = () => {
      box.replaceChildren();
      extra.delete(+select.value);
      for (const a of team.filter((a) => a.placed && a.id !== +select.value)) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = a.name + " · " + label(staff[a.id]);
        btn.setAttribute("aria-pressed", String(extra.has(a.id)));
        btn.onclick = () => {
          if (extra.has(a.id)) extra.delete(a.id);
          else extra.add(a.id);
          draw();
        };
        box.append(btn);
      }
      $("#parallel summary").textContent = extra.size
        ? "함께 배정 · 총 " + (extra.size + 1) + "명"
        : "함께 배정할 팀원 선택";
    };
    select.onchange = draw;
    draw();
  }
  const toggle = dialog.querySelector<HTMLButtonElement>("#coding");
  let target: HTMLSelectElement | undefined;
  if (toggle)
    toggle.onclick = async () => {
      const box = $("#codeForm");
      box.hidden = !box.hidden;
      toggle.setAttribute("aria-pressed", String(!box.hidden));
      const schedule = dialog.querySelector("input")!;
      schedule.disabled = !box.hidden;
      schedule.value = "";
      $("#compose p").textContent = "";
      if (box.hidden || target) return;
      const files = $("#files");
      files.textContent = "파일 확인 중…";
      try {
        const res = await api("/api/targets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        const list = await res.json();
        target = document.createElement("select");
        target.ariaLabel = "수정 파일";
        target.append(new Option("수정할 파일 선택", ""));
        for (const file of list.files) target.append(new Option(file, file));
        files.replaceChildren(target);
      } catch {
        files.textContent = "저장소를 확인하세요.";
      }
    };
  const queueButton = dialog.querySelector<HTMLButtonElement>("#queueTask");
  if (queueButton)
    queueButton.onclick = () => {
      const title = text.value.trim();
      if (
        !title ||
        toggle?.getAttribute("aria-pressed") === "true" ||
        dialog.querySelector("input")?.value
      ) {
        $("#compose p").textContent =
          "업무 내용을 입력하고 코드 수정과 예약 시각은 비워 두세요.";
        return;
      }
      for (const agent of [+select.value, ...extra])
        scheduled.push({
          agent,
          title,
          attachment,
          since: Date.now(),
          manual: true,
          paused: true,
          due: 0,
        });
      saveQueue();
      dialog.close();
      render();
    };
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
    const ids = [agent, ...extra];
    if (original?.code?.live) {
      const a = team[original.agent];
      if (!a.placed || a.busy || agent !== original.agent) {
        alert.textContent = "원래 담당자를 배치하고 작업이 끝난 뒤 요청하세요.";
        return;
      }
      if (!enabled(agent)) toggleLive(agent);
      sessions[agent].develop = true;
      original.feedback = title;
      a.send(title);
      dialog.close();
      save();
      return;
    }
    const coding = toggle?.getAttribute("aria-pressed") === "true";
    const file = original?.code?.file || (coding ? target?.value : undefined);
    if (coding && !file) {
      alert.textContent = "수정할 파일을 선택하세요.";
      return;
    }
    if (
      file &&
      (ids.some((i) => ["auto", "mock"].includes(staff[i].engine)) ||
        (original && agent !== original.agent))
    ) {
      alert.textContent =
        "원래 담당자를 배치하고 실행 서비스를 직접 지정하세요.";
      return;
    }
    if (when) {
      const due = new Date(when).getTime();
      if (!(due > Date.now())) {
        alert.textContent = "현재 시간 이후로 설정하세요.";
        return;
      }
      for (const agent of ids) {
        scheduled.push({ agent, title, due, attachment });
        saveQueue();
        log(team[agent].name, "예약 등록 · " + title);
      }
      if (view === "kanban") render();
      else change("review");
    } else {
      if (ids.some((id) => team[id].busy)) {
        alert.textContent = "담당자가 작업 중입니다. 완료 후 다시 보내 주세요.";
        return;
      }
      for (const id of ids) submit(id, title, original, attachment, file);
      if (!original && view !== "talk" && !planning()) change("office");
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
  if (inOffice() || view === "talk" || view === "botChat") return;
  const offsets = Array.from(
    workspace.querySelectorAll(".lane"),
    (l) => l.scrollTop,
  );
  workspace.replaceChildren();
  if (view === "organization")
    return organization(
      workspace,
      manage,
      (id) => {
        selectPerson(id);
        change("kanban");
      },
      (id) => compose(undefined, undefined, id),
    );
  if (view === "kanban") {
    kanban(workspace, scheduled, {
      refresh: render,
      compose: (id) => compose(undefined, undefined, id),
      run: (s) => {
        if (
          team[s.agent].busy ||
          !team[s.agent].placed ||
          !scheduled.includes(s)
        )
          return;
        scheduled.splice(scheduled.indexOf(s), 1);
        saveQueue();
        submit(s.agent, s.title, undefined, s.attachment);
      },
      automate: (s) => {
        s.automatic = !s.automatic;
        s.since ??= Date.now();
        saveQueue();
        render();
      },
      cancel: (s) => {
        scheduled.splice(scheduled.indexOf(s), 1);
        saveQueue();
        render();
      },
      review: (r) => {
        change("review");
        if (r)
          workspace.querySelectorAll("article").forEach((row) => {
            if (row.dataset.result === r.agent + "-" + r.at) {
              row.scrollIntoView({ block: "center" });
              row.classList.add("focusedResult");
            }
          });
      },
      chat: (room) => {
        change("botChat");
        bots.openRoom(room);
      },
      delegate: () => {
        change("botChat");
        bots.delegate();
      },
    });
    workspace
      .querySelectorAll(".lane")
      .forEach((l, i) => (l.scrollTop = offsets[i] ?? 0));
    return;
  }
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
          (s.manual
            ? " · 시작 대기"
            : " · 예약 " + new Date(s.due).toLocaleString("ko-KR")),
      );
      node(row, "h3", s.title);
      if (s.paused)
        action(row, s.manual ? "지금 시작" : "지난 예약 실행", () => {
          s.paused = false;
          saveQueue();
        });
      action(row, s.manual ? "대기 취소" : "예약 취소", () => {
        scheduled.splice(scheduled.indexOf(s), 1);
        saveQueue();
        log(team[s.agent].name, "예약 취소 · " + s.title);
        render();
      });
    }
    for (const a of team) {
      const failure = a.failure;
      if (!failure || a.assignment) continue;
      const row = node(workspace, "article", "");
      node(row, "small", a.name + " · 실행 실패");
      node(row, "h3", failure.job.title);
      node(row, "p", failure.reason);
      if (failure.job.verify) {
        node(row, "p", "아래 결과물에서 테스트를 다시 실행할 수 있습니다.");
      } else if (
        a.placed &&
        !a.busy &&
        (!failure.job.original || failure.job.original.status === "승인 대기")
      )
        action(row, "다시 실행", () =>
          submit(
            a.id,
            failure.content,
            failure.job.original,
            failure.job.attachment,
            failure.job.file,
          ),
        );
      action(row, "닫기", () => {
        a.clearFailure();
        render();
      });
    }
    for (const a of team)
      if (a.assignment)
        node(
          workspace,
          "article",
          a.name +
            " · " +
            label(staff[a.id]) +
            (a.assignment.verify
              ? " · 테스트 중 / "
              : a.assignment.file
                ? " · 코드 수정 / "
                : " · 진행 중  /  ") +
            a.assignment.title,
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
      new Date().toLocaleDateString("ko-KR") +
        " · 이 브라우저에서 완료된 응답 기준",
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
    usagePanel(workspace, render);
  }
}
function card(r: RecordItem) {
  const row = node(workspace, "article", "");
  row.dataset.result = r.agent + "-" + r.at;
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
  if (r.code) {
    const details = node(row, "details", "");
    node(
      details,
      "summary",
      r.code.file +
        " · 타입 검사 " +
        (r.code.typed ? "통과" : "실패") +
        " · 변경 보기",
    );
    node(details, "pre", r.body);
    node(
      details,
      "small",
      "코드를 확인한 후 실행하세요. Playwright가 이 PC에서 해당 브랜치의 코드를 실행합니다. 승인해도 자동 병합되지 않습니다.",
    );
    const a = team[r.agent];
    if (r.code.revision && a.placed && !a.busy)
      action(details, "워크트리 테스트 실행", () => {
        delete r.code!.test;
        a.send("테스트 실행", { title: r.title, verify: r });
        render();
      });
    if (!r.code.revision)
      node(
        details,
        "p",
        "변경이 크거나 비어 있습니다. 워크트리에서 확인하세요.",
      );
    if (r.code.test)
      node(
        row,
        "pre",
        (r.code.test.ok ? "테스트 통과" : "테스트 실패") +
          "\n" +
          r.code.test.output,
      );
  } else node(row, "p", r.body);
  if (r.feedback) node(row, "p", "수정 요청 · " + r.feedback);
  const buttons = node(row, "div", "", "actions");
  function decide(status: "승인 완료" | "반려") {
    r.status = status;
    log(team[r.agent].name, status + " · " + r.title);
    save();
  }
  if (r.status === "승인 대기") {
    if (!r.code || (r.code.typed && r.code.test?.ok))
      action(buttons, "승인", () => decide("승인 완료"), "primary");
    action(buttons, "수정 요청", () => compose(r));
    action(buttons, "반려", () => decide("반려"));
  }
  if (r.status === "승인 완료")
    action(buttons, "후속 업무 배정", () => compose(undefined, r));
  if (r.status === "승인 완료")
    action(buttons, "기억으로 저장", () => saveMemory(r));
  if (r.status === "승인 완료" && r.code?.test?.ok && r.code.typed)
    action(buttons, "업무 브랜치에 커밋", () => commit(r));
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
  startAutomation(scheduled, render, (text) => {
    change("botChat");
    bots.delegate();
    const input = document.querySelector<HTMLTextAreaElement>(
      ".delegateForm textarea",
    );
    if (input) input.value = text;
  });
  initHub(
    (agent, title) => {
      scheduled.push({
        agent,
        title,
        since: Date.now(),
        manual: true,
        paused: true,
        due: 0,
      });
      saveQueue();
      render();
    },
    (title, body) => {
      if (!team.some((a) => a.placed)) {
        compose();
        return;
      }
      compose(undefined, undefined, undefined, body);
      $<HTMLTextAreaElement>("#compose textarea").value = (
        "다음 변경에서 버그, 회귀 위험, 누락된 테스트를 검토하세요. " + title
      ).slice(0, 800);
    },
  );
  const switchChat = (collaboration: boolean) => {
    stop();
    change(collaboration ? "botChat" : "talk");
  };
  $("#expandChat").onclick = () => switchChat(false);
  bots = initTalk(
    () => compose(),
    () => change("office"),
    switchChat,
    true,
  );
  talk = initTalk(
    () => compose(),
    () => change("office"),
    switchChat,
  );
  for (const b of document.querySelectorAll<HTMLButtonElement>("#views button"))
    b.onclick = () => {
      if (b.id === "botChat" && view === "talk") return;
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
  manage = initManager(
    stop,
    (id) => {
      const tasks = scheduled.filter((s) => s.agent === id);
      return tasks.some((s) => s.manual || s.paused)
        ? "대기 업무"
        : tasks.length
          ? "예약 중"
          : "";
    },
    () => {
      panel.syncRoster();
      render();
    },
  );
  window.addEventListener("office-update", render);
  let previousState = "";
  const sync = () => {
    if (!planning()) return;
    const state = JSON.stringify(
      team.map((a) => [
        a.status,
        a.busy,
        a.progress,
        a.assignment?.title,
        a.turn?.kind,
        sessions[a.id].detail,
      ]),
    );
    if (previousState !== state) {
      previousState = state;
      render();
    }
  };
  window.addEventListener("thread-update", sync);
  window.addEventListener("live-update", sync);
  let day = new Date().toDateString();
  setInterval(() => {
    const now = new Date().toDateString();
    if (day !== now) {
      day = now;
      render();
    }
    for (const s of [...scheduled])
      if (!s.paused && s.due <= Date.now() && !team[s.agent].busy) {
        scheduled.splice(scheduled.indexOf(s), 1);
        saveQueue();
        submit(s.agent, s.title, undefined, s.attachment);
      }
  }, 1000);
  render();
}
