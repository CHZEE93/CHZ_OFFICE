import { storage, readSaved, writeSaved } from "../storage";
import type { Usage, Measurement } from "./usage";
import { defaults, staff } from "../staff";
export type RecordItem = {
  room?: string;
  contributions?: {
    id: number;
    task: string;
    author: string;
    manager?: string;
  }[];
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
  usage?: Usage;
  status: "대화" | "승인 대기" | "승인 완료" | "반려" | "수정 요청";
  feedback?: string;
};
const key = "office-results-v1";
function restore(): RecordItem[] {
  try {
    return JSON.parse(storage.getItem(key) || "[]");
  } catch {
    return [];
  }
}
export const records = restore();
export const measurements = readSaved<Measurement[]>("ai-usage", []);
export function measure(row: Measurement) {
  if (!Number.isSafeInteger(row.usage.total) || row.usage.total < 0) return;
  const index = measurements.findIndex((entry) => entry.key === row.key);
  if (index < 0) measurements.push(row);
  else if (
    JSON.stringify(measurements[index].usage) === JSON.stringify(row.usage)
  )
    return;
  else measurements[index] = { ...row, at: measurements[index].at };
  writeSaved("ai-usage", measurements);
  window.dispatchEvent(new Event("office-update"));
}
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
    storage.setItem(key, JSON.stringify(records));
  } catch {
    log(
      "오피스",
      "저장 공간이 부족해 새로고침하면 최근 결과가 사라질 수 있어요.",
    );
  }
  window.dispatchEvent(new Event("office-update"));
}
