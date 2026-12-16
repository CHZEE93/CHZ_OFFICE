export const sofas = [
  { x: 472, y: 496, color: "#409e95" },
  { x: 676, y: 580, color: "#c87951" },
  { x: 880, y: 496, color: "#7977b8" },
];
export function restSeat(id: number) {
  const sofa = sofas[Math.floor(id / 3)];
  return { x: sofa.x + ((id % 3) - 1) * 56, y: sofa.y };
}
