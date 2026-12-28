import { automation } from "./automation";
import { api, projectId } from "../project";
import { records } from "../agents/records";
import { team } from "../agents/team";
import type { RecordItem } from "../agents/records";
import type { Note } from "../../server/projects";
import { readSaved, writeSaved } from "../storage";
import "./hub.css";
type Project = { id: string; name: string; root: string };
import type { Branch } from "../../server/gitDesk";
type State = {
  head: string;
  base: string;
  dirty: boolean;
  repo: string;
  work: { id: number; branch: string; files: string[] }[];
  list: Branch[];
};
type Issue = { number: number; title: string; url: string };
async function post<T>(path: string, body: object = {}): Promise<T> {
  const res = await api("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "요청에 실패했습니다.");
  return data;
}
function el<K extends keyof HTMLElementTagNameMap>(
  p: HTMLElement,
  k: K,
  text = "",
  cls = "",
) {
  const x = document.createElement(k);
  x.className = cls;
  x.textContent = text;
  p.append(x);
  return x;
}
const dialog = document.createElement("dialog");
dialog.id = "projectHub";
dialog.setAttribute("aria-label", "프로젝트 관리");
document.body.append(dialog);
const header = el(dialog, "div", "", "hubLine"),
  title = el(header, "h2", "프로젝트"),
  tabs = el(dialog, "div", "", "hubTabs"),
  message = el(dialog, "div", "", "hubMessage"),
  body = el(dialog, "div", "", "hubBody");
message.setAttribute("role", "status");
let current = 0,
  locked = false;
async function run(action: () => unknown) {
  if (locked) return;
  locked = true;
  dialog.setAttribute("aria-busy", "true");
  message.textContent = "처리 중…";
  try {
    await action();
    if (message.textContent === "처리 중…") message.textContent = "";
  } catch (e) {
    message.textContent = e instanceof Error ? e.message : "요청 실패";
  } finally {
    locked = false;
    dialog.removeAttribute("aria-busy");
  }
}
function btn(
  p: HTMLElement,
  label: string,
  action: () => unknown,
  strong = false,
) {
  const b = el(p, "button", label, strong ? "hubStrong" : "");
  b.type = "button";
  b.onclick = () => void run(action);
  return b;
}
function field(p: HTMLElement, name: string, placeholder = "") {
  const input = el(p, "input");
  input.placeholder = placeholder || name;
  input.setAttribute("aria-label", name);
  return input;
}
function teamSelect(p: HTMLElement, shared: boolean) {
  const select = el(p, "select");
  select.ariaLabel = "담당 팀원";
  if (shared) select.add(new Option("공유 자료실", "-1"));
  for (const a of team)
    if (shared || a.placed)
      select.add(new Option(a.name + " · " + a.role, String(a.id)));
  return select;
}
let enqueue: (agent: number, title: string) => void;
let reviewDiff: (title: string, body: string) => void;
async function show(i: number, draft?: RecordItem) {
  if (!dialog.open) dialog.showModal();
  current = i;
  for (const [j, b] of Array.from(tabs.children).entries())
    b.setAttribute("aria-pressed", String(i === j));
  body.replaceChildren();
  body.scrollTop = 0;
  if (i === 0) await projects();
  else if (i === 1) await gitPanel();
  else if (i === 2) await library(draft);
  else automation(body, () => dialog.close());
}
function go(id: string) {
  if (team.some((a) => a.busy))
    throw Error("진행 중인 업무가 끝나면 전환하세요.");
  const url = new URL(location.href);
  if (id) url.searchParams.set("project", id);
  else url.searchParams.delete("project");
  location.assign(url.href);
}
async function projects() {
  const { list } = await post<{ list: Project[] }>("projects");
  el(body, "h3", "작업할 저장소");
  el(
    body,
    "p",
    "팀원 배치, 대화, 칸반, 사용량과 기억이 프로젝트별로 저장됩니다. 전환하면 화면을 다시 엽니다.",
  );
  for (const p of list) {
    const row = el(body, "div", "", "hubLine hubCard");
    const box = el(row, "div");
    el(box, "b", p.name);
    el(box, "small", p.root);
    if (p.id === projectId) el(row, "strong", "사용 중");
    else btn(row, "열기", () => go(p.id));
  }
  const box = el(body, "section", "", "hubCard");
  el(box, "h3", "로컬 Git 저장소 등록");
  el(
    box,
    "p",
    "커밋이 있는 신뢰하는 저장소만 등록하세요. 개발 업무를 맡기면 이 PC에서 프로젝트의 검사 코드가 실행됩니다.",
  );
  const row = el(box, "div", "", "hubLine");
  const input = field(
    row,
    "저장소 절대 경로",
    "예시  D:\\WorkSpace\\my-project",
  );
  btn(
    row,
    "등록 후 열기",
    async () => {
      if (!input.value.trim()) throw Error("폴더 경로를 입력하세요.");
      const { id } = await post<{ id: string }>("projects", {
        path: input.value.trim(),
      });
      go(id);
    },
    true,
  );
  btn(body, "이 프로젝트 팀원 관리", () => {
    dialog.close();
    document.getElementById("manage")!.click();
  });
}
async function gitPanel() {
  const state = await post<State>("git");
  const { base, repo, head, list, work } = state;
  el(
    body,
    "h3",
    (repo || "로컬 저장소") +
      "  ·  " +
      (base || "분리된 HEAD") +
      "  ·  " +
      head.slice(0, 8),
  );
  el(
    body,
    "p",
    state.dirty
      ? "기준 폴더에 미커밋 변경이 있어 통합 적용이 제한됩니다."
      : "기준 폴더에 미커밋 변경이 없습니다.",
  );
  const files = work.flatMap((w) => w.files);
  const conflicts = [
    ...new Set(files.filter((f, i) => files.indexOf(f) !== i)),
  ];
  if (conflicts.length)
    el(body, "p", "수정 파일 겹침 · " + conflicts.join(", "), "hubWarning");
  const details = el(body, "details", "", "hubCard");
  el(
    details,
    "summary",
    "팀원 작업 폴더 " + work.length + "개 · 변경 " + files.length + "건",
  );
  for (const w of work)
    el(
      details,
      "p",
      team[w.id].name +
        " · " +
        w.branch +
        " · " +
        (w.files.join(", ") || "변경 없음"),
    );
  if (repo) {
    const issues = el(body, "section");
    btn(issues, "GitHub 열린 이슈 조회", async () => {
      const { issues: items } = await post<{ issues: Issue[] }>("git", {
        action: "issues",
        repo,
        confirm: true,
      });
      issues.replaceChildren();
      el(issues, "h3", "열린 이슈 " + items.length + "건");
      const imported = readSaved<string[]>("imported-issues", []);
      for (const issue of items) {
        const line = el(issues, "div", "", "hubLine hubCard");
        el(line, "b", "#" + issue.number + " " + issue.title);
        const owner = teamSelect(line, false);
        const button = btn(line, "칸반 대기", () => {
          if (!owner.value || imported.includes(issue.url)) return;
          enqueue(
            +owner.value,
            "#" + issue.number + " " + issue.title + "\n" + issue.url,
          );
          imported.push(issue.url);
          writeSaved("imported-issues", imported);
          button.disabled = true;
          button.textContent = "등록됨";
          if (
            records.some(
              (r) => r.status === "승인 완료" && r.title.endsWith(issue.url),
            )
          )
            btn(line, "이슈 닫기", async () => {
              if (!confirm(repo + " #" + issue.number + " 이슈를 닫을까요?"))
                return;
              await post("git", {
                action: "closeIssue",
                repo,
                id: issue.number,
                confirm: true,
              });
              line.textContent = "처리 완료 · " + issue.title;
            });
        });
        if (imported.includes(issue.url)) {
          button.disabled = true;
          button.textContent = "등록됨";
        }
      }
    });
  }
  const selected = new Set<string>();
  const line = el(body, "div", "", "hubLine");
  el(line, "h3", "업무 브랜치 및 통합 이력");
  const perform = async (action: string, prompt: string, b?: Branch) => {
    if (!confirm(prompt)) return;
    message.textContent = "Git 작업 중 · 완료까지 창을 유지하세요.";
    const result = await post<{ message: string }>("git", {
      action,
      repo,
      hash: b?.hash ?? head,
      branch: b?.branch,
      branches: [...selected],
      confirm: true,
    });
    message.textContent = result.message;
    await show(1);
  };
  btn(
    line,
    "선택 항목 통합 검사",
    () => {
      if (!selected.size) throw Error("업무 브랜치를 선택하세요.");
      return perform(
        "integrate",
        "선택한 " +
          selected.size +
          "건을 별도 폴더에서 병합하고 TypeScript, Vite 프로젝트 빌드 및 Playwright 검사를 실행할까요?",
      );
    },
    true,
  );
  if (!list.length)
    el(
      body,
      "p",
      "대표실에서 테스트를 통과한 코드 결과를 승인하고 ‘업무 브랜치에 커밋’을 선택하세요.",
    );
  for (const b of list) {
    const card = el(body, "section", "", "hubCard"),
      row = el(card, "label", "", "hubRow");
    if (b.tested === undefined) {
      const check = field(row, "통합 대상 " + b.title);
      check.type = "checkbox";
      check.onchange = () =>
        check.checked ? selected.add(b.branch) : selected.delete(b.branch);
    }
    el(row, "b", b.title);
    el(
      card,
      "small",
      b.branch +
        " · " +
        b.hash.slice(0, 8) +
        " · " +
        new Date(b.at).toLocaleString("ko-KR"),
    );
    el(card, "p", b.files.join(", "));
    if (b.tested !== undefined)
      el(
        card,
        "strong",
        b.applied ? "로컬 적용 완료" : b.tested ? "통합 통과" : "통합 실패",
      );
    const buttons = el(card, "div", "", "hubRow");
    if (b.output) {
      const report = el(card, "details");
      el(report, "summary", "검사 기록");
      el(report, "pre", b.output);
    }
    const diff = async () =>
      (
        await post<{ message: string }>("git", {
          action: "diff",
          branch: b.branch,
          confirm: true,
        })
      ).message;
    btn(buttons, "변경 보기", async () => {
      const old = card.querySelector(".branchDiff");
      if (old) old.remove();
      else el(card, "pre", await diff(), "branchDiff");
    });
    btn(
      buttons,
      b.tested === false ? "실패 원인 분석 요청" : "AI 리뷰 요청",
      async () => {
        const text = await diff();
        dialog.close();
        reviewDiff(
          b.title,
          b.output ? "검사 기록\n" + b.output + "\n변경 사항\n" + text : text,
        );
      },
    );
    if (b.tested && !b.applied && head === b.verified && !state.dirty)
      btn(buttons, "로컬 반영", () =>
        perform(
          "apply",
          base + "에 " + b.hash.slice(0, 8) + "을 반영할까요?",
          b,
        ),
      );
    if (b.applied && head === b.hash) {
      btn(buttons, "복구안 검사", () => {
        selected.clear();
        selected.add(b.branch);
        return perform(
          "rollback",
          "적용 전 상태로 되돌리는 새 변경을 만들어 검사할까요?",
        );
      });
      if (repo)
        btn(buttons, "릴리스 초안", () =>
          perform(
            "release",
            repo + "에서 현재 커밋의 GitHub 릴리스 초안을 만들까요?",
            b,
          ),
        );
    }
    if (repo && b.tested !== false && !b.pr)
      btn(buttons, "푸시 및 PR 생성", () =>
        perform(
          "pr",
          repo +
            "에 " +
            b.branch +
            "를 푸시하고 " +
            base +
            " 대상 PR을 만들까요?",
          b,
        ),
      );
    if (b.pr) {
      if (/^https:\/\/github\.com\//.test(b.pr)) {
        const link = el(buttons, "a", "PR 열기");
        link.href = b.pr;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
      if (b.tested && !b.merged)
        btn(buttons, "GitHub 병합 요청", () =>
          perform("merge", repo + "의 " + base + "에 PR을 병합할까요?", b),
        );
      if (b.merged) el(card, "small", "GitHub 병합 요청 전송됨");
    }
  }
}

async function library(draft?: RecordItem) {
  let { notes } = await post<{ notes: Note[] }>("library");
  const grid = el(body, "div", "", "hubGrid"),
    rail = el(grid, "div"),
    right = el(grid, "div");
  const search = field(rail, "자료 검색", "제목·내용·팀원 검색");
  search.type = "search";
  const list = el(rail, "div", "", "hubNotes");
  function draw() {
    list.replaceChildren();
    for (const n of notes) {
      const owner = n.owner < 0 ? "공유" : team[n.owner].name;
      if (
        !(owner + " " + n.title + " " + n.text)
          .toLowerCase()
          .includes(search.value.trim().toLowerCase())
      )
        continue;
      const b = btn(list, n.title, () => open(n));
      el(b, "small", owner + " · " + (n.use ? "AI 참조" : "보관만"));
    }
    if (!list.childElementCount) el(list, "p", "표시할 자료가 없습니다.");
  }
  search.oninput = draw;
  const tools = el(right, "div", "", "hubLine");
  const owner = teamSelect(tools, true);
  btn(tools, "새 자료", () => open());
  const name = field(right, "자료 제목", "제목 · 개발 규칙, 선호도, 회의록 등");
  name.maxLength = 100;
  const text = el(right, "textarea");
  text.placeholder = "공유 자료 또는 이 팀원만 참조할 기억을 작성하세요.";
  text.ariaLabel = "자료 내용";
  text.maxLength = 40000;
  const file = field(right, "문서 불러오기");
  file.type = "file";
  file.accept = ".md,.txt,.csv,.json,.pdf,.png,.jpeg,.jpg";
  el(
    right,
    "small",
    "텍스트는 본문으로 불러옵니다. PDF·PNG·JPG는 최대 5MB이며 AI에는 작성한 설명만 전달됩니다.",
  );
  const attached = el(right, "div", "", "hubRow");
  let upload = "",
    filename = "",
    detach = false;
  file.onchange = () =>
    void run(async () => {
      const f = file.files?.[0];
      if (!f) return;

      if (f.size > 5242880) throw Error("5MB 이하의 파일을 선택하세요.");
      if (["application/pdf", "image/jpeg", "image/png"].includes(f.type)) {
        upload = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(Error("파일 읽기 실패"));
          r.readAsDataURL(f);
        });
        filename = f.name;
        attached.textContent = "첨부 예정 · " + filename;
        if (!name.value) name.value = f.name.slice(0, 100);
        if (!text.value) text.value = "첨부 문서 · " + f.name;
        return;
      }
      const value = await f.text();
      if (value.length > 40000 || value.includes("\0"))
        throw Error("4만 자 이내 텍스트 문서를 선택하세요.");
      text.value = value;
      name.value = f.name.slice(0, 100);
    });
  const check = el(right, "label", "", "hubRow");
  const use = field(check, "AI 참조 허용");
  use.type = "checkbox";
  el(check, "b", "AI 참조 허용");
  el(
    right,
    "p",
    "허용하면 관련 내용이 이 프로젝트의 AI 서비스에 전달됩니다. 팀원 기억은 해당 팀원의 요청에만 추가됩니다. 비밀번호와 키는 기록하지 마세요.",
  );
  const bar = el(right, "div", "", "hubRow");
  let selected: Note | undefined;
  function open(n?: Note) {
    selected = n;
    upload = "";
    filename = "";
    detach = false;
    attached.replaceChildren();
    const attachment = n?.attachment;
    if (attachment) {
      btn(attached, attachment.name + " 내려받기", async () => {
        const { url } = await post<{ url: string }>("attachment", {
          id: attachment.id,
        });
        const a = document.createElement("a");
        a.href = url;
        a.download = attachment.name;
        a.click();
      });
      btn(attached, "첨부 해제", () => {
        detach = true;
        attached.textContent = "저장 시 첨부 해제";
      });
    }
    name.value = n?.title ?? "";
    text.value = n?.text ?? "";
    owner.value = String(n?.owner ?? -1);
    use.checked = !!n?.use;
    file.value = "";
    remove.hidden = !n?.id;
  }
  async function update(action: string) {
    if (action === "delete" && !confirm("이 기록을 삭제할까요?")) return;
    if (action === "save" && (!name.value.trim() || !text.value.trim()))
      throw Error("제목과 내용을 입력하세요.");
    const result = await post<{ notes: Note[] }>("library", {
      action,
      upload,
      filename,
      detach,
      note: {
        ...selected,
        text: text.value,
        title: name.value,
        owner: +owner.value,
        use: use.checked,
      },
    });
    notes = result.notes;
    search.value = "";
    draw();
    open(action === "delete" ? undefined : notes[0]);
    message.textContent =
      action === "delete" ? "삭제했습니다." : "저장했습니다.";
  }
  btn(bar, "저장", () => update("save"), true);
  btn(bar, "최근 대화 요약", () => {
    const id = +owner.value;
    if (id < 0) throw Error("먼저 팀원을 선택하세요.");
    const lines = team[id].messages
      .slice(1)
      .filter((m) => !m.mirror && !m.room)
      .slice(-12);
    if (!lines.length) throw Error("최근 개인 대화가 없습니다.");
    const summary = lines
      .map(
        (m) =>
          (m.role === "user" ? "요청" : "응답") +
          " · " +
          m.content.replace(/\s+/g, " ").slice(0, 180),
      )
      .join("\n");
    if (text.value && !confirm("작성 내용을 최근 대화 발췌로 교체할까요?"))
      return;
    open();
    owner.value = String(id);
    name.value =
      team[id].name + " 대화 요약 · " + new Date().toLocaleDateString();
    text.value = summary;
  });
  const remove = btn(bar, "삭제", () => update("delete"));
  draw();
  open();
  if (draft) {
    owner.value = String(draft.agent);
    name.value = draft.title.slice(0, 100);
    text.value = draft.body.slice(0, 40000);
  }
}
export function saveMemory(r: RecordItem) {
  void run(() => show(2, r));
}
export function commit(r: RecordItem) {
  void run(async () => {
    if (
      !confirm(
        "테스트한 변경을 새 로컬 업무 브랜치에 커밋할까요? 커밋한 뒤 팀원 폴더는 이전 기준으로 돌아갑니다.",
      )
    )
      return;
    if (!dialog.open) dialog.showModal();
    const { message: result } = await post<{ message: string }>("git", {
      action: "commit",
      confirm: true,
      id: r.agent,
      revision: r.code?.revision,
      title: r.title,
    });
    message.textContent = result;
    await show(1);
  });
}
export function initHub(queue: typeof enqueue, review: typeof reviewDiff) {
  enqueue = queue;
  reviewDiff = review;
  const launcher = document.getElementById("projects")!;
  launcher.onclick = () => void run(() => show(current));
  dialog.oncancel = (e) => {
    if (locked) e.preventDefault();
  };
  btn(header, "닫기", () => dialog.close());
  ["프로젝트", "Git · 검토", "기억 · 자료실", "자동화"].forEach((label, i) =>
    btn(tabs, label, () => show(i)),
  );
  void post<{ list: Project[] }>("projects")
    .then(({ list }) => {
      const p = list.find((p) => p.id === projectId);
      if (p) {
        title.textContent = p.name;
        launcher.title = p.root;
        if (projectId) launcher.textContent = p.name + " ▾";
      }
    })
    .catch(() => {
      launcher.title = "프로젝트 연결 확인";
    });
}
