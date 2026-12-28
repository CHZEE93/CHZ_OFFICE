import { type C } from "./pixels";
import { free, type Point } from "./map";
import { staff, type Member } from "../staff";
export class Actor {
  get placed() {
    return this.id < 0 || staff[this.id].dept >= 0;
  }
  reading = false;
  pose: "meeting" | "rest" | "work" | "stand" = "stand";
  direction = "down";
  step = 0;
  path: Point[] = [];
  constructor(
    public x: number,
    public y: number,
    public id: number,
  ) {}
  move(dx: number, dy: number, dt: number) {
    const before = [this.x, this.y];
    if (free(this.x + dx, this.y)) this.x += dx;
    if (free(this.x, this.y + dy)) this.y += dy;
    if (this.x === before[0] && this.y === before[1]) {
      this.step = 0;
      return;
    }
    this.direction =
      Math.abs(dx) > Math.abs(dy)
        ? dx > 0
          ? "right"
          : "left"
        : dy > 0
          ? "down"
          : "up";
    this.step += dt * 12;
  }
  // Breadth-first routing on a four-pixel grid.
  go(x: number, y: number) {
    const start = {
      x: Math.round(this.x / 4) * 4,
      y: Math.round(this.y / 4) * 4,
    };
    const queue = [start],
      parent = new Map<Point, Point>(),
      seen = new Set<number>();
    let best = start,
      dist = Infinity;
    for (const p of queue) {
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < dist) {
        best = p;
        dist = d;
      }
      if (d < 3) break;
      for (const [i, j] of [
        [4, 0],
        [-4, 0],
        [0, 4],
        [0, -4],
      ]) {
        const q = { x: p.x + i, y: p.y + j },
          key = q.x + q.y * 1008;
        if (!seen.has(key) && free(q.x, q.y)) {
          seen.add(key);
          parent.set(q, p);
          queue.push(q);
        }
      }
    }
    this.path = [];
    while (best !== start) {
      this.path.push(best);
      best = parent.get(best)!;
    }
  }
  follow(speed: number, dt: number) {
    const p = this.path.at(-1);
    if (!p) {
      this.step = 0;
      return;
    }
    const dx = p.x - this.x,
      dy = p.y - this.y,
      d = Math.hypot(dx, dy),
      k = Math.min(1, (speed * dt) / (d || 1));
    const { x, y } = this;
    this.move(dx * k, dy * k, dt);
    if (k === 1) this.path.pop();
    else if (this.x === x && this.y === y) this.path = [];
  }
}
import { animal, ink, cream, blush, citrus } from "./animals";
export function sprite(
  c: C,
  a: Actor,
  t: number,
  avatar?: number,
  profile?: Member,
) {
  const { kind, fur, accent, shirt, glasses, tie, lead } = animal(
    avatar === undefined ? a.id : -1,
    avatar,
    profile,
  );
  const oval = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    tilt = 0,
  ) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, tilt, 0, Math.PI * 2);
    c.fill();
  };
  c.save();
  c.translate(Math.round(a.x), Math.round(a.y));
  oval(0, -1, 11, 3, "#39254844");
  const step = Math.sin(a.step),
    bird = kind === "chick" || kind === "penguin";
  const side = a.direction === "right" || a.direction === "left";
  if (a.direction === "left") c.scale(-1, 1);
  function rect(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  for (const i of [-1, 1]) {
    const lift = a.pose === "stand" ? Math.max(0, i * step * 3) : 3;
    rect(i * 3 - 2.5, -12 - lift, 5, 10, "#343746");
    oval(i * 3, -2 - lift, 3, 2, "#362b30");
  }
  if (a.pose === "work" && !a.reading) {
    rect(-14, -58, 28, 2, "#6dffe9");
    rect(-13, -54, 6 + (Math.floor(t * 9) % 16), 2, "#ffcd62");
  }
  c.translate(0, a.step ? -Math.abs(step) : Math.sin(t * 1.85 + a.id) * 0.25);
  rect(-6, -23, 12, 13, shirt);
  for (const i of [-1, 1]) {
    rect(i * 8 - 1.8, -22 + i * step, 3.6, 10, shirt);
    oval(
      i * (a.pose === "work" ? 11 : 8),
      a.pose === "work" ? -21 + i * Math.sin(t * 14) * 2 : -11 + i * step,
      2,
      2,
      fur,
    );
  }
  if (a.pose === "meeting" || a.reading) {
    const lift = Math.sin(t * 4 + a.id) * 2;
    rect(8, -29 + lift, 10, 13, cream);
    for (let i = 0; i < 3; i++) rect(10, -26 + i * 3 + lift, 6, 1, "#6584a4");
    oval(9, -17 + lift, 3, 3, fur);
  }
  if (a.direction === "up") {
    oval(0, -11, 2.5, 2.5, fur);
    if (a.pose === "work") {
      rect(-11, -16, 22, 13, "#353952");
      rect(-9, -14, 18, 8, "#6e83a8");
    }
  } else {
    c.fillStyle = "#fff7ed";
    c.beginPath();
    c.moveTo(-4, -22);
    c.lineTo(0, -13);
    c.lineTo(4, -22);
    c.fill();
    if (tie) rect(-1, -21, 2, 7, kind === "dog" ? "#ba4739" : "#254459");
    else rect(3, -17, 2.5, 3.5, cream);
  }
  if (lead && a.direction !== "up") rect(-5, -20, 2.5, 3, "#ffcb5e");
  if (a.pose === "rest") {
    rect(3, -16, 7, 7, cream);
    rect(4, -16, 5, 2, "#734631");
  }
  c.translate(0, -28);
  c.scale(0.76, 0.8);
  for (const i of [-1, 1]) {
    if (kind === "fox") {
      oval(i * 8, -9, 4, 7, accent, i * 0.38);
      oval(i * 8, -8, 2, 5, cream, i * 0.38);
    }
    if (kind === "koala") {
      oval(i * 11, -6, 6, 6, fur);
      oval(i * 11, -6, 4, 4, cream);
    }
    if (kind === "rabbit") {
      oval(i * 5, -10, 3.6, 7, fur, i * 0.18);
      oval(i * 5, -10, 1.7, 5, accent, i * 0.18);
    }
    if (kind === "cow") {
      oval(i * 7, -8, 2, 4, citrus, i * 0.35);
      oval(i * 11, -5, 4, 2.6, accent);
    }
    if (kind === "bear" || kind === "panda") {
      oval(i * 8, -7, 4.6, 4.6, kind === "panda" ? accent : fur);
      oval(i * 8, -7, 2.5, 2.5, accent);
    }
    if (kind === "cat" || kind === "pig")
      oval(i * 7, -7, 3.5, 5, kind === "pig" ? accent : fur, i * 0.45);
  }
  if (kind === "chick")
    for (const i of [-1, 0, 1]) oval(i * 3, -9, 2.4, i ? 3 : 4.4, accent);
  oval(0, 0, 12, 10, fur);
  if (kind === "dog")
    for (const i of [-1, 1]) oval(i * 11, 0, 4, 8, accent, -i * 0.26);
  if (a.direction !== "up") {
    if (side) c.translate(4, 0);
    if (kind === "fox")
      for (const i of [-1, 1]) oval(i * 6, 4, 5, 3, cream, -i * 0.4);
    if (kind === "penguin") oval(0, 1, 9, 8, cream);
    if (kind === "cow") oval(-5, -3, 5, 5, accent);
    if (kind === "cat")
      for (const i of [-1, 0, 1]) oval(i * 3, -7, 1, 2, accent);
    for (const i of side ? [1] : [-1, 1]) {
      if (kind === "panda") oval(i * 4, 0, 3.5, 4, accent);
      oval(i * 4.6, 0, 1.15, (t + a.id * 0.71) % 4.4 < 0.12 ? 0.45 : 1.3, ink);
      oval(i * 4.6, -2.7, 2.1, 0.5, ink);
      if (glasses) {
        c.strokeStyle = ink;
        c.lineWidth = 1;
        c.strokeRect(i * 4.6 - 3.3, -2.4, 6.6, 4.8);
        rect(-1.5, -1, 3, 1, ink);
      }
    }
    if (bird) oval(0, 2, 3.4, 2, citrus);
    else if (kind === "cow" || kind === "pig") {
      oval(0, 4, 5, 3, blush);
      for (const i of [-1, 1]) oval(i * 2, 4, 0.8, 1, ink);
    } else {
      oval(0, 3, 4, 3, cream);
      oval(
        0,
        2,
        kind === "koala" ? 2.6 : 1.7,
        kind === "koala" ? 3 : 1.2,
        kind === "rabbit" ? blush : ink,
      );
      oval(0, 5, 1.6, 0.45, ink);
    }
  }
  c.restore();
}
