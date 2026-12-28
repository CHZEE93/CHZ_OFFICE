import { layout, floors } from "./layout";
import { sofas } from "./lounge";
import { centers, seats } from "../staff";
import { random } from "./pixels";

// Coordinates are the same as the collision map. Box origins are bottom centers.
export type Box = (
  x: number,
  z: number,
  y: number,
  w: number,
  d: number,
  h: number,
  color: string,
) => void;
export function office(b: Box, soft: Box, round: Box) {
  const navy = "#494462",
    steel = "#777592",
    trim = "#bbc4e2",
    paper = "#fff7dc",
    wood = "#c07745",
    oak = "#ffbf75",
    rand = random(421);
  const accents = ["#4ac6b2", "#ff887a", "#b594fd", "#4689ee"];
  const books = ["#eb745b", "#eeb656", "#6ba6cd", "#58bf9b", "#a983cb"];
  b(504, 349, -30, 1000, 560, 25, navy);
  b(504, 349, -18, 1002, 562, 6, steel);
  b(504, 349, -7, 994, 556, 6, "#a58c7e");
  for (let i = 0; i < 35; i++)
    for (let j = 0; j < 19; j++) {
      const x = 28 + i * 28,
        z = 97 + j * 28;
      const colors =
        x < 340 && z > 460 - layout.depth
          ? ["#85bccb", "#93c5ce"]
          : floors[layout.floor].slice(3);
      b(x, z, -2, 27.5, 27.5, 2, colors[(i + j) % 2]);
    }
  // Framed skyline windows, with stepped towers and blinds
  for (const x of centers) {
    b(x, 71, 0, 327, 12, 112, navy);
    b(x, 78, 9, 316, 4, 95, "#8ad5f2");
    b(x, 81, 10, 316, 3, 56, "#bfedfa");
    for (let i = 0; i < 19; i++) {
      const a = x - 150 + i * 16.6,
        h = 18 + Math.floor(rand() * 46);
      b(a, 84, 10, 16, 4, h, "#69a7cb");
      b(a, 84, h + 10, 10, 3, 4, "#69a7cb");
      b(a, 87, 10, 15, 3, h * 0.68, "#45799d");
      for (let k = 13; k < 8 + h * 0.68; k += 8)
        for (const dx of [-4, 2])
          b(a + dx, 89, k, 3, 2, 4, rand() > 0.7 ? "#ffe4ac" : "#9bd7ef");
    }
    for (let a = -160; a <= 160; a += 64) b(x + a, 92, 0, 5, 8, 110, steel);
    for (const y of [92, 100]) b(x, 92, y, 318, 7, 3, paper);
    b(x, 92, 0, 320, 11, 14, steel);
    b(x, 94, 14, 320, 14, 3, trim);
  }
  b(504, 80, 109, 1000, 34, 7, navy);
  b(504, 80, 116, 998, 32, 3, steel);
  for (const x of [13, 995]) {
    b(x, 350, 0, 12, 554, 16, steel);
    b(x, 350, 16, 12, 554, 3, trim);
  }
  if (layout.walls)
    for (const x of [340, 668])
      for (const [z, d] of [
        [141, 108],
        [321, 105],
      ]) {
        b(x, z, 0, 12, d, 40, steel);
        b(x, z, 40, 14, d + 2, 4, trim);
        for (const a of [-1, 1]) b(x, z + a * (d / 2 - 5), 0, 16, 12, 46, navy);
      }
  function plant(x: number, z: number) {
    round(x, z, 0, 22, 21, 19, "#e2a078");
    round(x, z, 19, 26, 25, 5, paper);
    round(x, z, 20, 20, 19, 1, wood);
    round(x, z, 21, 5, 5, 22, "#46795c");
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        dx = Math.sin(a) * 13,
        dz = Math.cos(a) * 12;
      round(
        x + dx,
        z + dz,
        27 + i * 2,
        19,
        17,
        12,
        ["#308367", "#59b776", "#9bd15d"][i % 3],
      );
    }
    round(x, z, 41, 21, 19, 17, "#76c957");
    round(x - 2, z - 2, 55, 12, 11, 4, "#b1eb72");
  }
  function chair(x: number, z: number, color: string, flip = 1) {
    soft(x, z, 2, 27, 5, 3, navy);
    soft(x, z, 2, 5, 25, 3, navy);
    soft(x, z, 3, 6, 6, 13, steel);
    soft(x, z, 14, 27, 23, 5, navy);
    soft(x, z, 19, 26, 21, 4, color);
    soft(x, z + 10 * flip, 17, 25, 6, 24, navy);
    soft(x, z + 11 * flip, 21, 22, 7, 18, color);
    for (const s of [-1, 1]) {
      soft(x + 13 * s, z, 17, 3, 13, 10, steel);
      soft(x + 13 * s, z, 27, 4, 15, 2, navy);
    }
  }
  function table(x: number, z: number, w: number, d: number) {
    for (const dx of [-1, 1])
      for (const dz of [-1, 1])
        soft(x + dx * (w / 2 - 6), z + dz * (d / 2 - 5), 0, 6, 6, 31, navy);
    soft(x, z, 28, w, d, 5, wood);
    soft(x, z, 33, w, d, 3, oak);
  }
  function monitor(x: number, z: number) {
    soft(x, z, 36, 20, 9, 2, steel);
    soft(x, z, 37, 5, 5, 8, navy);
    soft(x, z, 43, 37, 5, 23, navy);
    soft(x, z + 3, 45, 33, 1, 19, "#28466b");
    for (let i = 0; i < 5; i++)
      soft(
        x - 6 + rand() * 6,
        z + 4,
        47 + i * 3,
        8 + rand() * 10,
        1,
        1.5,
        ["#73f9ed", "#fcce78", "#a6aaff"][i % 3],
      );
  }
  function station(x: number, z: number, id: number, style: number) {
    const accent = accents[id];
    if (id < 3) {
      const h = z > 200 ? 46 : 65;
      soft(x, z - 32, 0, 138, 7, h, steel);
      soft(x, z - 32, h, 138, 7, 4, accent);
      for (const s of [-1, 1]) soft(x + s * 66, z - 16, 0, 6, 36, 45, steel);
      if (z < 200)
        for (let i = 0; i < 3; i++)
          soft(x - 54 + i * 10, z - 27, 49 + (i % 2) * 4, 8, 3, 9, books[i]);
    }
    table(x, z - 13, 117, 36);
    soft(x + 39, z - 12, 0, 26, 24, 28, trim);
    for (const y of [8, 20]) soft(x + 39, z + 1, y, 12, 2, 2, steel);
    monitor(x, z - 23);
    if (id === 2) monitor(x + 38, z - 23);
    else {
      round(x + 33, z - 11, 36, 9, 9, 11, paper);
      round(x + 33, z - 11, 47, 7, 7, 1, wood);
      soft(x + 39, z - 11, 39, 4, 4, 5, paper);
    }
    soft(x, z - 4, 36, 29, 9, 2, steel);
    soft(x + 21, z - 5, 36, 5, 7, 3, paper);
    for (let i = 0; i < 8; i++) soft(x - 11 + i * 3, z - 4, 38, 2, 6, 1, trim);
    if (style === 3) {
      soft(x - 40, z - 15, 36, 16, 13, 3, steel);
      soft(x - 40, z - 15, 39, 3, 3, 21, steel);
      round(x - 40, z - 15, 56, 19, 16, 12, "#ffb53b");
      round(x - 40, z - 15, 54, 14, 13, 4, "#fffbba");
    } else if (style === 1) {
      round(x - 40, z - 15, 36, 14, 14, 13, "#dd8765");
      for (const dx of [-5, 0, 5])
        round(
          x - 40 + dx,
          z - 15,
          46,
          10,
          11,
          dx ? 14 : 20,
          dx ? "#438965" : "#84bf66",
        );
    } else
      for (let i = 0; i < (style === 2 ? 6 : 3); i++)
        soft(
          x - 40 + (i % 2) * 3,
          z - 14,
          36 + i * 3,
          20,
          16,
          3,
          books[(id + i) % 5],
        );
    chair(x, z + 20, accent);
  }
  for (const [id, desks] of seats.entries()) {
    for (const { x, y, style } of desks) station(x, y, id, style);
    const cx = centers[id];
    for (const x of [cx - 125, cx - 91]) {
      soft(x, 308, 0, 34, 20, 54, wood);
      soft(x, 308, 54, 34, 21, 3, oak);
      for (const y of [4, 29]) {
        for (let i = 0; i < 5; i++) {
          const h = 12 + Math.floor(rand() * 9);
          soft(x - 12 + i * 6, 317, y, 5, 8, h, books[(id + i) % 5]);
          soft(x - 12 + i * 6, 321, y + 3, 4, 2, 2, paper);
        }
        soft(x, 312, y - 3, 34, 20, 3, oak);
      }
    }
    if (layout.plants) plant(cx + 122, 318);
  }

  soft(181, 463 - layout.depth, 0, 330, 16, 28, steel);
  soft(181, 463 - layout.depth, 28, 330, 16, 4, trim);
  soft(340, 487 - layout.depth / 2, 0, 12, 40 + layout.depth, 32, steel);
  soft(340, 600, 0, 12, 40, 32, steel);
  table(176, 531, 188, 47);
  for (const x of [116, 176, 236]) {
    chair(x, 510, "#428ca6", -1);
    chair(x, 570, "#428ca6");
  }
  monitor(176, 526);
  for (const x of [110, 238]) soft(x, 530, 36, 22, 18, 1, paper);
  plant(46, 494);
  plant(306, 588);

  soft(674, 536, 0, 626, 164, 1, "#598d86");
  soft(674, 536, 1, 618, 156, 1, "#92c3b6");
  for (const { x, y: z, color } of sofas) {
    soft(x, z, 2, 180, 40, 9, navy);
    for (const dx of [-56, 0, 56]) {
      soft(x + dx, z, 10, 55, 38, 12, color);
      soft(x + dx, z - 17, 14, 55, 10, 30, color);
      soft(x + dx, z - 11, 33, 47, 2, 2, "#ffe4bf");
    }
    for (const s of [-1, 1]) soft(x + s * 86, z, 7, 9, 42, 23, color);
    const t = z === 496 ? 584 : 496;
    soft(x, t, 2, 84, 20, 13, wood);
    soft(x, t, 15, 104, 32, 5, oak);
    for (const s of [-1, 1]) {
      round(x + s * 34, t, 20, 12, 12, 2, paper);
      round(x + s * 34, t, 22, 8, 8, 9, paper);
      round(x + s * 34, t, 31, 7, 7, 1, wood);
    }
    soft(x, t, 20, 27, 18, 2, paper);
    soft(x - 6, t, 22, 11, 16, 1, "#6d95be");
    for (let i = 0; i < 4; i++) soft(x + 6, t - 5 + i * 3, 22, 9, 1, 1, steel);
  }
  if (layout.plants) for (const x of [392, 552, 800, 960]) plant(x, 598);
  if (layout.plants) for (const x of [600, 752]) plant(x, 493);
}
