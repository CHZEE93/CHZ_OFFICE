import { team } from "../agents/team";
import {
  dispatch,
  recipients,
  session,
  stopCollaboration,
} from "../agents/collaboration";
export function initMentions(
  root: HTMLElement,
  box: HTMLTextAreaElement,
  bots = false,
) {
  const form = box.form!;
  const submit = form.querySelector("button")!;
  const menu = document.createElement("div");
  menu.className = "mentionMenu";
  menu.hidden = true;
  const controls = document.createElement("div");
  controls.className = "roomControls";
  controls.innerHTML =
    '<button type="button" aria-label="팀원 호출">@ 호출</button><span aria-live="polite"></span><button type="button" hidden>다음 호출 중지</button>';
  form.before(menu, controls);
  const [trigger, stop] = controls.querySelectorAll("button");
  stop.onclick = stopCollaboration;
  const hint = controls.querySelector("span")!;
  let draft = "",
    highlight = 0;
  function refresh() {
    const { people, body, error } = recipients(box.value);
    const names = people.map((a) => a.name).join(" · ");
    const multi = people.length > 1;
    hint.textContent =
      error ||
      (multi
        ? names +
          " · " +
          people[0].name +
          " 진행 · 답변 공유 · 최대 " +
          (people.length + 1) +
          "회"
        : names + "에게 전송 · 여러 명을 @로 부르면 협업");
    if (!box.value && session)
      hint.textContent =
        "참여자끼리 답변을 공유하고 최종안을 대표실에 제출합니다.";
    if (!menu.hidden) hint.textContent = "목록에서 팀원을 선택하세요.";
    hint.classList.toggle("invalid", !!error && !!box.value && menu.hidden);
    if (bots && !multi && !session && (!error || !body))
      hint.textContent = "@로 두 명 이상을 초대하세요. 첫 팀원이 진행합니다.";
    submit.disabled = !!error || !body || (bots && !multi);
    submit.textContent = multi || bots ? "협업 시작" : "전송 ↑";
    stop.hidden = !session;
    stop.disabled = !!session?.stopped;
    root.querySelector(".progress")!.textContent = session?.status || "";
  }
  function hide() {
    menu.hidden = true;
    menu.replaceChildren();
    highlight = 0;
  }
  function popup() {
    hide();
    const end = box.selectionStart;
    const match = box.value.slice(0, end).match(/(?:^|[\s,，])@([^@\s,，]*)$/u);
    if (!match) return;
    const query = match[1];
    const choices = [
      ...team
        .filter((a) => a.placed)
        .map((a) => ({
          name: a.name,
          info: a.role + (a.busy ? " · 작업 중" : ""),
        })),
      { name: "전체", info: "배치된 모든 팀원" },
    ].filter((a) => a.name.toLowerCase().startsWith(query.toLowerCase()));
    for (const choice of choices) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "@" + choice.name;
      const info = document.createElement("small");
      info.textContent = choice.info;
      button.append(info);
      button.onmousedown = (e) => e.preventDefault();
      button.onclick = () => {
        const start = end - query.length;
        if (
          box.value.length - query.length + choice.name.length + 1 >
          box.maxLength
        )
          return;
        box.setRangeText(choice.name + " ", start, end, "end");
        box.focus();
        draft = box.value;
        hide();
        refresh();
      };
      menu.append(button);
    }
    menu.hidden = !choices.length;
    menu.firstElementChild?.classList.add("active");
    menu.scrollTop = 0;
  }
  trigger.onclick = () => {
    const left = box.value.slice(0, box.selectionStart);
    const add = left && !/\s$/.test(left) ? " @" : "@";
    if (box.value.length + add.length > box.maxLength) return;
    box.setRangeText(add, box.selectionStart, box.selectionEnd, "end");
    box.focus();
    draft = box.value;
    popup();
    refresh();
  };
  box.addEventListener("click", () => {
    if (root.classList.contains("combined")) popup();
  });
  box.addEventListener("blur", () =>
    window.setTimeout(() => {
      if (
        !menu.contains(document.activeElement) &&
        document.activeElement !== box &&
        root.classList.contains("combined")
      ) {
        hide();
        refresh();
      }
    }, 120),
  );
  return {
    refresh,
    select(combined: boolean) {
      hide();
      box.placeholder = bots
        ? "@팀원 @팀원 함께 논의할 주제를 입력하세요"
        : combined
          ? "@팀원 이름을 입력하거나 메시지를 보내세요"
          : "메시지를 입력하세요";
      submit.textContent = "전송 ↑";
      if (combined) {
        box.disabled = false;
        box.value = draft;
        refresh();
      }
    },
    input() {
      draft = box.value;
      popup();
      refresh();
    },
    key(e: KeyboardEvent) {
      if (menu.hidden) return false;
      if (e.key === "Escape") {
        hide();
        refresh();
        e.preventDefault();
        return true;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        menu.children[highlight].classList.remove("active");
        highlight =
          (highlight +
            (e.key === "ArrowDown" ? 1 : -1) +
            menu.childElementCount) %
          menu.childElementCount;
        const current = menu.children[highlight];
        current.classList.add("active");
        current.scrollIntoView({ block: "nearest" });
        return true;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        (menu.children[highlight] as HTMLButtonElement).click();
        return true;
      }
      return false;
    },
    send() {
      refresh();
      if (submit.disabled) return;
      const text = box.value.trim();
      draft = box.value = "";
      hide();
      void dispatch(text);
      refresh();
    },
  };
}
