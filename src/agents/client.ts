import {api} from "../project";
import { staff } from "../staff";
export type Message = { role: "assistant" | "user"; content: string };
export async function reply(
  id: number,
  messages: Message[],
  file?: string,
  example?: string,
) {
  let failed = false;
  const explicit = !!file || !["auto", "mock"].includes(staff[id].engine);
  const failure = (content: string) => ({
    error: true,
    content,
    source: "실행 실패",
    tokens: null,
  });
  try {
    const res = await api("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        file,
        member: staff[id],
        messages: messages
          .slice(-6)
          .map((m) => ({ ...m, content: m.content.slice(0, 12000) })),
      }),
      signal: AbortSignal.timeout(file ? 240000 : 140000),
    });
    const data = await res.json();
    if (data.answer && (!file || data.code))
      return {
        content: String(data.answer),
        code: data.code,
        usage: data.usage as import("./usage").Usage | undefined,
        source: String(data.source || "OpenAI"),
        tokens: typeof data.tokens === "number" ? data.tokens : null,
      };
    if (explicit) return failure(data.error || "연결을 확인하세요.");
    failed = !data.mock;
  } catch {
    if (explicit)
      return failure("서버 연결이 끊겼거나 실행 시간이 초과되었습니다.");
    failed = true;
  }
  if (example)
    return {
      content: example,
      tokens: null,
      source: failed ? "연결 오류 · 모의 응답" : "모의 응답",
    };
  const q = messages.at(-1)!.content;
  const topic = "“" + q.slice(0, 32) + (q.length > 32 ? "…" : "") + "”";
  let content = [
    topic +
      " 조사는 먼저 핵심 질문을 한 문장으로 정리해 볼게요. 공식 자료와 실제 사용 사례를 나란히 놓고, 발행일과 출처가 다른 주장은 따로 표시해 보세요. 어떤 기준으로 비교할까요?",
    topic +
      "에 대해 작은 실험부터 해볼까요? 대상 사용자 한 명을 정하고, 가장 자주 겪는 불편 한 가지를 골라 보세요. 그 불편을 줄이는 아이디어를 세 가지로 좁혀 볼게요.",
    topic +
      " 작업을 입력, 처리, 결과 표시로 나눠 볼게요. 먼저 정상 입력 한 건으로 전체 흐름을 연결하고, 빈 입력과 실패 시 재시도도 테스트해 보세요. 사용 중인 언어나 프레임워크가 있나요?",
  ][staff[id].dept];
  if (/^(안녕|반가|하이|hello)/i.test(q))
    content = [
      "안녕하세요! 조사할 주제나 비교할 대상을 알려 주세요.",
      "반가워요! 오늘 구상 중인 아이디어가 있나요?",
      "안녕하세요! 만들고 싶은 기능이나 막힌 코드를 알려 주세요.",
    ][staff[id].dept];
  if (q.startsWith("작성한 결과물") || q.startsWith("수정 사항")) {
    const task = messages[0].content.replace(
      "작성한 결과물만 제출하세요. ",
      "",
    );
    content =
      task +
      "\n\n" +
      [
        "조사 계획\n1. 비교 대상과 기간을 확정합니다.\n2. 공식 발표와 고객 사례에서 근거를 수집합니다.\n3. 비용, 효용, 한계를 표로 비교합니다.\n\n검증할 항목은 자료의 발행일과 표본 규모입니다.",
        "기획 초안\n목표  |  첫 사용자가 핵심 기능을 한 번 완료하도록 돕기\n구성  |  문제 제시 → 사용 예시 → 행동 유도\n검증  |  첫 주의 완료율과 이탈 지점 비교",
        "개발 체크리스트\n□ 입력 형식과 오류 조건 정의\n□ 최소 기능을 구현하고 샘플 데이터로 확인\n□ 빈 입력, 중복 요청, 네트워크 오류 테스트\n□ 변경 전후 결과 비교",
      ][staff[id].dept];
    if (messages.length > 1)
      content +=
        "\n\n수정 검토 항목\n" +
        q.replace("수정 사항을 반영해 다시 작성하세요. ", "");
  }
  if (id >= 3)
    content = staff[id].role + " " + staff[id].name + " · " + content;
  return {
    content,
    tokens: null,
    source: failed ? "연결 오류 · 모의 응답" : "모의 응답",
  };
}
