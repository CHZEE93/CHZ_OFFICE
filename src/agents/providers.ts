export const engines = {
  auto: "자동",
  codex: "Codex",
  claude: "Claude Code",
  agy: "Antigravity",
  api: "OpenAI API",
  mock: "모의 응답",
};
export type Engine = keyof typeof engines;
export const efforts = ["low", "medium", "high", "xhigh"] as const;
export type Effort = (typeof efforts)[number];
export type Connection = { effort?: Effort; engine: Engine; model: string };
export function validConnection(c: Connection) {
  return (
    !!c &&
    (c.effort === undefined || efforts.includes(c.effort)) &&
    Object.hasOwn(engines, c.engine) &&
    typeof c.engine === "string" &&
    typeof c.model === "string" &&
    (c.model === "" || /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,95}$/.test(c.model))
  );
}
export function label({ engine, model }: Connection) {
  return engines[engine] + (model ? " · " + model : "");
}
export type Status =
  | "로그인됨"
  | "로그아웃"
  | "로그인 만료"
  | "CLI 미감지"
  | "확인 불가"
  | "키 설정됨"
  | "키 없음";
export function liveEngine(member: Connection) {
  return member.engine === "claude" ? "claude" : "codex";
}
export function liveModel(member: Connection) {
  return member.engine === liveEngine(member) ? member.model : "";
}
