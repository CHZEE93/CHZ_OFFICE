import { setTimeout as delay } from "node:timers/promises";
import {
  mkdirSync,
  writeFileSync,
  existsSync,
  readFileSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { defaults } from "../src/staff";
const principles = [
  "조사 질문을 분명히 하고 사실과 추론을 구분합니다. 확인하지 않은 출처를 만들지 않습니다.",
  "사용자의 문제와 목표를 먼저 정의하고 가장 작은 실험과 성공 기준을 제안합니다.",
  "작동하는 최소 구현과 예외 처리, 검증 순서를 설명합니다.",
  "지표의 분모와 표본 범위를 확인하고 가정과 수치를 분리합니다.",
  "같은 기준으로 대안을 비교하고 시점에 따라 바뀌는 정보는 표시합니다.",
  "독자와 채널에 맞춰 핵심 문장과 실제 콘텐츠 예시를 작성합니다.",
  "사용자 여정과 접근성, 빈 화면과 오류 상황을 함께 검토합니다.",
  "데이터 경계와 인터페이스를 먼저 정의하고 장애 복구 방안을 덧붙입니다.",
  "재현 절차, 기대 결과와 경계값을 명시하고 위험순으로 테스트를 정리합니다.",
];
export function souls(root = ".office") {
  const files = defaults.map((_, id) => {
    const folder = join(root, String(id + 1).padStart(2, "0"));
    const path = join(folder, "soul.md");
    mkdirSync(folder, { recursive: true });
    if (!existsSync(path))
      writeFileSync(path, "# 업무 원칙\n\n" + principles[id] + "\n", {
        flag: "wx",
      });
    return path;
  });
  function read(id: number) {
    const text = readFileSync(files[id], "utf8");
    if (text.length > 4000) throw Error();
    return text;
  }
  async function update(
    changes: { id: number; before: string; text: string }[],
  ) {
    if (
      !Array.isArray(changes) ||
      changes.length > files.length ||
      changes.some(
        ({ id, before, text }) =>
          !Number.isInteger(id) ||
          !files[id] ||
          typeof text !== "string" ||
          text.length > 4000 ||
          !text.trim() ||
          read(id) !== before,
      )
    )
      throw Error();
    for (const { id, text, before } of changes) {
      const tmp = files[id] + "." + randomUUID();
      writeFileSync(tmp, text, { flag: "wx" });
      try {
        // Windows file watchers can briefly hold a handle during replacement.
        for (let attempt = 0; ; attempt++) {
          if (read(id) !== before) throw Error();
          try {
            renameSync(tmp, files[id]);
            break;
          } catch (error) {
            if (
              attempt >= 5 ||
              !["EBUSY", "EPERM", "EACCES"].includes(
                (error as NodeJS.ErrnoException).code ?? "",
              )
            )
              throw error;
            await delay(25 * 2 ** attempt);
          }
        }
      } finally {
        if (existsSync(tmp)) unlinkSync(tmp);
      }
    }
  }
  return { read, update, all: () => files.map((_, i) => read(i)) };
}
