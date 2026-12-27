import { initMentions } from "./mentions";
import "./talk.css";
import { team, type Agent } from "../agents/team";
import { label } from "../agents/providers";
import { liveBar } from "./liveBar";
import { enabled } from "../agents/live";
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
export function initTalk(task: () => void, office: () => void) {
  const root = document.createElement("section");
  root.id = "conversation";
  root.innerHTML = `<div class="rail">
 <div class="railHead"><h2>대화</h2><span></span></div>
 <input type="search" placeholder="팀원 또는 메시지 검색" aria-label="팀원 또는 메시지 검색">
 <button class="allThreads" aria-pressed="false"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h14v10H8l-5 4z"/><path d="M10 17h6l5 4V9h-2"/></svg>전체 대화<span></span></button>
 <div class="threads"></div>
 <small class="retention">이 탭에 대화 내역 저장</small>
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
  const mentions = initMentions(root, box);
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
  function showList() {
    const y = list.scrollTop;
    list.replaceChildren();
    const q = search.value.trim().toLowerCase();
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
    if (selected) node(meta, "b", "", sender(line));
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
  const renderLive = liveBar($(".liveBar"), box);
  let previous: Line[] = [];
  function update() {
    if (!root.isConnected) return;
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
          (enabled(a.id) ? "Codex 실시간" : label(staff[a.id])) +
          "  /  " +
          (a.placed ? a.status : "미배치"),
      );
      $(".progress").textContent =
        enabled(a.id) && a.status === "Codex 작업 중"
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
    } else if (positions.has(a)) {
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
    search.value = "";
    list.scrollTop = 0;
    select(null);
  };
  $(".backList").onclick = () => root.classList.add("listing");
  $(".locate").onclick = office;
  $(".assign").onclick = task;
  $(".exportChat").onclick = () => {
    const text = lines()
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
    link.download = selected
      ? selected.name + "-대화.txt"
      : "CHZ 오피스-전체 대화.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  window.addEventListener("thread-update", update);
  window.addEventListener("live-update", () => {
    if(selected) update();
  });
  return {
    get current() {
      return selected;
    },
    open(a?: Agent) {
      if (root.isConnected) return;
      document.body.append(root);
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
