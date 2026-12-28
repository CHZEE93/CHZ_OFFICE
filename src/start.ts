import {scoped} from "./project";
import { loadStorage } from "./storage";
async function start() {
  await loadStorage();
  await import("./main");
  document.body.style.visibility = "visible";
}
// One office owns the local queue so opening another tab cannot replay scheduled work.
if (navigator.locks) {
  const notice = document.createElement("div");
  notice.style.cssText =
    "visibility:visible;position:fixed;inset:0;display:grid;place-items:center;background:#f6f8ff;color:#435273;z-index:10000;font:16px system-ui";
  notice.textContent =
    "다른 탭에서 오피스가 열려 있습니다. 기존 탭을 닫으면 여기에서 이어집니다.";
  const timer = setTimeout(() => document.body.append(notice), 800);
  void navigator.locks.request(scoped("chz-office"), async () => {
    clearTimeout(timer);
    notice.remove();
    await start();
    await new Promise<void>((resolve) =>
      window.addEventListener("pagehide", () => resolve(), { once: true }),
    );
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) location.reload();
  });
} else void start();
