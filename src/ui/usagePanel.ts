import { measurements, records } from "../agents/records";
import { team } from "../agents/team";
import type { Usage } from "../agents/usage";
import "./usagePanel.css";

let days = 1;
function element(parent: HTMLElement, tag: string, text: string, cls = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  parent.append(el);
  return el;
}
const fmt = (n: number) => n.toLocaleString("ko-KR");
export function usagePanel(parent: HTMLElement, refresh: () => void) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() + 1 - days);
  const since = days ? start.getTime() : 0;
  const results = records.filter((r) => r.at >= since);
  const data = [
    ...measurements.filter((m) => m.at >= since),
    ...results.flatMap((r) =>
      r.tokens == null
        ? []
        : [
            {
              agent: r.agent,
              source: r.source,
              at: r.at,
              usage: r.usage ?? ({ total: r.tokens } as Usage),
            },
          ],
    ),
  ].sort((a, b) => b.at - a.at);
  const panel = element(parent, "section", "", "usagePanel");
  const head = element(panel, "div", "", "usageHead");
  element(head, "h3", "팀원별 AI 사용량");
  const range = document.createElement("select");
  range.ariaLabel = "사용량 기간";
  for (const [n, label] of [
    [1, "오늘"],
    [7, "최근 7일"],
    [30, "최근 30일"],
    [0, "전체 기간"],
  ] as const)
    range.add(new Option(label, String(n), false, n === days));
  head.append(range);
  range.onchange = () => {
    days = Number(range.value);
    refresh();
  };
  const total = data.reduce((n, d) => n + d.usage.total, 0);
  element(
    panel,
    "strong",
    data.length
      ? fmt(total) + " 토큰 · 측정 " + data.length + "건"
      : "아직 측정된 토큰이 없습니다.",
  );
  element(
    panel,
    "small",
    "CHZ_OFFICE · 입력에 캐시 포함 · 모의 응답과 사용량 미제공 요청은 합계에서 제외",
  );
  const latest = measurements
    .filter((m) => m.usage.limits?.length)
    .sort((a, b) => b.at - a.at)[0];
  if (latest) {
    const info = element(panel, "div", "", "quota");
    element(
      info,
      "small",
      "Codex 계정 한도 · " +
        new Date(latest.at).toLocaleString("ko-KR") +
        " 기준",
    );
    for (const w of latest.usage.limits ?? []) {
      const reset = w.reset ? w.reset * 1000 : null;
      const period = w.minutes
        ? w.minutes % 60
          ? w.minutes + "분"
          : w.minutes / 60 + "시간"
        : "계정";
      const expired = reset && reset <= Date.now();
      element(
        info,
        "span",
        period +
          " · " +
          (expired ? "갱신 시각 경과" : Math.max(0, 100 - w.used) + "% 남음") +
          (reset && !expired
            ? " · " + new Date(reset).toLocaleString("ko-KR") + " 갱신"
            : ""),
        !expired && w.used >= 80 ? "warn" : "",
      );
    }
  }
  for (const a of team) {
    const rows = data.filter((d) => d.agent === a.id);
    const answers = results.filter((r) => r.agent === a.id);
    const tokens = rows.reduce((n, d) => n + d.usage.total, 0);
    const card = element(panel, "div", "", "usageMember");
    const title = element(card, "div", "", "usageHead");
    element(title, "strong", a.name + " · " + a.department);
    element(
      title,
      "strong",
      rows.length ? fmt(tokens) + " 토큰" : "측정값 없음",
    );
    const meter = element(card, "div", "", "meter");
    element(meter, "div", "").style.width =
      (total ? (tokens / total) * 100 : 0) + "%";
    element(
      card,
      "small",
      "응답 " +
        answers.length +
        "건 · 모의 응답 " +
        answers.filter((r) => r.source.includes("모의 응답")).length +
        "건 · 사용량 측정 " +
        rows.length +
        "건",
    );
    const models = new Map<string, typeof rows>();
    for (const r of rows) {
      const name = r.usage.model || r.source;
      const group = models.get(name) ?? [];
      group.push(r);
      models.set(name, group);
    }
    for (const [model, group] of models) {
      const sum = (
        key: keyof Pick<Usage, "input" | "output" | "cached" | "total">,
      ) =>
        group.every((r) => r.usage[key] != null)
          ? fmt(group.reduce((n, r) => n + r.usage[key]!, 0))
          : "—";
      element(
        card,
        "div",
        model + " · " + sum("total") + " 토큰",
        "modelUsage",
      );
      element(
        card,
        "small",
        "입력 " +
          sum("input") +
          " (캐시 읽기 " +
          sum("cached") +
          ") · 출력 " +
          sum("output"),
      );
      const last = group[0].usage;
      if (last.window && last.context != null) {
        const pct = (100 * last.context) / last.window;
        element(
          card,
          "small",
          "최근 문맥 " +
            fmt(last.context) +
            " / " +
            fmt(last.window) +
            " · " +
            pct.toFixed(1) +
            "%",
          pct >= 80 ? "warn" : "",
        );
      }
    }
  }
  if (data.length) {
    const dates = new Map<string, number>();
    for (const row of data) {
      const key = new Date(row.at).toLocaleDateString("ko-KR");
      dates.set(key, (dates.get(key) ?? 0) + row.usage.total);
    }
    const detail = element(panel, "details", "");
    element(detail, "summary", "일별 합계");
    for (const [date, n] of dates)
      element(detail, "div", date + "　" + fmt(n) + " 토큰");
  }
}
