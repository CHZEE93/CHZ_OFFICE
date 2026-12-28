import { sofas } from "./lounge";
import { layout, stations, zones, floors } from "./layout";
import { brush, random, type C } from "./pixels";
export type Point = { x: number; y: number };
const blocks: number[][] = [];
export function free(x: number, y: number) {
  return (
    x >= 26 &&
    x <= 982 &&
    y >= 91 &&
    y <= 615 &&
    !blocks.some(
      ([a, b, w, h]) =>
        x > a - 6 && x < a + w + 6 && y > b - 2 && y < b + h + 3,
    )
  );
}
export function paintOffice(c: C, p = layout) {
  const seats = stations(p),
    centers = zones(p),
    floor = floors[p.floor];
  const obstacles: number[][] = [];
  const { r, box } = brush(c),
    rand = random(17),
    pick = (a: string[]) => a[Math.floor(rand() * a.length)];
  const ink = "#253048",
    wood = "#965934",
    light = "#df9e60",
    dark = "#693f32",
    white = "#fff8df";
  function solid(x: number, y: number, w: number, h: number) {
    obstacles.push([x, y, w, h]);
    r(x - 2, y + 3, w + 5, h + 1, "#23345240");
  }
  function plank(x: number, y: number, w: number, h: number) {
    box(x, y, w, h, wood, ink, 2);
    r(x + 2, y + 2, w - 4, h - 5, light);
    r(x + 2, y + 2, w - 4, 2, "#ffcf90");
    for (let i = 0; i < w / 9; i++)
      r(x + 3 + rand() * (w - 12), y + 4 + rand() * (h - 10), 6, 1, "#cb884f");
  }
  function leaves(x: number, y: number) {
    for (const [a, b, w, h] of [
      [-9, -4, 18, 8],
      [-6, -7, 12, 14],
      [-4, -9, 8, 12],
    ]) {
      r(x + a, y + b, w, h, "#306355");
      r(x + a + 1, y + b + 1, w - 2, h - 2, "#58aa58");
    }
    r(x - 5, y - 5, 8, 6, "#95d65a");
    r(x - 7, y - 3, 4, 4, "#a0dc61");
    r(x - 3, y - 7, 5, 4, "#cef576");
    r(x + 4, y, 3, 4, "#408951");
  }
  function plant(x: number, y: number, big = true) {
    if (big) solid(x - 8, y - 10, 16, 10);
    box(x - 7, y - 12, 14, 12, "#d58761");
    box(x - 9, y - 14, 18, 5, "#fff1c3");
    r(x - 5, y - 8, 8, 6, "#ffe2aa");
    if (big) {
      r(x - 2, y - 29, 4, 17, dark);
      leaves(x - 6, y - 22);
      leaves(x + 6, y - 21);
      leaves(x, y - 32);
    } else leaves(x, y - 19);
  }
  // Continuous raised floor with contrasting carpet and utility tiles.
  const frame = "#192639",
    steel = "#425570",
    silver = "#9fb4c6";
  box(5, 8, 998, 626, steel, frame, 4);
  box(13, 19, 982, 603, "#afb7b9", frame, 3);
  function tiles(
    x: number,
    y: number,
    w: number,
    h: number,
    palette: string[],
  ) {
    r(x, y, w, h, palette[0]);
    for (let j = 0; j < h; j += 24)
      for (let i = 0; i < w; i += 24) {
        const color = palette[1 + (((i + j) / 24) % 2)];
        r(x + i, y + j, Math.min(23, w - i), Math.min(23, h - j), color);
      }
  }
  tiles(16, 80, 976, 539, floor);
  tiles(16, 460 - p.depth, 324, 159 + p.depth, [
    "#537d99",
    "#608fa9",
    "#6391ac",
  ]);
  // Office curtain wall overlooking the skyline.
  for (const x of [16, 344, 672]) {
    c.save();
    c.translate(x, 0);
    c.scale(320 / 208, 1);
    c.translate(-x, 0);
    box(x, 18, 208, 68, "#93d9f3", frame, 3);
    r(x + 3, 44, 202, 35, "#c3eef9");
    for (let i = 0; i < 15; i++) {
      const height = 12 + Math.floor(rand() * 26),
        a = x + 4 + i * 13;
      r(a, 79 - height, 13, height, "#84bad4");
      r(a + 2, 76 - height, 7, 3, "#84bad4");
    }
    for (let i = 0; i < 10; i++) {
      const h = 8 + Math.floor(rand() * 25),
        a = x + 4 + i * 20;
      r(a, 79 - h, 18, h, "#588aa9");
      r(a, 79 - h, 3, h, "#477a9c");
      for (let y = 82 - h; y < 76; y += 6)
        for (let col = 0; col < 3; col++)
          r(a + 4 + col * 4, y, 2, 3, rand() > 0.35 ? "#a6d6e6" : "#ffe1a1");
    }
    for (let a = 0; a < 4; a++) {
      for (let i = 0; i < 39; i++)
        r(x + 6 + a * 51 + i, 61 - i, 5, 1, "#ffffff42");
      if (a) box(x + a * 51, 20, 5, 61, silver, frame);
    }
    r(x + 2, 22, 204, 3, "#e0f8ff");
    r(x + 2, 27, 204, 2, "#d2ebf5");
    box(x, 77, 208, 9, steel, frame, 2);
    r(x + 2, 78, 204, 2, "#c9d8e2");
    r(x, 86, 208, 5, "#37435838");
    c.restore();
  }
  for (const x of [12, 334, 662, 984]) box(x, 14, 12, 74, steel, frame, 2);
  box(6, 8, 996, 11, steel, frame, 2);
  r(10, 10, 988, 2, silver);
  function partition(x: number, y: number, w: number, h: number) {
    solid(x, y, w, h);
    box(x, y - 10, w, h + 10, steel, frame, 2);
    r(x + 2, y - 8, w - 4, 3, silver);
    r(x + 2, y + h - 5, w - 4, 3, "#2a3d56");
  }
  // A wide cross aisle connects all three pods to the meeting room.
  if (p.walls)
    for (const x of [334, 662]) {
      partition(x, 87, 12, 108);
      partition(x, 269, 12, 105);
      for (const y of [193, 270, 373])
        box(x - 2, y - 9, 16, 13, steel, frame, 2);
    }
  partition(16, 454 - p.depth, 330, 18);
  c.save();
  c.translate(0, -p.depth);
  for (let i = 0; i < 5; i++) {
    const a = 20 + i * 64;
    box(a, 450, 63, 16, "#7ca7ba", frame);
    r(a + 2, 452, 59, 3, "#a7d6e4");
    for (let j = 0; j < 10; j++) r(a + 44 + j, 463 - j, 5, 1, "#bde8f5");
  }
  c.restore();
  partition(334, 468 - p.depth, 12, 39 + p.depth);
  partition(334, 580, 12, 40);
  const colors = ["#ff8267", "#82bcde", "#f5bd49", "#69c497", "#bc86be"];
  function shelf(x: number, y: number) {
    solid(x, y + 25, 34, 22);
    plank(x, y, 34, 47);
    for (let j = 0; j < 2; j++) {
      const b = y + 5 + j * 20;
      box(x + 4, b, 26, 17, "#814643");
      for (let i = 0; i < 5; i++) {
        const h = 9 + Math.floor(rand() * 6),
          a = x + 5 + i * 5;
        r(a, b + 16 - h, 4, h, pick(colors));
        r(a, b + 18 - h, 4, 1, white);
        r(a, b + 14, 4, 1, "#ffffff88");
      }
    }
  }
  function desk(x: number, y: number, w: number) {
    solid(x, y - 19, w, 19);
    for (const a of [x + 3, x + w - 12]) box(a, y - 15, 9, 15, wood);
    plank(x, y - 29, w, 21);
    r(x + 2, y - 10, w - 4, 3, "#a95e3c");
  }
  function mug(x: number, y: number) {
    box(x + 5, y - 7, 6, 6, wood);
    box(x, y - 9, 8, 10, white);
    r(x + 1, y - 8, 6, 2, dark);
  }
  function monitor(x: number, y: number) {
    box(x + 13, y - 9, 8, 10, "#545677");
    box(x + 7, y - 3, 21, 4, "#78799b");
    box(x, y - 28, 35, 23, "#646583", "#34304d", 2);
    r(x + 3, y - 25, 29, 16, "#253656");
    for (let i = 0; i < 5; i++)
      r(x + 5 + (i % 3) * 3, y - 23 + i * 3, 6 + rand() * 13, 1, pick(colors));
    r(x + 30, y - 8, 2, 1, "#9affbe");
  }

  function chair(x: number, y: number, color: string) {
    solid(x - 12, y - 10, 24, 14);
    r(x - 2, y - 8, 4, 12, ink);
    r(x - 10, y + 3, 20, 3, ink);
    for (const a of [-10, 6]) r(x + a, y + 4, 4, 4, ink);
    box(x - 13, y - 14, 26, 12, color, ink, 2);
    box(x - 11, y - 25, 22, 17, color, ink, 2);
    r(x - 8, y - 22, 16, 2, "#ffffff88");
  }
  function workstation(x: number, y: number, id: number, style: number) {
    const edge = ["#358677", "#bb7946", "#7666a5", "#416fb5"][id];
    // Fabric screen, task notes, pedestal drawers and a cable channel.
    if (id !== 3) {
      box(x - 68, y - 64, 136, 39, "#63788f", ink, 2);
      r(x - 66, y - 62, 132, 3, "#b8ccd9");
      for (let i = 0; i < 3; i++) {
        r(
          x - 60 + i * 10,
          y - 54 + (i % 2) * 4,
          8,
          9,
          ["#ffe390", "#8fe0d2", "#ffa89b"][i],
        );
        r(x - 59 + i * 10, y - 52 + (i % 2) * 4, 5, 1, "#636878");
      }
      box(x - 69, y - 34, 12, 35, steel, ink, 2);
      box(x + 57, y - 34, 12, 35, steel, ink, 2);
      solid(x - 69, y - 30, 138, 31);
    }
    box(x + 31, y - 15, 24, 24, "#bcc6cd", ink, 2);
    for (const b of [y - 6, y + 2]) r(x + 38, b, 10, 2, steel);
    desk(x - 57, y, 114);
    monitor(x - 18, y - 24);
    if (id === 2) monitor(x + 18, y - 24);
    else mug(x + 26, y - 17);
    box(x - 14, y - 20, 28, 7, "#666386");
    for (let i = 0; i < 8; i++) r(x - 12 + i * 3, y - 19, 2, 3, white);
    box(x + 17, y - 19, 5, 6, white);
    if (style === 3) {
      box(x - 48, y - 19, 17, 4, steel);
      r(x - 41, y - 42, 3, 24, steel);
      box(x - 49, y - 45, 19, 10, "#ffbb48");
      r(x - 46, y - 35, 13, 3, "#fffaca");
    } else if (style === 1) plant(x - 38, y - 16, false);
    else if (style === 2 || id === 0)
      for (let i = 0; i < (style === 2 ? 5 : 4); i++)
        box(x - 50 + (i % 2) * 2, y - 22 - i * 4, 23, 6, colors[i]);
    else if (id === 1) {
      box(x - 50, y - 34, 23, 19, white);
      for (let i = 0; i < 3; i++)
        r(x - 47 + i * 6, y - 19 - i * 4, 4, 3 + i * 4, colors[i]);
    } else plant(x - 38, y - 16, false);
    chair(x, y + 20, edge);
    solid(x - 20, y + 16, 40, 12);
  }

  for (const [dept, desks] of seats.entries()) {
    for (const { x, y, style } of desks) workstation(x, y, dept, style);
    const center = centers[dept];
    shelf(center - 142, 272);
    shelf(center - 108, 272);
    if (p.plants) plant(center + 122, 324);
  }

  // Meeting room, six chairs, shared laptop and whiteboard.
  for (const x of [116, 176, 236]) chair(x, 516, "#5b879a");
  solid(82, 509, 188, 45);
  desk(82, 554, 188);
  plank(82, 506, 188, 42);
  for (const x of [103, 222]) {
    box(x, 516, 22, 16, white);
    for (let i = 0; i < 3; i++) r(x + 3, 519 + i * 4, 15, 1, "#9ea7ae");
    mug(x + 13, 541);
  }
  box(162, 515, 28, 17, "#34526b", ink, 2);
  r(165, 518, 22, 2, "#9cd4fb");
  box(160, 531, 32, 6, silver);
  r(165, 532, 22, 2, steel);
  for (const x of [116, 176, 236]) chair(x, 570, "#5b879a");
  plant(46, 500);
  plant(306, 594);

  tiles(364, 456, 620, 160, ["#698e87", "#87b6aa", "#8ab9aa"]);
  for (const { x, y, color } of sofas) {
    const ty = y === 496 ? 584 : 496;
    box(x - 90, y - 27, 180, 45, color, ink, 3);
    solid(x - 90, y - 15, 180, 34);
    for (const dx of [-56, 0, 56]) {
      box(x + dx - 27, y - 22, 54, 21, color, ink, 1);
      r(x + dx - 24, y - 20, 48, 3, "#ffffff72");
      box(x + dx - 27, y, 54, 15, color, ink, 1);
      r(x + dx - 24, y + 2, 48, 4, "#ffffff64");
    }
    for (const s of [-1, 1]) box(x + s * 85 - 5, y - 10, 10, 24, color, ink, 2);
    solid(x - 50, ty - 12, 100, 24);
    plank(x - 50, ty - 19, 100, 28);
    mug(x - 36, ty - 3);
    mug(x + 27, ty - 3);
    box(x - 15, ty - 13, 26, 14, white);
    r(x - 13, ty - 11, 10, 9, "#5a91ad");
    r(x, ty - 10, 8, 2, steel);
    r(x, ty - 6, 6, 2, steel);
  }
  if (p.plants) for (const x of [392, 552, 800, 960]) plant(x, 604);
  if (p.plants) for (const x of [600, 752]) plant(x, 498);
  if (p === layout) blocks.splice(0, blocks.length, ...obstacles);
}
