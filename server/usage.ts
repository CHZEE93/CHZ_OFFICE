import type { Usage } from "../src/agents/usage";

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
type Counts = Record<string, number>;
export function claudeUsage(
  data: {
    usage?: Counts;
    modelUsage?: Record<string, { contextWindow?: number }>;
  },
  model?: string,
): Usage | undefined {
  const u = data.usage;
  if (!u || !count(u.input_tokens) || !count(u.output_tokens)) return;
  const cached = u.cache_read_input_tokens || 0;
  const input = u.input_tokens + cached + (u.cache_creation_input_tokens || 0);
  return {
    total: input + u.output_tokens,
    input,
    output: u.output_tokens,
    cached,
    model: model || Object.keys(data.modelUsage ?? {})[0],
  };
}
export function codexUsage(
  u: { total: Counts; last?: Counts; modelContextWindow?: number },
  previous?: Counts,
): Usage | undefined {
  if (!count(u?.total?.totalTokens)) return;
  const delta = (key: string) =>
    Math.max(0, u.total[key] - (previous?.[key] ?? 0));
  return {
    total: delta("totalTokens"),
    input: delta("inputTokens"),
    output: delta("outputTokens"),
    cached: delta("cachedInputTokens"),
    context: u.last?.totalTokens,
    window: u.modelContextWindow,
  };
}
export function limits(data: { primary?: Counts; secondary?: Counts }) {
  return [data?.primary, data?.secondary].flatMap((w) =>
    w && Number.isFinite(w.usedPercent)
      ? [
          {
            used: w.usedPercent,
            minutes: w.windowDurationMins,
            reset: w.resetsAt,
          },
        ]
      : [],
  );
}
