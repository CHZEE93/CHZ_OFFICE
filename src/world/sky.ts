import { brush } from "./pixels";
export function logo() {
  const { box, r } = brush(
    document.querySelector<HTMLCanvasElement>("#logo")!.getContext("2d")!,
  );
  box(2, 2, 11, 17, "#558dd7", "#1e3355", 2);
  box(11, 7, 8, 12, "#8bbee9", "#1e3355", 2);
  for (const y of [5, 9, 13]) for (const x of [5, 8]) r(x, y, 2, 2, "#dcf6ff");
  for (const y of [10, 14]) r(14, y, 2, 2, "#fffac6");
  r(1, 17, 19, 2, "#1e3355");
}
