export type C = CanvasRenderingContext2D;
export function brush(c: C) {
  const r = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(Math.round(x), Math.round(y), w, h);
  };
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    line = "#583c42",
    b = 1,
  ) => {
    r(x, y, w, h, line);
    r(x + b, y + b, w - 2 * b, h - 2 * b, color);
  };
  return { r, box };
}
export function random(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
