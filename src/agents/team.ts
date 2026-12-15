import { staff, seats, departments } from "../staff";
import { Actor } from "../world/actors";
import { reply, type Message } from "./client";
export const states = ["대기", "이동 중", "작업 중", "응답 완료"];
import { records, resources, log, save, type RecordItem } from "./records";
export class Agent extends Actor {
  get department() {
    return departments[staff[this.id].dept] ?? "미배치";
  }
  state = 0;
  assignment?: { title: string; original?: RecordItem };
  progress = "";
  resetTimer?: number;
  messages: Message[] = [];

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
    this.messages.push({ role: "assistant", content: intro });
  }
  get busy() {
    return this.state === 1 || this.state === 2;
  }
  set(state: number, detail: string) {
    this.state = state;
    this.progress = detail;
    log(this.name, detail);
  }
  send(content: string, assignment?: Agent["assignment"]) {
    if (!this.placed || this.busy || !content.trim()) return;
    this.assignment = assignment;
    clearTimeout(this.resetTimer);
    this.messages.push({ role: "user", content });
    const [x, y] = this.goal;
    this.go(Math.abs(this.x - x) < 5 ? x + 24 : x, y);
    this.set(1, this.zone + " 이동 중");
  }
  tick(dt: number) {
    if (this.state !== 1) return;
    this.follow(53, dt);
    if (!this.path.length) void this.work();
  }
  async work() {
    this.step = 0;
    this.direction = "down";
    this.set(
      2,
      ["자료 정리 중", "아이디어 정리 중", "구현 방법 검토 중"][
        staff[this.id].dept
      ],
    );
    const content = this.messages.at(-1)!.content;
    const [answer] = await Promise.all([
      reply(
        this.id,
        this.assignment
          ? [
              {
                role: "user",
                content: "작성한 결과물만 제출하세요. " + this.assignment.title,
              },
              ...(this.assignment.original
                ? [
                    {
                      role: "assistant" as const,
                      content: this.assignment.original.body,
                    },
                    {
                      role: "user" as const,
                      content: "수정 사항을 반영해 다시 작성하세요. " + content,
                    },
                  ]
                : []),
            ]
          : this.messages,
      ),
      new Promise((resolve) => setTimeout(resolve, 1900)),
    ]);
    this.messages.push({ role: "assistant", content: answer.content });
    const title = this.assignment?.title ?? this.messages.at(-2)!.content;
    records.unshift({
      agent: this.id,
      author: this.name,
      title,
      body: answer.content,
      source: answer.source,
      at: Date.now(),
      tokens: answer.tokens,
      status: this.assignment ? "승인 대기" : "대화",
    });
    resources.unshift({
      title,
      body: answer.content,
      origin: this.name + " · " + answer.source,
    });
    this.set(3, "응답 완료 · " + answer.source);
    if (this.assignment) log(this.name, "대표실에 제출 · " + title);
    this.assignment = undefined;
    save();
    this.resetTimer = window.setTimeout(() => {
      if (this.state === 3) this.state = 0;
    }, 10000);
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
    [x + 8, y + 40],
    "안녕하세요! " +
      (departments[dept] ?? "미배치") +
      " " +
      role +
      " " +
      name +
      "입니다. 어떤 일을 도와드릴까요?",
  );
});
export function syncTeam(previous: typeof staff) {
  for (const a of team) {
    const { name, role, dept, seat } = staff[a.id],
      old = previous[a.id];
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
        a.x = x + (seat === 1 ? -4 : seat === 2 ? 24 : 0);
        a.y = y + (seat === 0 ? 76 : 68);
        a.goal = [x + 8, y + 40];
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
