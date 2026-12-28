import { scoped } from "./project";
// Load before constructing agents. Synchronous mutations in one turn share a transaction.
const cache = new Map<string, string>();
let db: IDBDatabase | undefined;
const changes = new Set<string>();
function warn() {
  if (document.getElementById("storageWarning")) return;
  const banner = document.createElement("div");
  banner.id = "storageWarning";
  banner.setAttribute("role", "alert");
  banner.style.cssText =
    "position:fixed;bottom:8px;left:8px;background:#fff1d7;color:#842d16;z-index:9999;padding:12px;border-radius:10px";
  banner.textContent =
    "로컬 DB 저장 실패 · 브라우저 저장 공간을 확인하세요. 최근 기록이 사라질 수 있습니다.";
  document.body.append(banner);
}
export async function loadStorage() {
  try {
    const data = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(scoped("chz-office"), 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("office");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = data.transaction("office");
      const cursor = tx.objectStore("office").openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (row) {
          cache.set(String(row.key), row.value);
          row.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db = data;
  } catch {
    warn();
  }
}
function flush() {
  if (!db) return;
  try {
    const tx = db.transaction("office", "readwrite", { durability: "strict" });
    const store = tx.objectStore("office");
    for (const k of changes) {
      const value = cache.get(k);
      if (value === undefined) store.delete(k);
      else store.put(value, k);
    }
    changes.clear();
    tx.onabort = warn;
  } catch {
    warn();
  }
}
function update(k: string, value: string | null) {
  if (value === null) cache.delete(k);
  else cache.set(k, value);
  if (!changes.size) queueMicrotask(flush);
  changes.add(k);
  try {
    if (value === null) sessionStorage.removeItem(scoped(k));
    else if (!db || k === "office-results-v1")
      sessionStorage.setItem(scoped(k), value);
    else sessionStorage.removeItem(scoped(k));
  } catch {
    if (!db) warn();
  }
}
export const storage = {
  getItem(k: string) {
    if (cache.has(k)) return cache.get(k)!;
    const old = sessionStorage.getItem(scoped(k));
    if (old !== null) update(k, old);
    return old;
  },
  setItem(k: string, value: string) {
    update(k, value);
  },
  removeItem(k: string) {
    update(k, null);
  },
};
export function readSaved<T>(key: string, fallback: T): T {
  try {
    const value = storage.getItem(key);
    if (value !== null) return JSON.parse(value);
  } catch {}
  return fallback;
}
export function writeSaved(key: string, value: unknown) {
  storage.setItem(key, JSON.stringify(value));
}
