import { team } from "../agents/team";
import { staff, departments, ranks } from "../staff";
import { records, type RecordItem } from "../agents/records";
import { sessions } from "../agents/live";
import { portrait } from "./manager";
import { openMonitor } from "./monitor";
import { readSaved, writeSaved, storage } from "../storage";
import type { Mission, Interrupted } from "../agents/mission";
import "./planning.css";

export type Scheduled = {
  agent: number;
  title: string;
  due: number;
  paused?: boolean;
  attachment?: string;
  manual?: boolean;
  automatic?: boolean;
  since?: number;
};
function el<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  cls: string,
  text = "",
) {
  const item = document.createElement(tag);
  item.className = cls;
  item.textContent = text;
  parent.append(item);
  return item;
}
function button(parent: HTMLElement, title: string, fn: () => void, cls = "") {
  const b = el(parent, "button", cls, title);
  b.onclick = fn;
  return b;
}
let dept = -1,
  person = -1;
export function organization(
  root: HTMLElement,
  manage: (id?: number) => void,
  board: (id: number) => void,
  assign: (id: number) => void,
) {
  const placed = team.filter((a) => a.placed);
  const header = el(root, "div", "planHead");
  const title = el(header, "div", "");
  el(title, "h2", "", "조직도");
  el(
    title,
    "small",
    "",
    departments.length +
      "개 팀 · 배치 " +
      placed.length +
      "명 · 팀장 " +
      placed.filter((a) => staff[a.id].rank === "팀장").length +
      "명",
  );
  button(header, "팀원 관리", () => manage(), "accent");
  const chief = el(root, "div", "chief");
  el(chief, "b", "", "대표 · 나");
  el(chief, "small", "", "업무 지시 및 최종 승인");
  const grid = el(root, "div", "orgTree");
  function member(parent: HTMLElement, id: number) {
    const a = team[id],
      m = staff[id];
    const row = el(
      parent,
      "div",
      "person " + (m.rank === "팀장" ? "headPerson" : ""),
    );
    const profile = button(row, "", () => manage(id), "profile");
    profile.setAttribute("aria-label", m.name + " 직급 및 프로필 수정");
    profile.append(portrait(m.avatar, 52, m));
    const text = el(profile, "div", "");
    el(text, "strong", "", m.name);
    el(text, "span", "rank", m.rank);
    el(text, "small", "", m.role);
    const status = el(
      row,
      "span",
      "presence" + (a.busy ? " active" : ""),
      a.placed ? a.status : "미배치",
    );
    status.title = a.progress;
    if (a.placed) {
      const links = el(row, "div", "personLinks");
      button(links, "업무 보기", () => board(id));
      button(links, "＋ 배정", () => assign(id));
    }
  }
  departments.forEach((name, d) => {
    const group = placed
      .filter((a) => staff[a.id].dept === d)
      .sort(
        (a, b) =>
          ranks.indexOf(staff[a.id].rank) - ranks.indexOf(staff[b.id].rank) ||
          staff[a.id].seat - staff[b.id].seat,
      );
    const branch = el(grid, "section", "branch");
    const bar = el(branch, "div", "planHead");
    el(bar, "h3", "", name);
    el(
      bar,
      "small",
      "",
      group.length +
        "명 · 작업 중 " +
        group.filter((a) => a.busy).length +
        "명",
    );
    if (!group.some((a) => staff[a.id].rank === "팀장"))
      button(
        branch,
        "팀장 공석 · 직급 설정",
        () => manage(group[0]?.id),
        "vacancy",
      );
    for (const a of group) member(branch, a.id);
  });
  const bench = team.filter((a) => !a.placed);
  if (bench.length) {
    el(root, "h3", "", "미배치 " + bench.length + "명");
    const group = el(root, "div", "orgBench");
    for (const a of bench) member(group, a.id);
  }
}
type BoardActions = {
  refresh: () => void;
  compose: (id?: number) => void;
  run: (s: Scheduled) => void;
  automate: (s: Scheduled) => void;
  cancel: (s: Scheduled) => void;
  review: (r?: RecordItem) => void;
  chat: (room?: string) => void;
  delegate: () => void;
};
type Task = {
  id: number;
  title: string;
  column: number;
  status: string;
  note?: string;
  author?: string;
  actions?: [string, () => void][];
};
export function selectPerson(id: number) {
  person = id;
  dept = staff[id].dept;
}
export function kanban(
  root: HTMLElement,
  queue: Scheduled[],
  act: BoardActions,
) {
  if (person >= 0 && dept >= 0 && staff[person].dept !== dept) person = -1;
  const header = el(root, "div", "planHead");
  el(header, "h2", "", "업무 보드");
  const controls = el(header, "div", "planControls");
  const teams = el(controls, "select", "");
  teams.ariaLabel = "팀 필터";
  teams.add(new Option("전체 팀", "-1"));
  departments.forEach((d, i) => teams.add(new Option(d, String(i))));
  teams.value = String(dept);
  teams.onchange = () => {
    dept = +teams.value;
    person = -1;
    act.refresh();
  };
  const members = el(controls, "select", "");
  members.ariaLabel = "담당자 필터";
  members.add(new Option("전체 담당자", "-1"));
  staff.forEach((a, i) => {
    if (dept < 0 || dept === a.dept) members.add(new Option(a.name, String(i)));
  });
  members.value = String(person);
  members.onchange = () => {
    person = +members.value;
    act.refresh();
  };
  button(
    controls,
    "＋ 새 업무",
    () =>
      act.compose(
        person >= 0 ? person : staff.findIndex((m) => m.dept === dept),
      ),
    "accent",
  );
  if (!storage.getItem("chz-delegation"))
    button(controls, "팀장에게 위임", act.delegate);
  const tasks: Task[] = [];
  for (const s of queue) {
    const actions: Task["actions"] = [];
    if ((s.manual || s.paused) && !team[s.agent].busy && team[s.agent].placed)
      actions.push(["지금 시작", () => act.run(s)]);
    if (s.manual && s.paused && !s.attachment)
      actions.push([
        s.automatic ? "자동 해제" : "자동 허용",
        () => act.automate(s),
      ]);
    actions.push(["취소", () => act.cancel(s)]);
    tasks.push({
      id: s.agent,
      title: s.title,
      column: 0,
      status: s.automatic
        ? "자동 허용"
        : s.manual
          ? "시작 대기"
          : s.paused
            ? "지난 예약"
            : "예약",
      note: s.manual ? undefined : new Date(s.due).toLocaleString("ko-KR"),
      actions,
    });
  }
  const mission = readSaved<Mission | null>("mission-progress", null);
  if (mission?.busy) {
    const room = "delegate," + storage.getItem("chz-delegation");
    for (const group of mission.groups ?? []) {
      if (group.lead === mission.leader) continue;
      tasks.push({
        id: group.lead,
        title: group.brief,
        column:
          group.phase === "협의 대기" ? 0 : group.phase === "보고 제출" ? 2 : 1,
        status: group.phase,
        note: "팀장 협의 · " + mission.text,
        actions: [["협업 대화", () => act.chat(room)]],
      });
    }
    for (const { id, task, phase, manager } of [
      {
        id: mission.leader,
        task: mission.text,
        phase: undefined,
        manager: undefined,
      },
      ...(mission.tasks ?? []),
    ]) {
      const detail = mission.tasks?.find((t) => t.id === id);
      const delivered =
        id !== mission.leader &&
        mission.events.some((e) => e.id === id && e.kind.startsWith("결과 →"));
      if (delivered && mission.events.some((e) => e.id === id && e.code))
        continue;
      tasks.push({
        id,
        title: task,
        column:
          phase === "대기" || phase === "선행 업무 대기"
            ? 0
            : delivered || phase === "팀장 검토"
              ? 2
              : 1,
        status: phase ?? (delivered ? "팀장 검토" : mission.stage),
        note:
          id === mission.leader
            ? "팀장 위임"
            : [
                team[manager ?? mission.leader].name + " 팀장 요청",
                detail?.after?.length
                  ? "선행 " + detail.after.map((i) => team[i].name).join(", ")
                  : "",
                detail?.acceptance ? "완료 조건 " + detail.acceptance : "",
                detail?.feedback ? "수정 요청 " + detail.feedback : "",
                mission.text,
              ]
                .filter(Boolean)
                .join(" · "),
        actions: [
          ["협업 대화", () => act.chat(room)],
          ["로그", () => openMonitor(id)],
        ],
      });
    }
  }
  const issues = readSaved<Interrupted[]>("mission-issues", []);
  for (const item of issues) {
    tasks.push({
      id: item.leader,
      title: item.text,
      column: 0,
      status: "위임 " + item.stage,
      note: item.reason,
      actions: [
        ["협업 대화", () => act.chat(item.room)],
        [
          "보드에서 닫기",
          () => {
            writeSaved(
              "mission-issues",
              issues.filter((x) => x.room !== item.room),
            );
            act.refresh();
          },
        ],
      ],
    });
    for (const t of item.tasks)
      tasks.push({
        id: t.id,
        title: t.task,
        column: 0,
        status:
          t.phase === "실패"
            ? "실패"
            : t.phase === "검수 통과" || t.phase === "최종 검토"
              ? "결과 보존 · 위임 중단"
              : "위임 중단",
        note: t.feedback ?? item.text,
        actions: [["협업 대화", () => act.chat(item.room)]],
      });
  }
  for (const a of team) {
    const live = sessions[a.id],
      job = a.assignment;
    if (job || (live.running && live.link?.development) || a.turn) {
      tasks.push({
        id: a.id,
        title: job?.title ?? a.messages.at(-1)?.content ?? "작업",
        column: 1,
        status: job?.verify
          ? "테스트 중"
          : live.pending
            ? "수정 승인 대기"
            : (a.turn?.kind ?? a.status),
        note: a.progress,
        actions: live.running
          ? [["실시간 로그", () => openMonitor(a.id)]]
          : a.turn
            ? [["협업 대화", () => act.chat()]]
            : undefined,
      });
    }
    if (a.failure && !job)
      tasks.push({
        id: a.id,
        title: a.failure.job.title,
        column: 0,
        status: "실행 실패",
        note: a.failure.reason,
        actions: [["복구 확인", () => act.review()]],
      });
  }
  for (const r of records) {
    if (
      r.status === "대화" ||
      r.status === "수정 요청" ||
      team[r.agent].assignment?.verify === r
    )
      continue;
    const column = r.status === "승인 완료" ? 3 : r.status === "반려" ? 0 : 2;
    for (const contribution of r.contributions ?? [])
      tasks.push({
        id: contribution.id,
        author: contribution.author,
        title: contribution.task,
        column,
        status: r.status,
        note:
          (contribution.manager ?? r.author ?? "팀장") + " 팀장 · " + r.title,
        actions: [
          ["팀 보고서", () => act.review(r)],
          ["협업 대화", () => act.chat(r.room)],
        ],
      });
    tasks.push({
      id: r.agent,
      title: r.title,
      column,
      status: r.status,
      note: r.code?.file ?? new Date(r.at).toLocaleString("ko-KR"),
      author: r.author,
      actions: [
        [
          r.status === "승인 대기" ? "결과 검토" : "결과 보기",
          () => act.review(r),
        ],
        ...(r.room
          ? [["협업 대화", () => act.chat(r.room)] as [string, () => void]]
          : []),
      ],
    });
  }
  const visible = tasks.filter(
    (t) =>
      (dept === -1 || staff[t.id].dept === dept) &&
      (person === -1 || person === t.id),
  );
  const count = visible.filter((t) => t.column === 3).length;
  const summary = el(root, "div", "boardSummary");
  el(
    summary,
    "span",
    "",
    "전체 " + visible.length + "건　·　완료 " + count + "건",
  );
  const meter = el(summary, "div", "");
  el(meter, "div", "").style.width =
    (count / Math.max(1, visible.length)) * 100 + "%";
  el(
    summary,
    "strong",
    "",
    Math.round((count / Math.max(1, visible.length)) * 100) + "%",
  );
  const grid = el(root, "div", "lanes");
  ["대기", "진행 중", "검토 중", "완료"].forEach((name, i) => {
    const list = visible.filter((t) => t.column === i);
    const lane = el(grid, "section", "lane");
    lane.dataset.column = String(i);
    const head = el(lane, "h3", "", name);
    el(head, "span", "", String(list.length));
    if (!list.length)
      el(
        lane,
        "div",
        "noTasks",
        [
          "대기 중인 업무가 없습니다.",
          "시작한 업무가 여기에 표시됩니다.",
          "검토할 결과가 없습니다.",
          "승인한 업무가 여기에 표시됩니다.",
        ][i],
      );
    for (const t of list) {
      const card = el(lane, "div", "taskCard");
      const m = staff[t.id];
      const meta = el(card, "div", "taskMeta");
      meta.append(portrait(m.avatar, 34, m));
      el(meta, "strong", "", t.author ?? m.name);
      el(meta, "small", "", departments[m.dept] ?? "미배치");
      el(card, "span", "phase", t.status);
      const title = el(card, "div", "taskTitle", t.title);
      title.title = t.title;
      if (t.note) el(card, "small", "taskNote", t.note).title = t.note;
      if (t.actions?.length) {
        const actions = el(card, "div", "taskLinks");
        for (const [label, fn] of t.actions) button(actions, label, fn);
      }
    }
  });
}
