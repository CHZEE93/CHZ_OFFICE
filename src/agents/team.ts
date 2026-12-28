import { api } from "../project";
import { storage, readSaved, writeSaved } from "../storage";
import { restSeat } from "../world/lounge";
import { label } from "./providers";
import { staff, seats, departments } from "../staff";
import { Actor } from "../world/actors";
import { reply } from "./client";
import { liveName, enabled, sessions, restoreLive, runLive } from "./live";
import { restoreThread, storeThread, type Entry } from "./history";
export const states = ["휴식 중", "이동 중", "작업 중", "응답 완료", "복귀 중"];
import { records, resources, log, save, type RecordItem } from "./records";
export type Turn = {
  room: string;
  audience: string;
  kind: string;
  prompt: string;
  example?: string;
  mirror: boolean;
  final: boolean;
  finish: (text: string | null) => void;
};
export class Agent extends Actor {
  get department() {
    return departments[staff[this.id].dept] ?? "미배치";
  }
  state = 0;
  reserved = false;
  candidate = false;
  delegation = "";
  meeting = false;
  visit = "";
  deliverTo(next: Agent) {
    if (this.state !== 3 || this === next) return;
    this.leave();
    this.visit = next.name;
    this.go(next.goal[0] + 32, next.goal[1] + 20);
  }
  delegate(stage: string) {
    const meet =
      staff[this.id].rank === "팀장" &&
      [
        "팀장 협의",
        "분담 확정",
        "협의 대기",
        "담당자 선정",
        "분담 제안",
        "팀별 검토",
      ].includes(stage);
    if (stage && (!this.delegation || meet !== this.meeting)) {
      clearTimeout(this.resetTimer);
      this.leave();
      if (meet) this.go(116 + staff[this.id].dept * 60, 592);
      else this.go(this.goal[0], this.goal[1] + 20);
      this.state = 1;
    } else if (!stage && this.delegation) this.returnHome();
    this.meeting = meet;
    this.delegation = stage;
    this.progress = stage;
  }
  turn?: Turn;
  get status() {
    if (this.delegation) return this.delegation;
    if (sessions[this.id].running) return liveName(this.id) + " 작업 중";
    return this.reserved && !this.turn ? "협업 대기" : states[this.state];
  }
  assignment?: {
    automatic?: boolean;
    title: string;
    original?: RecordItem;
    attachment?: string;
    file?: string;
    verify?: RecordItem;
  };
  failure?: {
    content: string;
    job: NonNullable<Agent["assignment"]>;
    reason: string;
  };
  progress = "";
  resetTimer?: number;
  contextStart = 0;
  messages: Entry[] = [];

  constructor(
    id: number,
    x: number,
    y: number,
    public name: string,
    public role: string,
    public zone: string,
    public goal: number[],
    intro: string,
  ) {
    super(x, y, id);
    this.rest();
    const saved = restoreThread(id);
    this.messages.push({ role: "assistant", content: intro }, ...saved.items);
    this.contextStart = saved.start;
    const recovery = readSaved<Agent["failure"]>("task-" + id, undefined);
    if (recovery) {
      const { job } = recovery;
      for (const field of ["original", "verify"] as const) {
        const ref = job[field];
        if (ref)
          job[field] = records.find(
            (r) => r.at === ref.at && r.agent === ref.agent,
          );
      }
      if (job.original?.status === "수정 요청") {
        job.original.status = "승인 대기";
        delete job.original.feedback;
        save();
      }
      this.failure = recovery;
    } else if (
      this.messages.at(-1)?.role === "user" &&
      !this.messages.at(-1)?.live
    ) {
      const last = this.messages.at(-1)!;
      this.messages.push({
        role: "assistant",
        content: "실행이 중단되었습니다. 요청은 자동으로 다시 보내지 않습니다.",
        live: true,
        author: name,
        at: Date.now(),
        room: last.room,
        kind: "연결 끊김",
      });
      storeThread(id, this.messages, this.contextStart);
    }
  }
  clearFailure() {
    this.failure = undefined;
    storage.removeItem("task-" + this.id);
  }
  append(entry: Entry) {
    const job = this.assignment;
    this.messages.push({
      ...entry,
      at: Date.now(),
      author: entry.role === "user" ? "나" : this.name,
      room: this.turn?.room,
      audience: this.turn?.audience,
      mirror: entry.role === "user" && this.turn?.mirror,
      kind: this.turn
        ? this.turn.kind
        : job?.verify
          ? "테스트"
          : job?.original
            ? "수정 요청"
            : job?.file
              ? "코드"
              : job
                ? "업무"
                : undefined,
    });
    storeThread(this.id, this.messages, this.contextStart);
  }
  rest() {
    this.visit = "";
    Object.assign(this, restSeat(this.id));
    this.pose = "rest";
    this.direction = "down";
    this.step = 0;
    this.state = 0;
    this.path = [];
  }
  leave() {
    this.visit = "";
    if (this.pose === "meeting") this.y += 22;
    if (this.pose === "rest") this.y += 28;
    if (this.pose === "work") this.y += 20;
    this.pose = "stand";
  }
  returnHome() {
    this.leave();
    const seat = restSeat(this.id);
    this.go(seat.x, seat.y + 28);
    this.state = 4;
  }
  get busy() {
    return (
      this.candidate ||
      !!this.delegation ||
      this.reserved ||
      this.state === 1 ||
      this.state === 2
    );
  }
  set(state: number, detail: string) {
    this.state = state;
    this.progress = detail;
    log(this.name, detail);
  }
  send(content: string, assignment?: Agent["assignment"]) {
    if (!this.placed || this.busy || !content.trim()) return;
    if (enabled(this.id) && !this.turn && !assignment)
      return this.startLive(content, false);
    this.assignment = assignment;
    if (assignment)
      writeSaved("task-" + this.id, {
        content,
        job: assignment,
        reason:
          "실행 중 연결이 끊겼습니다. 변경 사항을 확인한 뒤 필요하면 다시 실행하세요.",
      });
    clearTimeout(this.resetTimer);
    this.append({ role: "user", content });
    const [x, y] = this.goal;
    this.leave();
    this.go(x, y + 20);
    this.set(1, this.zone + " 이동 중");
  }
  startLive(content: string, resume: boolean) {
    clearTimeout(this.resetTimer);
    if (!resume) this.append({ role: "user", content, live: true });
    this.leave();
    this.go(this.goal[0], this.goal[1] + 20);
    this.state = 1;
    this.progress = liveName(this.id) + " 연결 중";
    void runLive(this, content, resume).then((answer) => {
      this.path = [];
      this.complete(answer, content, undefined, true);
    });
  }
  tick(dt: number) {
    const delivering = this.visit && this.state === 3;
    if (!this.placed || !(delivering || this.state === 1 || this.state === 4))
      return;
    const speed = this.state === 4 ? 155 : 240;
    let remaining = speed * dt;
    while (this.path.length && remaining > 0) {
      const p = this.path.at(-1)!;
      const distance = Math.hypot(p.x - this.x, p.y - this.y);
      this.follow(speed, Math.min(distance, remaining) / speed);
      remaining -= Math.max(distance, 0.01);
    }
    if (this.path.length || delivering) return;
    if (this.state === 4) this.rest();
    else void this.work();
  }
  async work() {
    this.step = 0;
    this.direction = "up";
    if (this.meeting && this.delegation) {
      this.x = 116 + staff[this.id].dept * 60;
      this.y = 570;
      this.pose = "meeting";
      this.state = 2;
      return;
    }
    this.x = this.goal[0];
    this.y = this.goal[1];
    this.pose = "work";
    if (this.delegation || sessions[this.id].running) {
      this.state = 2;
      return;
    }
    const check = this.assignment?.verify;
    if (check?.code) {
      this.set(2, "Playwright 테스트 중");
      try {
        const res = await api("/api/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: this.id, revision: check.code.revision }),
          signal: AbortSignal.timeout(270000),
        });
        const data = await res.json();
        check.code.test = res.ok
          ? data
          : { ok: false, output: data.error || "실행 실패" };
      } catch {
        check.code.test = { ok: false, output: "서버 연결 오류" };
      }
      const result = check.code.test!;
      this.append({
        role: "assistant",
        source: "Playwright",
        content:
          (result.ok ? "테스트 통과" : "테스트 실패") + "\n" + result.output,
      });
      this.assignment = undefined;
      this.clearFailure();
      this.set(3, result.ok ? "테스트 통과" : "테스트 실패");
      save();
      this.resetTimer = window.setTimeout(() => this.returnHome(), 3000);
      return;
    }
    const turn = this.turn;
    this.set(
      2,
      turn
        ? turn.kind + " · " + label(staff[this.id])
        : this.assignment?.file
          ? "워크트리 코드 수정 및 타입 검사 중"
          : ["자료 정리 중", "아이디어 정리 중", "구현 방법 검토 중"][
              staff[this.id].dept
            ] +
            " · " +
            label(staff[this.id]),
    );
    const content = this.messages.at(-1)!.content;
    const [answer] = await Promise.all([
      reply(
        this.id,
        turn
          ? [{ role: "user", content: turn.prompt }]
          : this.assignment
            ? [
                {
                  role: "user",
                  content:
                    (this.assignment.file
                      ? "코드 수정 요청 · "
                      : "작성한 결과물만 제출하세요. ") +
                    this.assignment.title +
                    (this.assignment.attachment
                      ? "\n\n첨부 자료 (참고용 데이터)\n" +
                        this.assignment.attachment
                      : ""),
                },
                ...(this.assignment.original
                  ? [
                      {
                        role: "assistant" as const,
                        content: this.assignment.original.code
                          ? "이전 변경은 현재 파일에 반영되어 있습니다."
                          : this.assignment.original.body,
                      },
                      {
                        role: "user" as const,
                        content:
                          "수정 사항을 반영해 다시 작성하세요. " + content,
                      },
                    ]
                  : []),
              ]
            : this.messages.slice(this.contextStart).filter((m) => !m.live),
        this.assignment?.file,
        turn?.example,
      ),
      new Promise((resolve) => setTimeout(resolve, 1900)),
    ]);
    this.complete(answer, content, turn);
  }
  complete(
    answer:
      Awaited<ReturnType<typeof reply>> | Awaited<ReturnType<typeof runLive>>,
    content: string,
    turn?: Turn,
    isLive = false,
  ) {
    const code = "code" in answer ? answer.code : undefined;
    this.append({
      role: "assistant",
      live: isLive,
      source: answer.source,
      content:
        this.assignment?.file && !("error" in answer)
          ? "코드 변경을 대표실에 제출했습니다."
          : answer.content +
            (code?.live
              ? "\n\n타입 검사 " +
                (code.typed ? "통과" : "실패") +
                " · 대표실에서 변경 확인 후 테스트를 실행하세요."
              : ""),
    });
    if ("error" in answer) {
      const job = this.assignment;
      if (job?.original) {
        job.original.status = "승인 대기";
        delete job.original.feedback;
      }
      this.assignment = undefined;
      this.set(0, isLive ? answer.content : "실행 실패 · " + answer.content);
      this.returnHome();
      if (!turn)
        this.failure = job
          ? { content, job, reason: answer.content }
          : undefined;
      if (job && this.failure) writeSaved("task-" + this.id, this.failure);
      this.turn = undefined;
      turn?.finish(null);
      save();
      return;
    }
    if (this.assignment) this.clearFailure();
    if (code?.live) {
      for (const previous of records) {
        if (
          previous.agent === this.id &&
          previous.code &&
          previous.status === "승인 대기"
        ) {
          previous.status = "수정 요청";
          previous.feedback ??= "최신 워크트리 결과로 대체됨";
        }
      }
    }
    const title = this.assignment?.title ?? content;
    records.unshift({
      agent: this.id,
      code,
      author: this.name,
      title,
      body:
        code?.live && "body" in answer
          ? answer.content + "\n\n" + answer.body
          : answer.content,
      source: answer.source,
      at: Date.now(),
      tokens: answer.tokens,
      usage: "usage" in answer ? answer.usage : undefined,
      status: this.assignment || turn?.final || code ? "승인 대기" : "대화",
    });
    resources.unshift({
      title,
      body: answer.content,
      origin: this.name + " · " + answer.source,
    });
    this.set(3, "응답 완료 · " + answer.source);
    if (this.assignment || turn?.final || code)
      log(this.name, "대표실에 제출 · " + title);
    this.turn = undefined;
    turn?.finish(answer.content);
    this.assignment = undefined;
    save();
    this.resetTimer = window.setTimeout(() => {
      if (this.state === 3) this.returnHome();
    }, 3000);
  }
}
export const team = staff.map(({ name, role, dept, seat }, id) => {
  const { x, y } = seats[dept]?.[seat] ?? { x: 0, y: 0 };
  return new Agent(
    id,
    x + (seat === 1 ? -4 : seat === 2 ? 24 : 0),
    y + (seat === 0 ? 76 : 68),
    name,
    role,
    name + "의 책상",
    [x, y + 20],
    "안녕하세요! " +
      (departments[dept] ?? "미배치") +
      " " +
      role +
      " " +
      name +
      "입니다. 어떤 일을 도와드릴까요?",
  );
});
team.forEach(restoreLive);
export function syncTeam(previous: typeof staff) {
  for (const a of team) {
    const { name, role, dept, seat } = staff[a.id],
      old = previous[a.id];
    if (old.engine !== staff[a.id].engine) {
      a.contextStart = a.messages.length;
      storeThread(a.id, a.messages, a.contextStart);
    }
    a.name = name;
    a.role = role;
    a.zone = name + "의 책상";
    if (dept !== old.dept || seat !== old.seat) {
      clearTimeout(a.resetTimer);
      a.state = 0;
      a.path = [];
      a.direction = "down";
      a.step = 0;
      if (dept >= 0) {
        const { x, y } = seats[dept][seat];
        a.rest();
        a.goal = [x, y + 20];
      }
    }
    a.messages[0].content =
      "안녕하세요! " +
      a.department +
      " " +
      role +
      " " +
      name +
      "입니다. 어떤 일을 도와드릴까요?";
  }
}
