import { api, projectId } from "../project";
import {
  efforts,
  type Effort,
  engines,
  type Engine,
  type Status,
} from "../agents/providers";
import type { Member } from "../staff";

async function post(path: string, body: object = {}) {
  const response = await api("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(path === "connections" ? 25000 : 15000),
  });
  if (!response.ok) throw Error();
  return response.json();
}
export function connections(root: HTMLElement) {
  let original: string[] = [],
    drafts: string[] = [],
    statuses: Partial<Record<Engine, Status>> = {},
    id = 0,
    member: Member,
    version = 0;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
    root.querySelector<T>(s)!;
  function showStatus() {
    for (const key of ["codex", "claude", "agy", "api"] as const) {
      const tag = $('[data-service="' + key + '"]');
      const status = statuses[key];
      tag.textContent =
        status === "로그아웃" || status === "로그인 만료"
          ? "설치됨 · " + status
          : status || "확인 중…";
      tag.dataset.ok = String(
        ["로그인됨", "키 설정됨"].includes(tag.textContent),
      );
    }
    $("#loginHelp").hidden = !["로그아웃", "로그인 만료"].includes(
      statuses.claude || "",
    );
  }
  async function refresh() {
    const current = ++version;
    statuses = {};
    showStatus();
    try {
      const next = await post("connections");
      if (version === current) statuses = next;
    } catch {
      if (version === current)
        statuses = {
          api: "확인 불가",
          codex: "확인 불가",
          claude: "확인 불가",
          agy: "확인 불가",
        };
    }
    if (version === current) showStatus();
  }
  function display() {
    if (!root.childElementCount) return;
    $("strong").textContent = member.name + " · " + member.role;
    const engine = $<HTMLSelectElement>("#engine"),
      model = $<HTMLInputElement>("#model"),
      soul = $<HTMLTextAreaElement>("#soul");
    engine.value = member.engine;
    const effort = $<HTMLSelectElement>("#effort");
    effort.value = member.effort ?? "";
    effort.parentElement!.hidden = !["codex", "claude"].includes(member.engine);
    model.value = member.model;
    model.disabled = ["auto", "mock"].includes(member.engine);
    model.placeholder = model.disabled
      ? "자동 선택"
      : "비우면 서비스 기본 모델";
    $("#branch").textContent =
      "전용 브랜치 · codex/chz-office-" +
      (projectId ? projectId + "-" : "") +
      String(id + 1).padStart(2, "0");
    $("#path").textContent =
      ".office/" +
      (projectId ? "projects/" + projectId + "/" : "") +
      String(id + 1).padStart(2, "0") +
      "/soul.md";
    soul.value = drafts[id] ?? "";
    soul.disabled = drafts[id] === undefined;
    $("#policy").textContent = {
      auto: "OpenAI API 키가 없거나 호출에 실패하면 모의 응답을 사용합니다.",
      mock: "외부 연결 없이 예시를 표시합니다. soul.md는 적용되지 않습니다.",
      codex:
        "codex login으로 연결하세요. 코드 변경은 전용 브랜치에만 적용됩니다.",
      claude:
        "claude auth login으로 연결하세요. 모델 별칭은 sonnet, opus, haiku 등을 사용할 수 있습니다.",
      agy: "agy login으로 연결하세요. agy models의 모델 ID를 입력하세요. 로컬 CLI 권한 설정을 확인하세요.",
      api: "서버의 OPENAI_API_KEY를 사용합니다. 키 유효성은 실행 시 확인됩니다.",
    }[member.engine];
  }
  function mount() {
    root.innerHTML = `<div class="serviceHead"><strong></strong><button id="recheck">↻ 다시 확인</button></div>
 <div class="services">${(["codex", "claude", "agy", "api"] as const).map((k) => "<div>" + engines[k] + '<small data-service="' + k + '"></small></div>').join("")}</div>
 <div id="loginHelp" hidden>Claude Code를 사용하려면 터미널에서 <code>claude auth login</code>을 실행한 뒤 ‘다시 확인’을 누르세요.</div>
 <div class="modelLine"><label>실행 서비스<select id="engine"></select></label><label>모델 ID<input id="model" autocomplete="off" maxlength="96"></label></div>
 <label>실시간 추론 강도<select id="effort"><option value="">모델 기본값</option></select></label>
 <small id="policy"></small><small id="branch"></small>
 <label>업무 원칙 · soul.md <small id="path"></small><textarea id="soul" maxlength="4000" placeholder="불러오는 중…"></textarea></label>
 <small>이 PC의 CLI 로그인을 공유합니다. 실행 시 업무 원칙과 요청이 선택한 서비스로 전송되며 사용량이 발생할 수 있습니다.</small>`;
    const engine = $<HTMLSelectElement>("#engine"),
      model = $<HTMLInputElement>("#model"),
      soul = $<HTMLTextAreaElement>("#soul");
    for (const [key, title] of Object.entries(engines))
      engine.add(new Option(title, key));
    const effort = $<HTMLSelectElement>("#effort");
    for (const value of efforts) effort.add(new Option(value, value));
    effort.onchange = () => {
      member.effort = (effort.value || undefined) as Effort | undefined;
    };
    engine.onchange = () => {
      member.engine = engine.value as Engine;
      member.model = "";
      delete member.effort;
      display();
    };
    model.oninput = () => (member.model = model.value.trim());
    soul.oninput = () => (drafts[id] = soul.value);
    $("#recheck").onclick = refresh;
    void refresh();
    post("souls")
      .then((data) => {
        if (!root.contains(soul)) return;
        original = data.souls;
        drafts = original.slice();
        display();
      })
      .catch(
        () => (soul.placeholder = "불러오기 실패 · 창을 다시 열어 주세요."),
      );
  }
  return {
    select(i: number, m: Member) {
      id = i;
      member = m;
      display();
    },
    open() {
      if (!root.childElementCount) mount();
      display();
    },
    reset() {
      version++;
      root.replaceChildren();
      original = [];
      drafts = [];
    },
    dirty(i: number) {
      return drafts[i] !== original[i];
    },
    async save() {
      const changes = drafts.flatMap((text, id) =>
        text === original[id] ? [] : [{ id, text, before: original[id] }],
      );
      if (changes.length) {
        await post("souls", { changes });
        original = drafts.slice();
      }
    },
  };
}
