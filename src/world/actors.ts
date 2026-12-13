import { brush, type C } from "./pixels";
import { free, type Point } from "./map";
export class Actor {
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
export function sprite(c: C, a: Actor, t: number) {
  const { r } = brush(c),
    id = a.id === -1 ? 3 : a.id >= 3 ? a.id + 1 : a.id;
  const [hair, shine, coat, shade] = [
    ["#914433", "#e87c43", "#40bd92", "#20736b"],
    ["#b84160", "#ff8197", "#ffaf37", "#c26331"],
    ["#483779", "#9372ed", "#9673eb", "#604294"],
    ["#292544", "#514565", "#468eff", "#214fc0"],
    ["#29374b", "#547487", "#49c8b2", "#317675"],
    ["#73384e", "#bc547a", "#2caa88", "#2b655a"],
    ["#8c452a", "#f2ab55", "#fe855a", "#af4950"],
    ["#343954", "#6c779f", "#f4b348", "#b25e3d"],
    ["#295477", "#58a4cc", "#7366cf", "#4d419c"],
    ["#603d75", "#c480be", "#ac85f2", "#62488c"],
  ][id];
  const ink = "#302439",
    skin = "#ffdaac";
  c.save();
  c.translate(Math.round(a.x), Math.round(a.y));
  r(-10, -3, 20, 4, "#4c30344d");
  r(-7, -4, 14, 6, "#4c303433");
  const walk = Math.sin(a.step),
    blink = (t + id * 0.73) % 4 < 0.13;
  if (a.direction === "left") c.scale(-1, 1);
  for (const i of [-1, 1]) {
    const x = i * 4 - 3,
      y = -6 + (walk * i > 0.2 ? -2 : 0);
    r(x, y, 6, 6, ink);
    r(x + 1, y + 3, 4, 2, "#fef9ed");
  }
  c.translate(
    0,
    a.step
      ? -Math.round(Math.abs(walk) * 2)
      : Math.round(Math.sin(t * 3 + id) * 0.6),
  );
  r(-7, -14, 14, 10, ink);
  r(-6, -13, 12, 7, shade);
  r(-5, -12, 10, 5, coat);
  r(-1, -12, 2, 5, "#fff6ce");
  for (const x of [-9, 5]) {
    r(x, -12, 4, 7, ink);
    r(x + 1, -11, 2, 3, coat);
    r(x + 1, -8, 2, 2, skin);
  }
  // Stepped hair silhouette
  for (const [x, y, w, h] of [
    [-11, -26, 22, 12],
    [-9, -29, 18, 17],
    [-6, -31, 12, 20],
  ])
    r(x, y, w, h, ink);
  r(-9, -26, 18, 12, hair);
  r(-7, -28, 14, 11, hair);
  r(-5, -30, 10, 10, hair);
  r(-7, -27, 13, 3, shine);
  r(-4, -29, 8, 2, shine);
  r(-9, -24, 4, 4, shine);
  if (id === 1 || id === 5) {
    for (const x of [-12, 6]) {
      r(x, -31, 7, 7, ink);
      r(x + 1, -30, 5, 5, shine);
    }
  }
  if (id === 3) {
    r(-3, -33, 3, 4, ink);
    r(1, -32, 3, 4, ink);
  }
  if (a.direction !== "up") {
    const side = a.direction === "right",
      x = side ? 0 : -7;
    r(x, -21, side ? 10 : 14, 7, skin);
    r(x + 1, -15, side ? 8 : 12, 2, skin);
    r(x, -22, 4, 2, skin);
    r(x + 6, -23, 2, 3, skin);
    for (const i of side ? [6] : [-4, 3]) {
      r(i, -19, 2, blink ? 1 : 3, ink);
      r(i + (i < 0 ? -2 : 1), -16, 2, 1, "#f18d77");
      if (!side && (id === 0 || id === 7)) {
        r(i - 2, -21, 6, 1, ink);
        r(i - 2, -16, 6, 1, ink);
        r(i - 2, -20, 1, 4, ink);
        r(i + 3, -20, 1, 4, ink);
      }
    }
    if ((id === 0 || id === 7) && !side) r(-1, -19, 2, 1, ink);
  }
  if (id === 2 || id === 8) {
    for (const x of [-12, 8]) {
      r(x, -23, 5, 9, ink);
      r(x + 1, -22, 3, 7, "#82e4ff");
    }
  }
  if (id === 1 || id === 5) {
    r(6, -25, 2, 6, "#fff6a4");
    r(4, -23, 6, 2, "#fff6a4");
  }
  c.restore();
}
