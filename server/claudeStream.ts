import { claudeUsage } from "./usage";
import type { Usage } from "../src/agents/usage";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { cliEnvironment } from "./cli";

type Tool = { name: string; description: string; inputSchema: object };
export type ToolCall = {
  tool: string;
  arguments: { path?: string; from?: string; to?: string };
};
type Options = {
  file: string;
  model: string;
  effort?: string;
  tools: Tool[];
  schema?: object;
  signal: AbortSignal;
  invoke: (call: ToolCall) => Promise<{ success: boolean; text: string }>;
  connected: (session: string, model: string) => void;
  event: (detail: string) => void;
  finish: (answer: string, usage?: Usage) => void;
  fail: (reason: string) => void;
};

// A per-session loopback MCP endpoint exposes only the same tools as Codex.
export async function bridge({
  tools,
  invoke,
  signal,
}: Pick<Options, "tools" | "invoke" | "signal">) {
  const path = "/" + crypto.randomUUID();
  const server = createServer(async (req, res) => {
    if (
      req.method !== "POST" ||
      req.headers.origin ||
      req.url !== path ||
      req.headers.host !== "127.0.0.1:" + req.socket.localPort
    ) {
      res.writeHead(403).end();
      return;
    }
    try {
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 250000) throw Error();
      }
      const { id, method, params } = JSON.parse(body);
      if (id == null) {
        res.writeHead(202).end();
        return;
      }
      const reply = (fields: object) =>
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify({ jsonrpc: "2.0", id, ...fields }));
      if (method === "initialize")
        return reply({
          result: {
            protocolVersion: params.protocolVersion,
            serverInfo: { name: "chz", version: "1.0.0" },
            capabilities: { tools: {} },
          },
        });
      if (method === "ping") return reply({ result: {} });
      if (method === "tools/list")
        return reply({
          result: {
            tools: tools.map(({ name, description, inputSchema }) => ({
              name,
              description,
              inputSchema,
            })),
          },
        });
      if (
        method === "tools/call" &&
        !signal.aborted &&
        tools.some((t) => t.name === params?.name)
      ) {
        const result = await invoke({
          tool: params.name,
          arguments: params.arguments ?? {},
        });
        return reply({
          result: {
            isError: !result.success,
            content: [{ type: "text", text: result.text }],
          },
        });
      }
      reply({ error: { code: -32601, message: "Unsupported request" } });
    } catch {
      res.writeHead(400).end();
    }
  });
  await new Promise<void>((ok, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", ok);
  });
  const close = () => {
    server.close();
    server.closeAllConnections();
  };
  if (signal.aborted) {
    close();
    signal.throwIfAborted();
  }
  signal.addEventListener("abort", close, { once: true });
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  return "http://127.0.0.1:" + address.port + path;
}

export async function claudeStream(o: Options) {
  const url = await bridge(o);
  const cwd = await mkdtemp(join(tmpdir(), "chz-stream-"));
  const cleanup = () =>
    void rm(cwd, { recursive: true, force: true }).catch(() => {});
  if (o.signal.aborted) {
    cleanup();
    o.signal.throwIfAborted();
  }
  const child = spawn(
    o.file,
    [
      "-p",
      "--restricted",
      "--no-session-persistence",
      "--verbose",
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      "--disable-slash-commands",
      "--strict-mcp-config",
      "--tools",
      "",
      "--permission-mode",
      "dontAsk",
      "--mcp-config",
      JSON.stringify({ mcpServers: { chz: { type: "http", url } } }),
      "--allowedTools",
      ...o.tools.map((t) => "mcp__chz__" + t.name),
      ...(o.model ? ["--model", o.model] : []),
      ...(o.effort ? ["--effort", o.effort] : []),
      ...(o.schema ? ["--json-schema", JSON.stringify(o.schema)] : []),
    ],
    {
      cwd,
      env: cliEnvironment(),
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    },
  );
  const fail = (reason: string) => {
    if (!o.signal.aborted) o.fail("Claude Code · " + reason);
  };
  child.once("close", () => {
    cleanup();
    fail("세션 종료 · 로그인과 CLI 옵션을 확인하세요.");
  });
  child.on("error", () => fail("실행 실패"));
  child.stdin.on("error", () => fail("입력 연결 종료"));
  createInterface({ input: child.stdout }).on("line", (line) => {
    if (o.signal.aborted) return;
    try {
      const msg = JSON.parse(line);
      if (msg.type === "system" && msg.subtype === "init") {
        if (
          !msg.mcp_servers?.some(
            (s: { name: string; status: string }) =>
              s.name === "chz" && s.status === "connected",
          )
        )
          return fail("프로젝트 도구 연결 실패");
        o.connected(msg.session_id, msg.model);
      } else if (msg.type === "assistant") {
        if (
          msg.message?.content?.some((c: { type: string }) => c.type === "text")
        )
          o.event("답변 작성 중");
      } else if (msg.type === "result") {
        if (msg.is_error || msg.subtype !== "success")
          return fail(
            String(msg.result || "응답 실패 · 인증 및 사용량 확인").slice(
              0,
              180,
            ),
          );
        const answer = msg.structured_output
          ? JSON.stringify(msg.structured_output)
          : msg.result;
        if (typeof answer !== "string" || !answer.trim())
          return fail("빈 응답");
        o.finish(answer, claudeUsage(msg));
      }
    } catch {
      fail("이벤트 해석 실패");
    }
  });
  return child;
}
