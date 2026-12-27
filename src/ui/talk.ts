import { initDelegation } from "./delegation";
import { initMentions } from "./mentions";
import "./talk.css";
import { team, type Agent } from "../agents/team";
import { label } from "../agents/providers";
import { liveBar } from "./liveBar";
import { enabled, liveName, sessions } from "../agents/live";
import { staff } from "../staff";
import { drafts } from "./panel";
import type { Entry } from "../agents/history";

function node<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  cls: string,
  text = "",
) {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  parent.append(el);
  return el;
}
function portrait(parent: HTMLElement, a: Agent) {
  const canvas = node(parent, "canvas", "face");
  canvas.width = 32;
  canvas.height = 38;
  const original =
    document.querySelectorAll<HTMLCanvasElement>(".roster canvas")[a.id];
  canvas.getContext("2d")!.drawImage(original, 0, 0);
}
function clock(at?: number) {
  if (!at) return "";
  return new Date(at).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
function date(at: number) {
  return new Date(at).toLocaleDateString("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  });
}
function lastTime(a: Agent) {
  return a.messages.at(-1)?.at || 0;
}
export function initTalk(
  task: () => void,
  office: () => void,
  switchChat: (collaboration: boolean) => void,
  bots = false,
) {
  const root = document.createElement("section");
  root.id = "conversation";
  root.innerHTML = `<div class="chatModes" role="group" aria-label="대화 보기">
 <button class="collaborationView" aria-pressed="${bots}">협업 주제</button>
 <button class="personalView" aria-pressed="${!bots}">전체·개인 대화</button>
 </div><div class="rail">
 <div class="railHead"><h2>대화</h2><span></span></div>
 <input type="search" placeholder="팀원 또는 메시지 검색" aria-label="팀원 또는 메시지 검색">
 <button class="allThreads" aria-pressed="false"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h14v10H8l-5 4z"/><path d="M10 17h6l5 4V9h-2"/></svg>전체 대화<span></span></button>
 <div class="threads"></div>
 <small class="retention">이 브라우저에 대화 저장</small>
 </div>
 <div class="reader">
 <div class="readerHead"><button class="backList" aria-label="대화 목록">‹</button><div class="identityChat"></div><button class="exportChat" title="대화 내역 저장 (.txt)" aria-label="대화 내역 저장">↓ TXT</button><button class="assign">＋ 새 업무</button></div>
 <div class="timeline" role="log" aria-label="대화 내역"></div>
 <div class="writeArea">
 <button class="latest" hidden>최근 메시지 ↓</button>
 <div class="progress" role="status"></div><div class="liveBar" hidden></div>
 <form><textarea rows="2" maxlength="800" placeholder="메시지를 입력하세요" aria-label="대화 메시지"></textarea><button class="primary">전송 ↑</button></form>
 <div class="tips"><span>Enter 전송　 Shift + Enter 줄바꿈</span><button class="locate">오피스에서 보기 ↗</button></div>
 </div></div>`;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
    root.querySelector<T>(s)!;
  const search = $<HTMLInputElement>("input"),
    list = $(".threads"),
    feed = $(".timeline"),
    box = $<HTMLTextAreaElement>("textarea"),
    form = $<HTMLFormElement>("form"),
    latest = $(".latest");
  $(".collaborationView").onclick = () => switchChat(true);
  $(".personalView").onclick = () => switchChat(false);
  const mentions = initMentions(root, box, bots);
  let topic: Entry | undefined;
  const blank = node($(".reader"), "div", "botWelcome");
  blank.hidden = true;
  if (bots) {
    root.classList.add("bots");
    $(".railHead h2").textContent = "협업 주제";
    $(".allThreads").childNodes[1].textContent = "모든 협업";
    search.placeholder = "주제 또는 발언 검색";
    search.ariaLabel = search.placeholder;
    initDelegation(root, box, () => {
      topic = undefined;
      search.value = "";
      select(null);
    });
    $(".retention").textContent = "저장된 협업 대화만 표시";
    feed.after(blank);
    node(blank, "div", "cast");
    node(blank, "h2", "", "팀원들과 대화를 시작해 보세요");
    node(blank, "p", "", "팀장에게 위임하거나 두 명 이상을 직접 초대하세요.");
    const start = node(blank, "button", "invitePair", "두 명 초대하기");
    start.onclick = () => {
      const members = team.filter((a) => a.placed && !a.busy).slice(0, 2);
      if (members.length === 2 && !box.value.trim()) {
        box.value = members.map((a) => "@" + a.name).join(" ") + " ";
        mentions.input();
      }
      box.focus();
    };
  }
  let selected: Agent | null,
    shown = 0,
    day = "",
    highlight = -1;
  const positions = new Map<Agent | null, number>();
  const reads = new Map<Agent, number>(team.map((a) => [a, a.messages.length]));
  const ordered = () =>
    team
      .filter((a) => a.placed || a.messages.length > 1)
      .sort((a, b) => lastTime(b) - lastTime(a) || a.id - b.id);
  type Topic = { question: Entry; replies: Line[] };
  let topics: Topic[] = [];
  function collectTopics() {
    const groups: Topic[] = [];
    const latestByRoom = new Map<string, Topic>();
    for (const line of lines()) {
      const m = line.m;
      if (!m.room?.includes(",")) continue;
      if (m.role === "user") {
        const group: Topic = { question: m, replies: [] };
        groups.push(group);
        latestByRoom.set(m.room, group);
      } else latestByRoom.get(m.room)?.replies.push(line);
    }
    return groups;
  }
  function showTopics(q: string) {
    $(".railHead span").textContent = topics.length + "건";
    for (const { question, replies } of [...topics].reverse()) {
      if (
        q &&
        ![question, ...replies.map((l) => l.m)].some((m) =>
          [m.author, m.content, m.audience].some((v) =>
            v?.toLowerCase().includes(q),
          ),
        )
      )
        continue;
      const row = node(list, "button", "thread subject");
      row.setAttribute("aria-pressed", String(question === topic));
      node(row, "b", "", question.content);
      node(
        row,
        "span",
        "snippet",
        question.audience + " · 발언 " + replies.length + "개",
      );
      row.onclick = () => {
        topic = question;
        select(null);
      };
    }
    if (!list.childElementCount)
      node(
        list,
        "p",
        "results",
        q
          ? "검색 결과가 없습니다."
          : "새 협업을 시작하면 주제가 여기에 표시돼요.",
      );
  }
  function showList() {
    const y = list.scrollTop;
    list.replaceChildren();
    const q = search.value.trim().toLowerCase();
    if (bots) {
      showTopics(q);
      list.scrollTop = y;
      return;
    }
    const agents = ordered();
    $(".railHead span").textContent = agents.length + "명";
    function row(a: Agent, m: Entry | undefined, index = -1) {
      const btn = node(list, "button", "thread");
      btn.setAttribute(
        "aria-pressed",
        String(a === selected && (index === -1 || index === highlight)),
      );
      portrait(btn, a);
      const block = node(btn, "div", "summaryLine");
      const title = node(block, "div", "threadName");
      node(title, "b", "", a.name);
      const unread = a.messages
        .slice(reads.get(a))
        .filter((m) => m.role === "assistant").length;
      if (unread && a !== selected)
        node(title, "span", "unread", String(unread));
      if (a.busy) node(title, "span", "busy", a.status);
      else if (!a.placed) node(title, "span", "busy", "미배치");
      const at = m?.at;
      if (at)
        node(
          title,
          "span",
          "stamp",
          date(at) === date(Date.now())
            ? clock(at)
            : new Date(at).toLocaleDateString("ko-KR", {
                month: "numeric",
                day: "numeric",
              }),
        );
      const preview = m?.content || a.department + " · " + a.role;
      const start =
        index < 0 ? 0 : Math.max(0, preview.toLowerCase().indexOf(q) - 8);
      node(
        block,
        "div",
        "snippet",
        (m?.role === "user" ? "나 · " : "") +
          (start ? "…" : "") +
          preview.slice(start, start + 110),
      );
      btn.onclick = () => select(a, index);
    }
    for (const a of agents) {
      if (
        !q ||
        [a.name, a.role, a.department].some((s) => s.toLowerCase().includes(q))
      )
        row(a, a.messages.length > 1 ? a.messages.at(-1) : undefined);
    }
    if (q) {
      const hits = agents
        .flatMap((a) =>
          a.messages.flatMap((m, i) =>
            i &&
            [m.content, m.author, m.source].some((v) =>
              v?.toLowerCase().includes(q),
            )
              ? [{ a, m, i }]
              : [],
          ),
        )
        .sort((x, y) => y.m.at! - x.m.at!);
      if (hits.length)
        node(list, "div", "results", "메시지 " + hits.length + "건");
      for (const h of hits) row(h.a, h.m, h.i);
    }
    if (!list.childElementCount)
      node(
        list,
        "p",
        "results",
        q ? "검색 결과가 없습니다." : "배치된 팀원이 없습니다.",
      );
    list.scrollTop = y;
  }
  function markRead() {
    if (!feed.clientHeight) return;
    for (const a of selected ? [selected] : team)
      reads.set(a, a.messages.length);
  }
  function bottom() {
    feed.scrollTop = feed.scrollHeight;
    latest.hidden = true;
    markRead();
  }
  const atEnd = () =>
    feed.scrollHeight - feed.scrollTop - feed.clientHeight < 56;
  feed.onscroll = () => {
    latest.hidden = atEnd();
    if (atEnd()) markRead();
  };
  latest.onclick = bottom;
  type Line = { a: Agent; m: Entry; index: number };
  function lines(): Line[] {
    if (selected)
      return selected.messages.map((m, index) => ({ a: selected!, m, index }));
    return team
      .flatMap((a) =>
        a.messages
          .slice(1)
          .flatMap((m, i) => (m.mirror ? [] : [{ a, m, index: i + 1 }])),
      )
      .sort((x, y) => (x.m.at ?? 0) - (y.m.at ?? 0));
  }
  function sender({ a, m }: Line) {
    if (m.role === "user")
      return selected ? "나" : "나 → " + (m.audience || a.name);
    return m.author || a.name;
  }
  function append(line: Line) {
    const { a, m, index } = line;
    if (m.at && date(m.at) !== day) {
      day = date(m.at);
      node(feed, "div", "day", day);
    }
    const item = node(feed, "article", "entry " + m.role);
    item.dataset.index = String(index);
    if (m.role === "assistant") portrait(item, a);
    const block = node(item, "div", "bubbleBlock");
    const meta = node(block, "div", "meta");
    if (selected || bots) node(meta, "b", "", sender(line));
    else {
      const jump = node(meta, "button", "jumpThread", sender(line));
      jump.title = a.name + " 대화에서 보기";
      jump.onclick = () => select(a, index);
    }
    if (m.kind) node(meta, "span", "kind", m.kind);
    if (m.source) node(meta, "span", "", m.source);
    if (m.at) node(meta, "span", "", clock(m.at));
    node(block, "p", "", m.content);
  }
  function updateBots() {
    topics = collectTopics();
    const visible = topics.filter((t) => !topic || t.question === topic);
    const count = visible.reduce((n, t) => n + t.replies.length, 0);
    const head = $(".identityChat");
    head.replaceChildren();
    const title = node(head, "div", "");
    node(title, "b", "", topic?.audience || "에이전트 대화");
    node(
      title,
      "small",
      "",
      topic
        ? "발언 " + count + "개"
        : "협업 " + topics.length + "건 · 발언 " + count + "개",
    );
    $(".allThreads span").textContent = String(topics.length);
    $(".allThreads").setAttribute("aria-pressed", String(!topic));
    blank.hidden = !!visible.length;
    if (!blank.hidden) {
      const cast = $(".cast");
      cast.replaceChildren();
      team
        .filter((a) => a.placed)
        .slice(0, 3)
        .forEach((a) => portrait(cast, a));
    }
    const follow = !shown || atEnd();
    if (shown !== visible.length + count) {
      const oldTop = feed.scrollTop;
      feed.replaceChildren();
      day = "";
      for (const t of visible) {
        const heading = node(feed, "div", "topicLine");
        node(
          heading,
          "small",
          "",
          date(t.question.at!) + " · " + clock(t.question.at),
        );
        node(heading, "b", "", t.question.content);
        for (const reply of t.replies) {
          day = date(reply.m.at!);
          append(reply);
        }
      }
      shown = visible.length + count;
      if (follow) bottom();
      else {
        feed.scrollTop = oldTop;
        latest.hidden = false;
      }
    }
    mentions.refresh();
    showList();
  }
  const renderLive = liveBar($(".liveBar"), box);
  let previous: Line[] = [];
  function update() {
    if (!root.isConnected) return;
    if (bots) return updateBots();
    const a = selected;
    renderLive(a);
    const head = $(".identityChat");
    head.replaceChildren();
    const total = team.reduce(
      (n, agent) => n + agent.messages.slice(1).filter((m) => !m.mirror).length,
      0,
    );
    $(".allThreads span").textContent = total + "건";
    $(".allThreads").setAttribute("aria-pressed", String(!a));
    root.classList.toggle("combined", !a);
    if (a) {
      portrait(head, a);
      const profile = node(head, "div", "");
      node(profile, "b", "", a.name + " · " + a.role);
      node(
        profile,
        "small",
        "",
        a.department +
          "  /  " +
          (enabled(a.id) ? liveName(a.id) + " 실시간" : label(staff[a.id])) +
          "  /  " +
          (a.placed ? a.status : "미배치"),
      );
      $(".progress").textContent =
        enabled(a.id) && sessions[a.id].running
          ? ""
          : !a.placed
            ? "미배치 팀원의 이전 대화입니다."
            : a.busy
              ? a.name + " · " + a.progress
              : "";
      box.disabled = !a.placed;
      $<HTMLButtonElement>("form button").disabled =
        a.busy || !a.placed || !box.value.trim();
      $<HTMLButtonElement>(".assign").disabled = !a.placed;
      $<HTMLButtonElement>(".locate").disabled = !a.placed;
    } else {
      const profile = node(head, "div", "");
      node(profile, "b", "", "전체 대화");
      node(
        profile,
        "small",
        "",
        total +
          "건 · 작업 중 " +
          team.filter((agent) => agent.busy).length +
          "명",
      );
      mentions.refresh();
      $<HTMLButtonElement>(".assign").disabled = !team.some(
        (agent) => agent.placed,
      );
    }
    const count = a ? a.messages.length : total;
    if (shown !== count) {
      const follow =
        !shown || atEnd() || (a && a.messages.at(-1)?.role === "user");
      const entries = lines();
      // Different teammates may append messages in the same millisecond.
      if (previous.some((line, i) => line.m !== entries[i]?.m)) {
        feed.replaceChildren();
        shown = 0;
        day = "";
      }
      for (; shown < entries.length; shown++) append(entries[shown]);
      previous = entries;
      if (follow) bottom();
      else latest.hidden = false;
    }
    showList();
  }
  function remember() {
    if (!feed.clientHeight) return;
    if (atEnd()) positions.delete(selected);
    else positions.set(selected, feed.scrollTop);
  }
  function select(a: Agent | null, index = -1) {
    remember();
    selected = a;
    previous = [];
    latest.hidden = true;
    shown = 0;
    day = "";
    highlight = index;
    root.classList.remove("listing");
    box.value = a ? drafts.get(a) || "" : "";
    mentions.select(!a);
    feed.replaceChildren();
    update();
    if (index >= 0) {
      const target = $('[data-index="' + index + '"]');
      target.classList.add("found");
      target.scrollIntoView({ block: "center" });
    } else if (!bots && positions.has(a)) {
      feed.scrollTop = positions.get(a)!;
      latest.hidden = atEnd();
    }
  }
  box.oninput = () => {
    if (!selected) return mentions.input();
    drafts.set(selected, box.value);
    $<HTMLButtonElement>("form button").disabled =
      selected.busy || !box.value.trim();
  };
  box.onkeydown = (e) => {
    if (!selected && !e.isComposing && e.keyCode !== 229 && mentions.key(e))
      return;
    if (
      e.key === "Enter" &&
      !e.shiftKey &&
      !e.isComposing &&
      e.keyCode !== 229
    ) {
      e.preventDefault();
      form.requestSubmit();
    }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!selected) {
      if (bots && !$<HTMLButtonElement>("form button").disabled) {
        topic = undefined;
        search.value = "";
        shown = 0;
      }
      mentions.send();
      update();
      bottom();
      box.focus();
      return;
    }
    if (!selected.placed || selected.busy || !box.value.trim()) return;
    selected.send(box.value.trim());
    box.value = "";
    drafts.delete(selected);
    update();
    bottom();
    box.focus();
  };
  search.oninput = () => {
    list.scrollTop = 0;
    showList();
  };
  $(".allThreads").onclick = () => {
    topic = undefined;
    search.value = "";
    list.scrollTop = 0;
    select(null);
  };
  $(".backList").onclick = () => root.classList.add("listing");
  $(".locate").onclick = office;
  if (!bots) $(".assign").onclick = task;
  $(".exportChat").onclick = () => {
    const text = (
      bots
        ? topics
            .filter((t) => !topic || t.question === topic)
            .flatMap((t) => t.replies)
        : lines()
    )
      .map((line) => {
        const { m } = line;
        const when = m.at ? date(m.at) + " " + clock(m.at) : "";
        return (
          [when, sender(line), m.kind, m.source].filter(Boolean).join(" · ") +
          "\n" +
          m.content
        );
      })
      .join("\n\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob(["\uFEFF", text], { type: "text/plain;charset=utf-8" }),
    );
    link.download = bots
      ? "CHZ 오피스-협업 대화.txt"
      : selected
        ? selected.name + "-대화.txt"
        : "CHZ 오피스-전체 대화.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  window.addEventListener("thread-update", update);
  window.addEventListener("live-update", () => {
    if (selected) update();
  });
  return {
    openRoom(room?: string) {
      if (!bots) return;
      topic = room
        ? collectTopics().find((t) => t.question.room === room)?.question
        : undefined;
      search.value = "";
      select(null);
    },
    delegate() {
      if (bots) $<HTMLButtonElement>(".assign").click();
    },
    get current() {
      return selected;
    },
    open(a?: Agent) {
      if (root.isConnected) return;
      document.body.append(root);
      if (bots) {
        root.classList.add("combined");
        select(null);
        return;
      }
      select(
        a ?? (selected === null ? null : (selected ?? ordered()[0] ?? team[0])),
      );
    },
    close() {
      remember();
      root.remove();
    },
  };
}
