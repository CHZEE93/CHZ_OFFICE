import { staff } from "../staff";
import { log } from "./records";
import type { RecordItem } from "./records";
import type { Agent } from "./team";

const key = (id: number) => (id === 2 ? "chz-live-v1" : "chz-live-v1-" + id);
const signature = (id: number) => JSON.stringify(staff[id]);
type Link = {
  token: string;
  profile: string;
  request?: string;
  question?: string;
  development?: boolean;
};
type Snapshot = {
  code?: RecordItem["code"];
  body?: string;
  busy: boolean;
  connected: boolean;
  answer: string;
  error: string;
  model: string;
  events: { detail: string; at: number }[];
};
function load(id: number): Link | undefined {
  try {
    const link = JSON.parse(sessionStorage.getItem(key(id)) || "null");
    if (link?.profile === signature(id)) return link;
  } catch {}
}
export const sessions = staff.map((_, id) => ({
  link: load(id),
  develop: false,
  running: false,
  stopping: false,
  detail: "",
  model: "",
  events: [] as Snapshot["events"],
}));
export function enabled(id: number) {
  return sessions[id].link?.profile === signature(id);
}
function persist(id: number) {
  const { link } = sessions[id];
  try {
    if (link) sessionStorage.setItem(key(id), JSON.stringify(link));
    else sessionStorage.removeItem(key(id));
  } catch {
    log(
      staff[id].name,
      "탭 저장 공간 부족 · 새로고침하면 작업을 다시 연결할 수 없습니다.",
    );
  }
  window.dispatchEvent(new Event("live-update"));
}
export function toggleLive(id: number) {
  const live = sessions[id];
  if (live.running) return;
  live.link = enabled(id)
    ? undefined
    : { token: crypto.randomUUID(), profile: signature(id) };
  live.detail = "";
  live.develop = false;
  live.model = "";
  live.events = [];
  persist(id);
}
async function post(
  id: number,
  action: string,
  text?: string,
): Promise<Snapshot> {
  const { link } = sessions[id];
  const res = await fetch("/api/live", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(6000),
    body: JSON.stringify({
      id,
      action,
      development: link?.development,
      token: link?.token,
      request: link?.request,
      text: action === "start" ? text : undefined,
      member:
        action === "start"
          ? {
              ...staff[id],
              engine: "codex",
              model: staff[id].engine === "codex" ? staff[id].model : "",
            }
          : undefined,
    }),
  });
  return res.json();
}
export function stopLive(id: number) {
  const live = sessions[id];
  if (!live.running) return;
  live.stopping = true;
  window.dispatchEvent(new Event("live-update"));
}
export function restoreLive(a: Agent) {
  const { link } = sessions[a.id];
  if (enabled(a.id) && link?.request && link.question && a.placed)
    a.startLive(link.question, true);
}
export async function runLive(a: Agent, question: string, resume: boolean) {
  const id = a.id,
    live = sessions[id],
    link = live.link;
  if (!link) throw Error();
  live.running = true;
  live.stopping = false;
  live.events = [];
  live.detail = resume ? "작업 다시 연결 중" : "Codex 연결 중";
  if (!resume) {
    link.development = live.develop;
    live.develop = false;
    link.request = crypto.randomUUID();
    link.question = question;
  }
  persist(id);
  let action = resume ? "status" : "start",
    fails = 0;
  let content = "",
    error = "";
  let code: RecordItem["code"], body: string | undefined;
  for (;;) {
    try {
      const s = await post(id, live.stopping ? "stop" : action, question);
      action = "status";
      fails = 0;
      if (
        s.events &&
        (s.events.length !== live.events.length || s.model !== live.model)
      ) {
        for (const e of s.events.slice(live.events.length)) {
          log(a.name, e.detail, e.at);
          live.detail = e.detail;
        }
        live.events = s.events;
        live.model = s.model;
        a.progress = live.detail;
        window.dispatchEvent(new Event("live-update"));
      }
      if (!s.busy) {
        error = s.error;
        content = s.answer;
        code = s.code;
        body = s.body;
        break;
      }
    } catch {
      action = "status";
      if (++fails >= 4) {
        error = "서버 연결 끊김 · 실행 상태를 확인할 수 없습니다.";
        break;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  live.running = false;
  live.stopping = false;
  live.detail =
    error || (code ? "대표실에서 변경 검토 및 테스트 가능" : "답변 완료");
  delete link.request;
  delete link.question;
  persist(id);
  const source =
    (link.development ? "Codex 워크트리" : "Codex 실시간") +
    (live.model ? " · " + live.model : "");
  return error
    ? { error: true, content: error, source, tokens: null }
    : { content, source, tokens: null, code, body };
}
