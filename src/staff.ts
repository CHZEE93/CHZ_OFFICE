import { scoped } from "./project";
import { validConnection, type Effort, type Engine } from "./agents/providers";
export const departments = ["리서치팀", "기획팀", "개발팀"];
// Keep existing IDs stable for stored results. Seats 0, 1, 2 are front, rear left, rear right.
const initial = [
  { name: "루미", role: "리서처", dept: 0, seat: 0 },
  { name: "모모", role: "기획자", dept: 1, seat: 0 },
  { name: "코비", role: "개발자", dept: 2, seat: 0 },
  { name: "하루", role: "데이터 분석가", dept: 0, seat: 1 },
  { name: "소라", role: "시장 조사원", dept: 0, seat: 2 },
  { name: "보리", role: "콘텐츠 기획자", dept: 1, seat: 1 },
  { name: "유나", role: "UX 디자이너", dept: 1, seat: 2 },
  { name: "테오", role: "백엔드 개발자", dept: 2, seat: 1 },
  { name: "리오", role: "QA 엔지니어", dept: 2, seat: 2 },
];
export const ranks = ["팀장", "선임", "팀원"] as const;
export type Rank = (typeof ranks)[number];
export const defaults = initial.map((member, avatar) => ({
  ...member,
  avatar,
  rank: (member.seat === 0 ? "팀장" : "팀원") as Rank,
  engine: "auto" as Engine,
  model: "",
}));
export type Member = (typeof defaults)[number] & {
  effort?: Effort;
  uniform?: string;
  glasses?: boolean;
  tie?: boolean;
};
const key = scoped("chz-staff-v1");
export function validStaff(list: Member[]) {
  const leads = new Set<number>();
  const seen = new Set<string>();
  return (
    Array.isArray(list) &&
    list.length === defaults.length &&
    list.every((m) => {
      if (
        !m ||
        !validConnection(m) ||
        typeof m.name !== "string" ||
        typeof m.role !== "string" ||
        !m.name.trim() ||
        !m.role.trim() ||
        m.name.length > 10 ||
        m.role.length > 24 ||
        !Number.isInteger(m.avatar) ||
        m.avatar < 0 ||
        m.avatar > 11 ||
        (m.uniform !== undefined &&
          (typeof m.uniform !== "string" ||
            !/^#[0-9a-f]{6}$/i.test(m.uniform))) ||
        (m.glasses !== undefined && typeof m.glasses !== "boolean") ||
        (m.tie !== undefined && typeof m.tie !== "boolean")
      )
        return false;
      if (!ranks.includes(m.rank)) return false;
      if (m.rank === "팀장") {
        if (m.dept === -1 || leads.has(m.dept)) return false;
        leads.add(m.dept);
      }
      if (m.dept === -1) return m.seat === -1;
      const pos = m.dept + "/" + m.seat;
      if (
        ![0, 1, 2].includes(m.dept) ||
        ![0, 1, 2].includes(m.seat) ||
        seen.has(pos)
      )
        return false;
      seen.add(pos);
      return true;
    })
  );
}
function restore(): Member[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    if (Array.isArray(value)) {
      const migrated = value.map((m) => ({
        engine: "auto",
        model: "",
        rank: "팀원",
        ...m,
      }));
      if (value.every((m) => m && m.rank === undefined)) {
        for (const d of departments.keys()) {
          const group = migrated.filter((m) => m.dept === d);
          const lead =
            group.find((m) => String(m.role).includes("팀장")) ??
            group.find((m) => m.seat === 0) ??
            group[0];
          if (lead) lead.rank = "팀장";
        }
      }
      if (validStaff(migrated)) return migrated;
    }
  } catch {}
  return structuredClone(defaults);
}
export const staff = restore();
export function persist(list: Member[]) {
  if (!validStaff(list)) throw Error("잘못된 팀원 설정");
  localStorage.setItem(key, JSON.stringify(list));
  staff.splice(0, staff.length, ...structuredClone(list));
}
export { centers, seats } from "./world/layout";
