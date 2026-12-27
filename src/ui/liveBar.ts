import { enabled, sessions, stopLive, toggleLive } from "../agents/live";
import type { Agent } from "../agents/team";

export function liveBar(
  root: HTMLElement,
  input: HTMLInputElement | HTMLTextAreaElement,
) {
  root.innerHTML =
    '<div><button class="liveToggle">Codex 실시간</button><button class="liveEdit" aria-pressed="false">워크트리 수정</button><button class="liveSample">예시 입력</button><button class="liveStop">작업 중단</button></div><small></small>';
  const [toggle, edit, sample, stop] = root.querySelectorAll("button");
  edit.onclick = () => {
    if (!agent || agent.busy) return;
    const live = sessions[agent.id];
    live.develop = !live.develop;
    window.dispatchEvent(new Event("live-update"));
  };
  toggle.onclick = () => {
    if (agent) toggleLive(agent.id);
  };
  sample.onclick = () => {
    input.value =
      agent && sessions[agent.id].develop
        ? "src/staff.ts에서 팀원 기본 설정의 역할을 설명하는 주석을 추가하고 타입 검사를 실행해 줘."
        : "src/staff.ts를 읽고 개발팀 직원의 이름과 직무를 간단히 정리해 줘.";
    input.dispatchEvent(new Event("input"));
    input.focus();
  };
  stop.onclick = () => {
    if (agent) stopLive(agent.id);
  };
  let agent: Agent | null | undefined;
  function render(a: Agent | null | undefined) {
    agent = a;
    root.hidden = !a?.placed;
    if (root.hidden || !a) return;
    const on = enabled(a.id),
      live = sessions[a.id];
    toggle.setAttribute("aria-pressed", String(on));
    toggle.textContent = on ? "● Codex 실시간 켜짐" : "○ Codex 실시간 켜기";
    toggle.disabled = a.busy;
    edit.hidden = !on || a.busy;
    edit.setAttribute("aria-pressed", String(live.develop));
    edit.textContent = live.develop ? "✓ 워크트리 수정" : "워크트리 수정";
    sample.hidden = !on || a.busy || !!input.value;
    stop.hidden = !live.running;
    stop.disabled = live.stopping;
    stop.textContent = live.stopping ? "중단 중…" : "작업 중단";
    root.querySelector("small")!.textContent =
      on && live.develop
        ? "다음 요청만 전용 브랜치의 파일을 수정합니다. 타입 검사 후 대표실에 제출합니다."
        : on
          ? [
              live.model,
              live.detail || "개인 대화 · 소스 읽기 전용 · Codex 사용량 발생",
            ]
              .filter(Boolean)
              .join(" · ")
          : "";
  }
  window.addEventListener("live-update", () => render(agent));
  input.addEventListener("input", () => render(agent));
  return render;
}
