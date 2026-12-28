import { layout } from "./world/layout";
import { records } from "./agents/records";
import { studio } from "./ui/studio";
import { free } from "./world/map";
import { staff, seats, centers } from "./staff";
import "./ui/desk.css";
import "./ui/camera.css";

import { paintOffice } from "./world/map";
import { Actor, sprite } from "./world/actors";
import { logo } from "./world/sky";
import { team, states } from "./agents/team";
import { sessions } from "./agents/live";
import * as panel from "./ui/panel";
import { initDesk, inOffice } from "./ui/desk";
import "./ui/officeLight.css";
const world = document.querySelector<HTMLElement>("#world")!,
  canvas = document.querySelector<HTMLCanvasElement>("#map")!,
  ctx = canvas.getContext("2d")!;
const bg = canvas.cloneNode() as HTMLCanvasElement;
paintOffice(bg.getContext("2d")!);
const me = new Actor(480, 411, -1),
  actors = [...team, me];
const tags = actors.map((a, i) => {
  const tag = document.createElement("button");
  tag.className = a === me ? "tag t3" : "tag member";
  if (a !== me) {
    tag.onclick = () => {
      panel.open(team[i]);
      beep(650);
    };
  } else {
    tag.textContent = "나";
    tag.tabIndex = -1;
  }
  world.append(tag);
  return tag;
});
const voxel = document.createElement("canvas");
voxel.id = "voxel";
voxel.hidden = true;
world.append(voxel);
const controls = document.querySelector<HTMLElement>("#camera")!;
const toggle = document.querySelector<HTMLButtonElement>("#dimension")!;
const labels = Array.from(
  world.querySelectorAll<HTMLElement>(".dept,.meeting,.lounge"),
);
let view: ReturnType<typeof import("./world/voxel").createView> | undefined;
let three = false;
function mode(enabled: boolean) {
  three = enabled;
  canvas.hidden = three;
  voxel.hidden = !three;
  controls.hidden = !three;
  toggle.textContent = three ? "2D 보기" : "3D 보기";
  world.classList.toggle("three", three);
  if (!three)
    for (const el of labels) {
      el.style.left = "";
      el.style.top = "";
    }
  if (!three) positionLabels();
  try {
    localStorage.setItem("office-view", three ? "3d" : "2d");
  } catch {}
}
function fallback() {
  mode(false);
  toggle.textContent = "3D 사용 불가";
  toggle.disabled = true;
  toggle.title = "WebGL 2 지원 및 브라우저 하드웨어 가속을 확인하세요.";
}
async function switchView() {
  toggle.disabled = true;
  try {
    if (!view) {
      const { createView } = await import("./world/voxel");
      view = createView(voxel, actors, tags, labels);
      view.draw(performance.now() / 1000);
    }
    mode(!three);
    toggle.disabled = false;
  } catch (error) {
    console.warn(error);
    fallback();
  }
}
voxel.addEventListener("webglcontextlost", fallback);
toggle.onclick = switchView;
controls.onclick = (e) => {
  const cmd = (e.target as HTMLElement).closest("button")?.dataset.action;
  if (cmd === "reset") view?.reset();
  if (cmd === "in" || cmd === "out") view?.magnify(cmd === "in" ? 1.25 : 0.8);
  if (cmd === "left" || cmd === "right")
    view?.rotate(cmd === "left" ? -12 : 12);
};
voxel.onclick = (e) => {
  const r = voxel.getBoundingClientRect();
  const picked = view!.pick(
    (e.clientX - r.left) / r.width,
    (e.clientY - r.top) / r.height,
  );
  if (picked.actor) panel.open(team[picked.actor.id]);
  else me.go(picked.x!, picked.y!);
};
let initial3D = true;
try {
  initial3D = localStorage.getItem("office-view") !== "2d";
} catch {}
if (initial3D) void switchView();
const keys = new Set<string>(),
  dialog = document.querySelector("dialog")!;
initDesk(() => keys.clear());
function positionLabels() {
  labels[3].style.top = 71.6 - (layout.depth / 640) * 100 + "%";
  centers.forEach((x, d) => (labels[d].style.left = (x / 1008) * 100 + "%"));
}
positionLabels();
studio(
  () => keys.clear(),
  () => {
    paintOffice(bg.getContext("2d")!);
    view?.rebuild();
    if (!three) positionLabels();
    me.path = [];
    if (!free(me.x, me.y)) {
      me.x = 480;
      me.y = 411;
    }
    for (const a of team) {
      if (!a.placed) continue;
      const m = staff[a.id],
        p = seats[m.dept][m.seat];
      a.goal = [p.x, p.y + 20];
      clearTimeout(a.resetTimer);
      a.rest();
    }
  },
);
const help = document.querySelector<HTMLButtonElement>("#help")!,
  sound = document.querySelector<HTMLButtonElement>("#sound")!;
help.onclick = () => {
  keys.clear();
  dialog.showModal();
};
dialog.querySelector("button")!.onclick = () => dialog.close();
let audio: AudioContext | undefined,
  on = false;
function beep(hz: number) {
  if (!audio || !on) return;
  const o = audio.createOscillator(),
    g = audio.createGain();
  o.type = "square";
  o.frequency.value = hz;
  g.gain.value = 0.035;
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.13);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.14);
}
function volume() {
  sound.innerHTML =
    '<svg width="22" height="22" viewBox="0 0 22 22" stroke="currentColor" fill="none" stroke-width="2"><path d="M2 8h4l5-4v14l-5-4H2z" fill="currentColor"/><path d="' +
    (on ? "M14 7q4 4 0 8M17 4q7 7 0 14" : "M15 8l6 6m0-6-6 6") +
    '"/></svg>';
  sound.ariaLabel = on ? "효과음 끄기" : "효과음 켜기";
}
sound.onclick = () => {
  audio ??= new AudioContext();
  on = !on;
  volume();
  beep(800);
};
volume();

logo();

const clock = () =>
  (document.querySelector("time")!.textContent = new Date()
    .toTimeString()
    .slice(0, 5));
clock();
setInterval(clock, 10000);
function near(range = 34) {
  return team.find(
    (a) =>
      a.placed &&
      (Math.hypot(a.x - me.x, a.y - me.y) < range ||
        Math.hypot(a.goal[0] - me.x, a.goal[1] - me.y) < 38),
  );
}
window.onkeydown = (e) => {
  if (document.querySelector("dialog[open]") || !inOffice()) return;
  if (e.key === "Escape") panel.close();
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === "KeyE") {
    const a = near(84);
    if (a) panel.open(a);
  }
  if (
    [
      "ArrowUp",
      "ArrowDown",
      "ArrowRight",
      "ArrowLeft",
      "KeyW",
      "KeyS",
      "KeyA",
      "KeyD",
    ].includes(e.code)
  ) {
    e.preventDefault();
    keys.add(e.code);
    me.path = [];
  }
};
window.onkeyup = (e) => keys.delete(e.code);
window.onblur = () => keys.clear();
document.addEventListener("focusin", (e) => {
  if (e.target instanceof HTMLInputElement) keys.clear();
});
canvas.onclick = (e) => {
  const rect = canvas.getBoundingClientRect(),
    x = ((e.clientX - rect.left) * canvas.width) / rect.width,
    y = ((e.clientY - rect.top) * canvas.height) / rect.height;
  const a = team.find(
    (a) => a.placed && Math.abs(x - a.x) < 16 && y > a.y - 41 && y < a.y + 3,
  );
  if (a) panel.open(a);
  else me.go(x, y);
};
const pending = new Set<number>();
function updatePending() {
  pending.clear();
  for (const r of records) if (r.status === "승인 대기") pending.add(r.agent);
}
updatePending();
window.addEventListener("office-update", updatePending);
let prev = performance.now(),
  nearby = near();
function frame(now: number) {
  const dt = Math.min((now - prev) / 1000, 0.04);
  prev = now;
  const held = (key: string, arrow: string) =>
    Number(keys.has("Key" + key) || keys.has("Arrow" + arrow));
  const dx = held("D", "Right") - held("A", "Left"),
    dy = held("S", "Down") - held("W", "Up"),
    v = (96 * dt) / (Math.hypot(dx, dy) || 1);
  if (dx || dy) me.move(dx * v, dy * v, dt);
  else me.follow(96, dt);
  const next = near();
  if (inOffice() && next && next !== nearby && !panel.active) panel.open(next);
  nearby = next;

  for (const a of team) {
    a.tick(dt);
    const tag = tags[a.id];
    tag.hidden = !a.placed;
    if (tag.dataset.pose !== a.pose) tag.dataset.pose = a.pose;
    if (!a.placed) continue;
    const live = sessions[a.id];
    a.reading =
      a.pose === "work" &&
      !a.assignment?.file &&
      !a.assignment?.verify &&
      (/검수|검토|읽기|조회/.test(
        a.delegation || (live.running ? live.detail : ""),
      ) ||
        (staff[a.id].dept === 0 && !live.running));
    const activity = a.visit
      ? "전달 중"
      : a.meeting
        ? "팀장 회의"
        : live.pending
          ? "수정 승인"
          : a.state === 3 && a.progress.includes("실패")
            ? "검사 실패"
            : a.state === 3
              ? "제출 완료"
              : a.state === 2
                ? a.assignment?.verify
                  ? "테스트"
                  : a.delegation ||
                    (a.reading
                      ? "자료 검토"
                      : a.assignment?.file
                        ? "코드 수정"
                        : "작업 중")
                : a.state === 1
                  ? "이동 중"
                  : a.failure
                    ? "실행 실패"
                    : pending.has(a.id)
                      ? "승인 대기"
                      : "";
    const changed = tag.dataset.activity !== activity;
    if (changed) tag.dataset.activity = activity;
    const detail = a.visit
      ? a.visit + "에게 전달"
      : a.meeting
        ? a.pose === "meeting"
          ? "협의 중"
          : "회의실 이동"
        : live.running
          ? live.detail.split("/").at(-1)!.slice(0, 24)
          : a.state === 2
            ? activity
            : "";
    if (
      changed ||
      tag.dataset.state !== String(a.state) ||
      tag.dataset.name !== a.name ||
      tag.dataset.detail !== detail
    ) {
      tag.dataset.detail = detail;
      tag.dataset.name = a.name;
      tag.dataset.state = String(a.state);
      if (a.state === 3) beep(960);
      tag.replaceChildren(
        document.createElement("i"),
        a.name +
          (detail ? " · " + detail : a.state ? " " + states[a.state] : ""),
      );
      tag.title = a.role + " · " + (activity || states[a.state]);
    }
  }
  if (three) {
    if (inOffice() && !document.querySelector("#manager[open],#studio[open]"))
      view!.draw(now / 1000);
  } else {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bg, 0, 0);
    for (const a of [...actors].sort((a, b) => a.y - b.y)) {
      if (!a.placed) continue;
      sprite(ctx, a, now / 1000);
      const tag = tags[a === me ? team.length : a.id];
      tag.style.left = (a.x / canvas.width) * 100 + "%";
      tag.style.top = ((a.y - 45) / canvas.height) * 100 + "%";
    }
  }
  panel.refresh();
  if (innerWidth < 900 && world.offsetWidth > innerWidth)
    world.style.translate =
      Math.max(
        innerWidth - world.offsetWidth,
        Math.min(
          0,
          innerWidth / 2 -
            (three
              ? parseFloat(tags[team.length].style.left) / 100
              : me.x / canvas.width) *
              world.offsetWidth,
        ),
      ) + "px";
  else world.style.translate = "";
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
