import { staff, type Member } from "../staff";
// Animal and uniform stay the same in the office, map and staff portraits.
const pets = [
  ["rabbit", "#eee6d9", "#b58578", "#27605f"],
  ["cow", "#efe5ce", "#322f39", "#944e45"],
  ["chick", "#ddad55", "#9c3a35", "#4a486c"],
  ["panda", "#eee8d9", "#343541", "#326c73"],
  ["pig", "#dfaaa1", "#af7067", "#3f615d"],
  ["bear", "#a96945", "#58372e", "#78523c"],
  ["cat", "#c2824b", "#8a432b", "#944956"],
  ["penguin", "#35455a", "#cb812b", "#3e506b"],
  ["seal", "#adbcca", "#657891", "#5a5173"],
  ["dog", "#d3a571", "#724531", "#253e63"],
  ["fox", "#d68144", "#643c3a", "#305362"],
  ["koala", "#a3abb5", "#626a7a", "#5e507b"],
] as const;
export const species = [
  "토끼",
  "젖소",
  "병아리",
  "판다",
  "돼지",
  "곰",
  "고양이",
  "펭귄",
  "물범",
  "강아지",
  "여우",
  "코알라",
];
export function animal(
  id: number,
  avatar = staff[id]?.avatar ?? 9,
  profile?: Member,
) {
  const [kind, fur, accent, shirt] = pets[avatar];
  const glasses = kind === "rabbit" || kind === "bear" || kind === "seal";
  const tie =
    kind === "dog" || kind === "cow" || kind === "bear" || kind === "penguin";
  const m = profile ?? staff[id];
  return {
    kind,
    fur,
    accent,
    shirt: m?.uniform ?? shirt,
    glasses: m?.glasses ?? glasses,
    tie: m?.tie ?? tie,
    lead: m?.rank === "팀장",
  };
}
export const ink = "#211e29",
  blush = "#a36860",
  cream = "#f3e8d1",
  citrus = "#cb772b";
