import {api} from "../project";
import { storage, readSaved, writeSaved } from "../storage";
import { engines, liveEngine, liveModel } from "./providers";
import { staff } from "../staff";
import { log, measure } from "./records";
import type { RecordItem } from "./records";
import type { Agent } from "./team";

export const liveName = (id: number) => engines[liveEngine(staff[id])];
const key = (id: number) => (id === 2 ? "chz-live-v1" : "chz-live-v1-" + id);
const signature = (id: number) => JSON.stringify(staff[id]);
type Link = {
  token: string;
  profile: string;
  request?: string;
  question?: string;
  development?: boolean;
  interrupted?: string;
};
type Snapshot = {
  usage?: import("./usage").Usage;
  code?: RecordItem["code"];
  body?: string;
  pending?: { id: string; path: string; from: string; to: string };
  busy: boolean;
  connected: boolean;
  answer: string;
  error: string;
  model: string;
  events: { detail: string; at: number }[];
};
function load(id: number): Link | undefined {
  try {
    const link = JSON.parse(storage.getItem(key(id)) || "null");
    if (link?.profile) {
      const old = JSON.parse(link.profile);
      const current = staff[id];
      if (old.rank === undefined) old.rank = current.rank;
      if (
        Object.keys({ ...old, ...current }).every(
          (k) => old[k] === current[k as keyof typeof current],
        )
      ) {
        link.profile = signature(id);
        return link;
      }
    }
  } catch {}
}
export const sessions = staff.map((_, id) => ({
  link: load(id),
  develop: false,
  confirm: false,
  pending: undefined as Snapshot["pending"],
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
    if (link) storage.setItem(key(id), JSON.stringify(link));
    else storage.removeItem(key(id));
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
  live.confirm = false;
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
  const res = await api("/api/live", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(6000),
    body: JSON.stringify({
      id,
      action,
      confirm: sessions[id].confirm,
      approval: sessions[id].pending?.id,
      development: link?.development,
      token: link?.token,
      request: link?.request,
      text: action === "start" ? text : undefined,
      member:
        action === "start"
          ? {
              ...staff[id],
              engine: liveEngine(staff[id]),
              model: liveModel(staff[id]),
            }
          : undefined,
    }),
  });
  return res.json();
}
export async function decide(id: number, allowed: boolean) {
  if (!sessions[id].pending) return;
  try {
    await post(id, allowed ? "approve" : "deny");
  } catch {
    log(staff[id].name, "승인 전달 실패 · 다시 시도하세요.");
  }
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
  live.detail = resume ? "작업 다시 연결 중" : liveName(id) + " 연결 중";
  if (!resume) {
    delete link.interrupted;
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
      if (s.usage && link.request)
        measure({
          key: link.request,
          agent: id,
          source: liveName(id),
          usage: s.usage,
          at: Date.now(),
        });
      live.pending = s.pending;
      if (
        s.events &&
        (s.events.length !== live.events.length || s.model !== live.model)
      ) {
        for (const e of s.events.slice(live.events.length)) {
          log(a.name, e.detail, e.at);
          track(id, e.detail, e.at, link.development ? "워크트리" : "개인");
          live.detail = e.detail.split("\n")[0];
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
  live.pending = undefined;
  live.confirm = false;
  live.running = false;
  live.stopping = false;
  live.detail =
    error || (code ? "대표실에서 변경 검토 및 테스트 가능" : "답변 완료");
  if (error) {
    track(id, error, Date.now(), link.development ? "워크트리" : "개인");
    if (!live.stopping) link.interrupted = question;
  }
  delete link.request;
  delete link.question;
  persist(id);
  const source =
    liveName(id) +
    (link.development ? " 워크트리" : " 실시간") +
    (live.model ? " · " + live.model : "");
  return error
    ? { error: true, content: error, source, tokens: null }
    : { content, source, tokens: null, code, body };
}
export const traces: {
  id: number;
  at: number;
  detail: string;
  name: string;
  engine: string;
  scope: string;
}[] = readSaved("trace-history", []);
export function track(id: number, detail: string, at: number, scope: string) {
  if (traces.some((t) => t.id === id && t.detail === detail && t.at === at))
    return;
  traces.push({
    id,
    detail,
    at,
    name: staff[id].name,
    engine: liveName(id),
    scope,
  });
  if (traces.length > 600) traces.shift();
  writeSaved("trace-history", traces);
}
