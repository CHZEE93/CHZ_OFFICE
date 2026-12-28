import { connections } from "./connections";
import { validConnection } from "../agents/providers";
import "./manager.css";
import {
  ranks,
  staff,
  defaults,
  departments,
  persist,
  type Member,
} from "../staff";
import { team, syncTeam } from "../agents/team";
import { log } from "../agents/records";
import { Actor, sprite } from "../world/actors";
import { species, animal } from "../world/animals";

const positions = ["앞줄", "뒤 왼쪽", "뒤 오른쪽"];
export function portrait(avatar: number, size: number, profile?: Member) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * 2;
  canvas.style.width = size + "px";
  const c = canvas.getContext("2d")!;
  c.translate(size, size * 1.95);
  c.scale(size / 21, size / 21);
  sprite(c, new Actor(0, 0, 0), 1, avatar, profile);
  return canvas;
}
export function initManager(
  stop: () => void,
  reserved: (id: number) => string,
  updated: () => void,
) {
  const dialog = document.createElement("dialog");
  dialog.id = "manager";
  dialog.setAttribute("aria-labelledby", "manageTitle");
  dialog.innerHTML = `<div class="mgrHead"><h2 id="manageTitle">팀원 관리</h2><small></small><button aria-label="관리 닫기">×</button></div>
 <div class="mgrBody"><div class="plan"><h3>팀별 배치</h3><div class="groups"></div><div class="bench"></div>
 <p>인원을 줄이면 뒷자리부터 미배치로 이동합니다. 늘리면 미배치 팀원을 빈자리에 배치합니다.</p></div>
 <div class="settings"><div class="profileTabs"><button id="profileTab" aria-pressed="true">팀원 프로필</button><button id="aiTab" aria-pressed="false">AI 설정</button></div><div class="edit">
 <div class="identity"><div id="portrait"></div><div><label>이름<input maxlength="10" autocomplete="off"></label><label>직무<input maxlength="24" autocomplete="off"></label></div></div>
 <label>소속 팀 · 좌석<select></select></label>
 <div id="rankControls" role="group" aria-label="직급"></div><small id="reportsTo"></small>
 <small id="moveNote">사용 중인 좌석을 선택하면 두 자리를 맞바꿉니다.</small>
 <div class="wardrobe"><label>의상 색<input type="color" aria-label="의상 색"></label><label><input type="checkbox"> 안경</label><label><input type="checkbox"> 넥타이</label><button>기본 의상</button></div><h3>캐릭터</h3><div class="picker"></div></div><div class="aiSettings" hidden></div></div></div>
 <div class="mgrFoot"><button id="resetTeam">기본값 복원</button><span role="status"></span><button id="discard">취소</button><button id="applyTeam" class="primary">변경 저장</button></div>`;
  document.body.append(dialog);
  const $ = <T extends HTMLElement = HTMLElement>(q: string) =>
    dialog.querySelector<T>(q)!;
  const [name, role] = dialog.querySelectorAll("input"),
    seat = $<HTMLSelectElement>(".edit select"),
    notice = $("[role=status]");
  const ai = connections($(".aiSettings"));
  function tab(connected: boolean) {
    $(".edit").hidden = connected;
    $(".aiSettings").hidden = !connected;
    $("#profileTab").setAttribute("aria-pressed", String(!connected));
    $("#aiTab").setAttribute("aria-pressed", String(connected));
    if (connected) ai.open();
  }
  $("#aiTab").onclick = () => tab(true);
  $("#profileTab").onclick = () => tab(false);
  dialog.onclose = () => {
    ai.reset();
    tab(false);
  };
  let list: Member[] = [],
    id = 0;
  const members = (dept: number) =>
    list.filter((m) => m.dept === dept).sort((a, b) => a.seat - b.seat);
  const at = (dept: number, pos: number) =>
    list.find((m) => m.dept === dept && m.seat === pos);
  function move(m: Member, dept: number, pos: number) {
    const other = dept < 0 ? undefined : at(dept, pos);
    const previous = m.dept;
    if (other) {
      other.dept = previous;
      other.seat = m.seat;
    }
    m.dept = dept;
    m.seat = pos;
    for (const p of [m, other]) {
      if (
        p?.rank === "팀장" &&
        (p.dept < 0 ||
          list.some((x) => x !== p && x.dept === p.dept && x.rank === "팀장"))
      )
        p.rank = "팀원";
    }
    notice.textContent = other ? other.name + " 님과 자리 교환" : "배치 변경됨";
  }
  function resize(dept: number, n: number) {
    while (members(dept).length > n) move(members(dept).at(-1)!, -1, -1);
    while (members(dept).length < n) {
      const next = members(-1)[0];
      if (!next) break;
      move(
        next,
        dept,
        positions.findIndex((_, i) => !at(dept, i)),
      );
    }
    render();
  }
  function tile(m: Member) {
    const index = list.indexOf(m);
    const btn = document.createElement("button");
    btn.dataset.member = String(index);
    btn.setAttribute("aria-pressed", String(index === id));
    btn.append(portrait(m.avatar, 43, m));
    const text = document.createElement("b");
    text.textContent = m.name || "이름 입력";
    btn.append(text);
    const sub = document.createElement("small");
    sub.textContent = team[index].busy
      ? "작업 중"
      : reserved(index) ||
        (m.dept < 0 ? "미배치" : m.rank + " · " + positions[m.seat]);
    btn.append(sub);
    btn.onclick = () => {
      id = index;
      notice.textContent = "";
      render();
      if (innerWidth < 700) $(".settings").scrollIntoView({ block: "nearest" });
    };
    return btn;
  }
  function layout() {
    const bench = members(-1);
    $(".mgrHead small").textContent =
      "배치 " +
      (list.length - bench.length) +
      "명 / 전체 " +
      list.length +
      "명";
    const groups = $(".groups");
    groups.replaceChildren();
    departments.forEach((title, dept) => {
      const card = document.createElement("div");
      const head = document.createElement("div");
      head.className = "deptHead";
      const count = document.createElement("select");
      count.ariaLabel = title + " 인원";
      const current = members(dept);
      for (let i = 0; i <= 3; i++) {
        const opt = new Option(i + "명", String(i));
        opt.disabled = i > current.length + bench.length;
        count.add(opt);
      }
      count.value = String(current.length);
      count.onchange = () => resize(dept, +count.value);
      head.append(title, count);
      card.append(head);
      positions.forEach((label, i) => {
        const m = at(dept, i);
        if (m) card.append(tile(m));
        else {
          const add = document.createElement("button");
          add.textContent = "＋ " + label;
          add.disabled = !bench.length;
          add.onclick = () => {
            const next = bench[0];
            id = list.indexOf(next);
            move(next, dept, i);
            render();
          };
          card.append(add);
        }
      });
      groups.append(card);
    });
    const pool = $(".bench");
    pool.replaceChildren();
    const heading = document.createElement("h3");
    heading.textContent = "미배치 " + bench.length + "명";
    pool.append(heading, ...bench.map(tile));
    if (!bench.length) pool.append("모든 팀원이 배치되어 있습니다.");
  }
  function render() {
    layout();
    const m = list[id];
    ai.select(id, m);
    name.value = m.name;
    role.value = m.role;
    const [color, glasses, tie] =
      dialog.querySelectorAll<HTMLInputElement>(".wardrobe input");
    const look = animal(-1, m.avatar, m);
    color.value = look.shirt;
    glasses.checked = look.glasses;
    tie.checked = look.tie;
    color.onchange = () => {
      m.uniform = color.value;
      render();
    };
    glasses.onchange = () => {
      m.glasses = glasses.checked;
      render();
    };
    tie.onchange = () => {
      m.tie = tie.checked;
      render();
    };
    $(".wardrobe button").onclick = () => {
      delete m.uniform;
      delete m.glasses;
      delete m.tie;
      render();
    };
    $("#portrait").replaceChildren(portrait(m.avatar, 82, m));
    seat.replaceChildren(new Option("미배치", "-1:-1"));
    departments.forEach((dept, d) => {
      const group = document.createElement("optgroup");
      group.label = dept;
      positions.forEach((label, i) => {
        const other = at(d, i);
        group.append(
          new Option(
            dept +
              " · " +
              label +
              (other === m ? "" : other ? " ↔ " + other.name : " (빈자리)"),
            d + ":" + i,
          ),
        );
      });
      seat.append(group);
    });
    seat.value = m.dept + ":" + m.seat;
    const controls = $("#rankControls");
    controls.replaceChildren("직급");
    for (const rank of ranks) {
      const btn = document.createElement("button");
      btn.textContent = rank;
      btn.disabled = m.dept < 0 && rank === "팀장";
      btn.setAttribute("aria-pressed", String(m.rank === rank));
      btn.onclick = () => {
        const previous = list.find(
          (x) => x !== m && x.dept === m.dept && x.rank === "팀장",
        );
        if (rank === "팀장" && previous) {
          previous.rank = "팀원";
          notice.textContent =
            previous.name + " → 팀원 · " + m.name + " → 팀장";
        } else notice.textContent = "직급 변경 · " + rank;
        m.rank = rank;
        render();
      };
      controls.append(btn);
    }
    const lead = list.find((x) => x.dept === m.dept && x.rank === "팀장");
    $("#reportsTo").textContent =
      m.dept < 0
        ? "미배치"
        : m.rank === "팀장"
          ? "대표에게 보고 · 업무 위임 가능"
          : lead
            ? lead.name + " 팀장에게 보고"
            : "팀장 공석 · 대표에게 보고";
    const picker = $(".picker");
    picker.replaceChildren();
    species.forEach((s, i) => {
      const btn = document.createElement("button");
      btn.append(portrait(i, 40), s);
      btn.setAttribute("aria-pressed", String(m.avatar === i));
      btn.onclick = () => {
        m.avatar = i;
        render();
      };
      picker.append(btn);
    });
  }
  name.oninput = () => {
    list[id].name = name.value;
    ai.select(id, list[id]);
    layout();
  };
  role.oninput = () => {
    list[id].role = role.value;
    ai.select(id, list[id]);
  };
  seat.onchange = () => {
    const [d, i] = seat.value.split(":").map(Number);
    move(list[id], d, i);
    render();
  };
  function openManager(memberId?: number) {
    stop();
    list = structuredClone(staff);
    id =
      memberId ??
      team.find(
        (a) =>
          a.department ===
          document.querySelector(".filters [aria-pressed=true]")?.textContent,
      )?.id ??
      0;
    notice.textContent = "";
    render();
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  document.querySelector<HTMLButtonElement>("#manage")!.onclick = () =>
    openManager();
  $(".mgrHead button").onclick = $("#discard").onclick = () => dialog.close();
  $("#resetTeam").onclick = () => {
    list = defaults.map((m, i) => ({
      ...m,
      engine: list[i].engine,
      model: list[i].model,
      effort: list[i].effort,
    }));
    notice.textContent = "저장하면 기본 배치로 복원됩니다.";
    render();
  };
  $("#applyTeam").onclick = async () => {
    const names = new Set<string>();
    for (const [i, m] of list.entries()) {
      m.name = m.name.trim();
      m.role = m.role.trim();
      const issue = !validConnection(m)
        ? "모델 ID 형식을 확인하세요."
        : !m.name || !m.role
          ? "이름과 직무를 입력하세요."
          : names.has(m.name)
            ? "다른 이름을 입력하세요."
            : team[i].busy &&
                (ai.dirty(i) || JSON.stringify(m) !== JSON.stringify(staff[i]))
              ? "작업 완료 후 변경하세요."
              : reserved(i) && m.dept < 0
                ? "대기·예약 업무를 먼저 처리하거나 취소하세요."
                : "";
      if (issue) {
        id = i;
        render();
        notice.textContent = staff[i].name + " · " + issue;
        return;
      }
      names.add(m.name);
    }
    if (list.some((_, i) => ai.dirty(i))) {
      dialog.inert = true;
      dialog.oncancel = (e) => e.preventDefault();
      try {
        await ai.save();
      } catch {
        notice.textContent =
          "soul.md 저장 실패 · 빈 내용이나 외부 변경을 확인하세요.";
        return;
      } finally {
        dialog.inert = false;
        dialog.oncancel = null;
      }
    }
    const previous = structuredClone(staff);
    try {
      persist(list);
    } catch {
      notice.textContent = "저장 실패 · 브라우저 저장 공간을 확인하세요.";
      return;
    }
    syncTeam(previous);
    log(
      "오피스",
      "팀원 설정 저장 · " + team.filter((a) => a.placed).length + "명 배치",
    );
    updated();
    dialog.close();
  };
  return openManager;
}
