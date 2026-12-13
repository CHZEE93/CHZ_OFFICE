import "./ui/desk.css";

import { paintOffice } from "./world/map";
import { Actor, sprite } from "./world/actors";
import { logo } from "./world/sky";
import { team, states } from "./agents/team";
import * as panel from "./ui/panel";
import { initDesk, inOffice } from "./ui/desk";
const world = document.querySelector<HTMLElement>("#world")!,
  canvas = document.querySelector<HTMLCanvasElement>("#map")!,
  ctx = canvas.getContext("2d")!;
const bg = canvas.cloneNode() as HTMLCanvasElement;
paintOffice(bg.getContext("2d")!);
const me = new Actor(480, 456, -1),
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
const keys = new Set<string>(),
  dialog = document.querySelector("dialog")!;
initDesk(() => keys.clear());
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
function near() {
  return team.find((a) => Math.hypot(a.x - me.x, a.y - me.y) < 34);
}
window.onkeydown = (e) => {
  if (document.querySelector("dialog[open]") || !inOffice()) return;
  if (e.key === "Escape") panel.close();
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === "KeyE" && near()) panel.open(near()!);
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
    (a) => Math.abs(x - a.x) < 16 && y > a.y - 35 && y < a.y + 3,
  );
  if (a) panel.open(a);
  else me.go(x, y);
};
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
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bg, 0, 0);
  for (const a of team) {
    a.tick(dt);
    const tag = tags[a.id];
    if (tag.dataset.state !== String(a.state)) {
      tag.dataset.state = String(a.state);
      if (a.state === 3) beep(960);
      tag.innerHTML =
        "<i></i>" +
        a.name +
        (a.state ? " " + ["", "이동 중", "작업 중", "응답 완료"][a.state] : "");
      tag.title = a.role + " · " + states[a.state];
    }
  }
  for (const a of [...actors].sort((a, b) => a.y - b.y)) {
    sprite(ctx, a, now / 1000);
    const tag = tags[a === me ? team.length : a.id];
    tag.style.left = (a.x / canvas.width) * 100 + "%";
    tag.style.top = ((a.y - 37) / canvas.height) * 100 + "%";
  }
  panel.refresh();
  if (innerWidth < 900 && world.offsetWidth > innerWidth)
    world.style.translate =
      Math.max(
        innerWidth - world.offsetWidth,
        Math.min(0, innerWidth / 2 - (me.x * world.offsetWidth) / canvas.width),
      ) + "px";
  else world.style.translate = "";
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
