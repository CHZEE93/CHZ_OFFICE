import { staff, departments } from "../src/staff";
import type { IncomingMessage, ServerResponse } from "node:http";
export function chat(env: Record<string, string>) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader("Content-Type", "application/json");
    const send = (value: object) => res.end(JSON.stringify(value));
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      (req.headers.origin &&
        req.headers.origin !== "http://" + req.headers.host)
    ) {
      res.statusCode = 403;
      return send({});
    }
    if (!env.OPENAI_API_KEY) return send({ mock: true });
    try {
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 24000) throw Error();
      }
      const { id, messages, member = staff[id] } = JSON.parse(body);
      if (
        !Number.isInteger(id) ||
        !staff[id] ||
        !member ||
        ![0, 1, 2].includes(member.dept) ||
        typeof member.name !== "string" ||
        member.name.length > 10 ||
        typeof member.role !== "string" ||
        member.role.length > 24
      )
        throw Error();
      const role =
        member &&
        departments[member.dept] + " " + member.role + " " + member.name;
      if (!role || !Array.isArray(messages)) throw Error();
      const response = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          signal: AbortSignal.timeout(25000),
          headers: {
            Authorization: "Bearer " + env.OPENAI_API_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: env.OPENAI_MODEL || "gpt-4o-mini",
            max_completion_tokens: 650,
            messages: [
              {
                role: "system",
                content:
                  role +
                  " 담당 동료야. 친근한 한국어 존댓말로 간결히 답해. 실제 웹 검색이나 파일 실행은 할 수 없어.",
              },
              ...messages.slice(-6).map((m) => ({
                role: m.role === "assistant" ? "assistant" : "user",
                content: String(m.content).slice(0, 1200),
              })),
            ],
          }),
        },
      );
      const data = await response.json();
      send({
        tokens: data.usage?.total_tokens,
        answer: data.choices[0].message.content.trim(),
      });
    } catch {
      send({ failed: true });
    }
  };
}
