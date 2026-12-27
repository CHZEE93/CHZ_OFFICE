import type { Usage } from "../src/agents/usage";
import { delegations } from "./delegation";
import { targets, codeJob, testJob, JobError } from "./worktree";
import { invoke, probe } from "./cli";
import { LiveSession } from "./liveCodex";
import { souls } from "./souls";
import { validConnection, label } from "../src/agents/providers";
import { staff, departments } from "../src/staff";
import type { IncomingMessage, ServerResponse } from "node:http";
export function chat(env: Record<string, string>) {
  const profiles = souls();
  const running = new Set<number>();
  const delegate = delegations(running, (id) => profiles.read(id));
  const sessions = new Map<string, LiveSession>();
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    const send = (value: object, status = 200) => {
      res.statusCode = status;
      res.end(JSON.stringify(value));
    };
    const host = req.headers.host || "";
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      !["::1", "127.0.0.1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress || "",
      ) ||
      !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
      req.headers.origin !== "http://" + host
    )
      return send({}, 403);
    try {
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 180000) throw Error();
      }
      const data = JSON.parse(body);
      if (req.url === "/delegation") return delegate(data, send);
      if (req.url === "/live") {
        const { id, token, request, action, member, text } = data;
        if (
          !Number.isInteger(id) ||
          !staff[id] ||
          !["start", "status", "stop", "approve", "deny"].includes(action)
        )
          return send({ error: "잘못된 팀원 또는 작업입니다." }, 400);
        const development = data.development === true;
        const key = id + (development ? ":development" : ":chat");
        let live = sessions.get(key);
        if (typeof token !== "string" || !/^[a-f0-9-]{36}$/.test(token))
          return send({}, 400);
        if (action === "start") {
          if (
            typeof request !== "string" ||
            !/^[a-f0-9-]{36}$/.test(request) ||
            typeof text !== "string" ||
            !text.trim() ||
            text.length > 800 ||
            !validConnection(member) ||
            (member.engine !== "codex" && member.engine !== "claude") ||
            typeof member.name !== "string" ||
            member.name.length > 10 ||
            typeof member.role !== "string" ||
            member.role.length > 24
          )
            return send({}, 400);
          const instructions =
            member.name +
            " · " +
            (member.rank ?? "팀원") +
            " · " +
            member.role +
            "\n" +
            profiles.read(id);
          const profile = JSON.stringify([
            instructions,
            member.engine,
            member.model,
            member.effort,
          ]);
          if (live?.token === token && live.state.request === request)
            return send(live.snapshot());
          if (running.has(id))
            return send({ error: "이 팀원은 이미 작업 중입니다." }, 409);
          if (!live || live.token !== token || live.profile !== profile) {
            live?.close();
            live = new LiveSession(
              token,
              profile,
              () => running.delete(id),
              development ? id : undefined,
              member.engine,
              member.effort,
            );
            sessions.set(key, live);
          }
          running.add(id);
          live.run(
            request,
            text,
            member.model,
            instructions,
            undefined,
            development && data.confirm === true,
          );
        }
        if (!live || live.token !== token || live.state.request !== request)
          return send(
            { error: "세션이 종료됐습니다. 새 요청으로 시작하세요." },
            404,
          );
        if (
          (action === "approve" || action === "deny") &&
          !live.decide(data.approval, action === "approve")
        )
          return send({ error: "이미 처리된 승인 요청입니다." }, 409);
        if (action === "stop" && live.state.busy)
          live.close("사용자가 작업을 중단했습니다.");
        return send(live.snapshot());
      }
      if (req.url === "/connections") {
        const [codex, claude, agy] = await Promise.all([
          probe("codex"),
          probe("claude"),
          probe("agy"),
        ]);
        return send({
          codex,
          claude,
          agy,
          api: env.OPENAI_API_KEY ? "키 설정됨" : "키 없음",
        });
      }
      if (req.url === "/souls") {
        if (data.changes) {
          if (
            !Array.isArray(data.changes) ||
            data.changes.some((c: { id: number }) => running.has(c.id))
          )
            throw Error();
          await profiles.update(data.changes);
        }
        return send({ souls: profiles.all() });
      }
      if (req.url === "/targets") return send({ files: await targets() });
      if (req.url === "/verify") {
        const { id, revision } = data;
        if (!Number.isInteger(id) || !staff[id] || running.has(id))
          return send({ error: "팀원 상태를 확인하세요." }, 409);
        running.add(id);
        try {
          return send(await testJob(id, revision));
        } catch (e) {
          return send(
            {
              error:
                e instanceof JobError ? e.message : "테스트 환경을 확인하세요.",
            },
            422,
          );
        } finally {
          running.delete(id);
        }
      }
      if (req.url !== "/chat") return send({}, 404);
      const { id, member = staff[id], messages } = data;
      if (
        !Number.isInteger(id) ||
        !staff[id] ||
        !validConnection(member) ||
        ![0, 1, 2].includes(member.dept) ||
        typeof member.name !== "string" ||
        member.name.length > 10 ||
        typeof member.role !== "string" ||
        member.role.length > 24 ||
        !Array.isArray(messages) ||
        !messages.length
      )
        throw Error();
      const { engine, model } = member;
      const file = data.file;
      if (
        file !== undefined &&
        (typeof file !== "string" ||
          !file ||
          engine === "mock" ||
          engine === "auto")
      )
        return send(
          { error: "코드 업무는 서비스와 파일을 직접 지정하세요." },
          400,
        );
      if (engine === "mock" || (engine === "auto" && !env.OPENAI_API_KEY))
        return send({ mock: true });
      if (running.has(id))
        return send({ error: "이미 실행 중인 팀원입니다." }, 409);
      running.add(id);
      try {
        const system =
          departments[member.dept] +
          " " +
          (member.rank ?? "팀원") +
          " " +
          member.role +
          " " +
          member.name +
          "입니다. 본인의 역할에 맞춰 한국어 존댓말로 간결하게 작성하세요. 도구를 사용하거나 파일에 접근하지 마세요. 실행하지 않은 일을 완료했다고 주장하지 마세요.\n" +
          profiles.read(id);
        const history = messages.slice(-6).map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: String(m.content).slice(0, 12000),
        }));
        let provider = label(member);
        let usage: Usage | undefined;
        const ask = async (extra: string) => {
          if (engine !== "api" && engine !== "auto") {
            const result = await invoke(
              engine,
              model,
              system +
                "\n대화 기록 (마지막 요청에 답하세요)\n" +
                JSON.stringify(history) +
                "\n" +
                extra,
            );
            if ("error" in result)
              throw new JobError(result.error || "연결 실패");
            if (!result.answer) throw Error();
            usage =
              "usage" in result
                ? result.usage
                : typeof result.tokens === "number"
                  ? { total: result.tokens, model }
                  : undefined;
            return result;
          }
          if (!env.OPENAI_API_KEY)
            throw new JobError("OpenAI API 키가 없습니다.");
          const chosen = model || env.OPENAI_MODEL || "gpt-4o-mini";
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
                model: chosen,
                max_completion_tokens: file ? 4000 : 650,
                messages: [
                  { role: "system", content: system },
                  ...history,
                  ...(extra ? [{ role: "user", content: extra }] : []),
                ],
              }),
            },
          );
          const result = await response.json();
          const answer = result.choices[0].message.content.trim();
          if (!answer) throw Error();
          provider = "OpenAI · " + chosen;
          if (result.usage)
            usage = {
              total: result.usage.total_tokens,
              input: result.usage.prompt_tokens,
              output: result.usage.completion_tokens,
              cached: result.usage.prompt_tokens_details?.cached_tokens,
              model: chosen,
            };
          return { answer, tokens: result.usage?.total_tokens };
        };
        const outcome = file
          ? await codeJob(
              id,
              file,
              async (prompt) => (await ask(prompt)).answer,
            )
          : await ask("");
        send({ ...outcome, source: provider, usage, tokens: usage?.total });
      } catch (e) {
        if (e instanceof JobError) return send({ error: e.message }, 422);
        if (file)
          return send(
            {
              error:
                "코드 작업을 끝내지 못했습니다. 전용 브랜치와 로그인, 의존성을 확인하세요. 이미 저장된 변경은 유지됩니다.",
            },
            502,
          );
        send(
          {
            error:
              "실행 실패 · 로그인, 모델 ID와 사용 한도를 확인한 뒤 다시 시도하세요.",
          },
          502,
        );
      } finally {
        running.delete(id);
      }
    } catch {
      send(
        { error: "요청을 처리하지 못했습니다. 설정과 soul.md를 확인하세요." },
        400,
      );
    }
  };
}
