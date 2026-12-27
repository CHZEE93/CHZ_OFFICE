import { storage } from "../storage";
import type { Message } from "./client";
import { records, log } from "./records";
import { staff } from "../staff";

export type Entry = Message & {
  live?: boolean;
  at?: number;
  author?: string;
  source?: string;
  kind?: string;
  room?: string;
  audience?: string;
  mirror?: boolean;
};
const key = (id: number) => "office-thread-v1-" + id;

export function restoreThread(id: number) {
  try {
    const stored = JSON.parse(storage.getItem(key(id)) || "null");
    if (
      Array.isArray(stored?.items) &&
      stored.items.every(
        (m: Entry) =>
          typeof m.content === "string" &&
          ["user", "assistant"].includes(m.role),
      )
    ) {
      const items: Entry[] = stored.items;
      return {
        items,
        start:
          stored.engine === staff[id].engine ? stored.start : items.length + 1,
      };
    }
  } catch {}
  // Older tabs only saved completed pairs. Never send migrated records as context.
  const items: Entry[] = [];
  for (const r of records.filter((r) => r.agent === id).reverse()) {
    const kind = r.status === "대화" ? undefined : r.code ? "코드" : "업무";
    items.push(
      { role: "user", content: r.title, at: r.at, kind },
      {
        role: "assistant",
        content: r.code ? "코드 변경을 대표실에 제출했습니다." : r.body,
        author: r.author,
        at: r.at,
        kind,
        source: r.source,
      },
    );
  }
  return { items, start: items.length + 1 };
}
export function storeThread(id: number, messages: Entry[], start: number) {
  try {
    storage.setItem(
      key(id),
      JSON.stringify({
        items: messages.slice(1),
        start,
        engine: staff[id].engine,
      }),
    );
  } catch {
    log(
      "오피스",
      "저장 공간이 부족해 새로고침하면 최근 대화가 사라질 수 있습니다.",
    );
  }
}
