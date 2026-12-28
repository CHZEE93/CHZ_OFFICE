import { readSaved, writeSaved } from "../storage";
export const floors = [
  ["#afa99d", "#c6c0b1", "#c3bdae", "#eed4bd", "#f4dcc9"],
  ["#99b5b0", "#bdd8cd", "#bad4c7", "#c2ded5", "#d1e8de"],
  ["#a3aec3", "#c5d1e2", "#becadc", "#c7d4ef", "#d4e3f6"],
];
export const decor = ["기본", "화분", "책 더미", "스탠드"];
export function standard() {
  return {
    zones: [0, 1, 2],
    floor: 0,
    walls: true,
    depth: 0,
    plants: true,
    desks: Array.from({ length: 9 }, (_, i) => ({
      x: [0, -80, 80][i % 3],
      y: i % 3 ? 156 : 316,
      style: 0,
    })),
  };
}
export type Layout = ReturnType<typeof standard>;
export function place(i: number, x: number, y: number) {
  const slot = i % 3;
  const clamp = (a: number, b: number, n: number) =>
    Math.max(a, Math.min(b, Math.round(n / 4) * 4));
  return {
    x:
      slot === 1
        ? clamp(-84, -72, x)
        : slot === 2
          ? clamp(72, 84, x)
          : clamp(-4, 36, x),
    y: slot ? clamp(140, 188, y) : clamp(284, 344, y),
  };
}
export function valid(p: Layout) {
  return (
    p?.zones?.length === 3 &&
    [0, 1, 2].every((i) => p.zones.includes(i)) &&
    [0, 1, 2].includes(p.floor) &&
    [0, 16, 32].includes(p.depth) &&
    typeof p.walls === "boolean" &&
    typeof p.plants === "boolean" &&
    p.desks?.length === 9 &&
    p.desks.every((d, i) => {
      if (!d) return false;
      const pos = place(i, d.x, d.y);
      return pos.x === d.x && pos.y === d.y && [0, 1, 2, 3].includes(d.style);
    })
  );
}
function restore() {
  try {
    const saved = readSaved<Layout>("layout-v1", standard());
    if (valid(saved)) return saved;
  } catch {}
  return standard();
}
export const layout = typeof window === "undefined" ? standard() : restore();
export function zones(p: Layout) {
  return p.zones.map((n) => 176 + n * 328);
}
export function stations(p: Layout) {
  return zones(p).map((center, i) =>
    p.desks.slice(i * 3, i * 3 + 3).map((d) => ({ ...d, x: center + d.x })),
  );
}
export const centers = zones(layout),
  seats = stations(layout);
export function apply(p: Layout) {
  if (!valid(p)) throw Error("잘못된 배치");
  writeSaved("layout-v1", p);
  Object.assign(layout, structuredClone(p));
  centers.splice(0, 3, ...zones(p));
  seats.splice(0, 3, ...stations(p));
}
