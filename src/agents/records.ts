import { defaults, staff } from "../staff";
export type RecordItem = {
  code?: {
    live?: boolean;
    file: string;
    revision: string;
    typed: boolean;
    test?: { ok: boolean; output: string };
  };
  agent: number;
  author?: string;
  title: string;
  body: string;
  source: string;
  at: number;
  tokens: number | null;
  status: "대화" | "승인 대기" | "승인 완료" | "반려" | "수정 요청";
  feedback?: string;
};
const key = "office-results-v1";
function restore(): RecordItem[] {
  try {
    return JSON.parse(sessionStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
}
export const records = restore();
for (const item of records) item.author ??= defaults[item.agent]?.name;
export const resources = records.map(
  ({ title, body, agent, source, author }) => ({
    title,
    body,
    origin: (author ?? staff[agent]?.name ?? "이전 팀원") + " · " + source,
  }),
);
export const activity: { time: string; name: string; detail: string }[] = [];
export function log(name: string, detail: string, at = Date.now()) {
  activity.unshift({
    time: new Date(at).toTimeString().slice(0, 8),
    name,
    detail,
  });
  activity.splice(100);
}
export function save() {
  try {
    sessionStorage.setItem(key, JSON.stringify(records));
  } catch {
    log(
      "오피스",
      "저장 공간이 부족해 새로고침하면 최근 결과가 사라질 수 있어요.",
    );
  }
  window.dispatchEvent(new Event("office-update"));
}
