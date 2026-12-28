export type Routine = {
  id: string;
  agent: number;
  title: string;
  time: string;
  frequency: string;
  next: number;
  enabled: boolean;
};
export type Options = {
  enabled: boolean;
  board: boolean;
  balance: boolean;
  repeat: boolean;
  secretary: boolean;
  start: string;
  end: string;
  limit: number;
  tokens: number;
  reportAt: string;
  reportAgent: number;
  nextReport: number;
  rules: Routine[];
  history: { at: number; agent: number; title: string; kind: string }[];
};
export const initial: Options = {
  enabled: false,
  board: false,
  balance: false,
  repeat: false,
  secretary: false,
  start: "00:00",
  end: "23:59",
  limit: 5,
  tokens: 0,
  reportAt: "18:00",
  reportAgent: 1,
  nextReport: 0,
  rules: [],
  history: [],
};
export function nextTime(time: string, frequency: string, from: number) {
  const date = new Date(from);
  const [hour, minute] = time.split(":").map(Number);
  for (let i = 0; i <= 7; i++) {
    const candidate = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() + i,
      hour,
      minute,
    );
    const day = candidate.getDay();
    if (
      candidate.getTime() > from &&
      (frequency === "daily" ||
        (frequency === "weekdays" && day > 0 && day < 6) ||
        String(day) === frequency)
    )
      return candidate.getTime();
  }
  throw Error("반복 시각과 요일을 확인하세요.");
}
export function resetTimes(config: Options, now: number) {
  config.nextReport = nextTime(config.reportAt, "daily", now);
  for (const rule of config.rules)
    rule.next = nextTime(rule.time, rule.frequency, now);
}
export function dayStart(now: number) {
  return new Date(now).setHours(0, 0, 0, 0);
}
export function reason(config: Options, now: number, usage: number) {
  if (!config.enabled) return "꺼짐";
  if (!config.repeat && !config.board && !config.secretary)
    return "실행할 기능을 선택하세요";
  const d = new Date(now);
  const hm =
    String(d.getHours()).padStart(2, "0") +
    ":" +
    String(d.getMinutes()).padStart(2, "0");
  const inside =
    config.start <= config.end
      ? hm >= config.start && hm <= config.end
      : hm >= config.start || hm <= config.end;
  if (!inside) return "허용 시간 밖";
  if (
    config.history.filter((h) => h.at >= dayStart(now)).length >= config.limit
  )
    return "오늘 실행 한도 도달";
  if (config.tokens > 0 && usage >= config.tokens) return "오늘 토큰 기준 도달";
  return "";
}
type Member = { id: number; dept: number; free: boolean };
export function choose(
  agent: number,
  members: Member[],
  history: Options["history"],
  balance: boolean,
) {
  const owner = members.find((m) => m.id === agent);
  if (!owner || owner.dept < 0) return;
  if (owner.free) return agent;
  if (!balance) return;
  const count = (id: number) => history.filter((h) => h.agent === id).length;
  return members
    .filter((m) => m.dept === owner.dept && m.free)
    .sort((a, b) => count(a.id) - count(b.id))[0]?.id;
}
