import { claudeUsage } from "./usage";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir, homedir } from "node:os";
import { join, delimiter, isAbsolute } from "node:path";
import { existsSync } from "node:fs";
import type { Status } from "../src/agents/providers";

const probes = {
  codex: ["login", "status"],
  claude: ["auth", "status", "--json"],
  agy: ["login", "--status"],
};
export type Cli = keyof typeof probes;
export async function binary(engine: Cli) {
  const win = process.platform === "win32";
  const dirs = [
    ...(process.env.PATH || "").split(delimiter),
    join(homedir(), ".local", "bin"),
    join(homedir(), ".antigravity", "bin"),
  ];
  for (const dir of dirs) {
    if (!isAbsolute(dir) || dir === process.cwd()) continue;
    const path = join(dir, engine + (win ? ".exe" : ""));
    if (existsSync(path)) return path;
    if (win && engine === "codex") {
      const vendored = join(
        dir,
        "node_modules",
        "@openai",
        "codex",
        "node_modules",
        "@openai",
        "codex-win32-" + process.arch,
        "vendor",
        process.arch === "arm64"
          ? "aarch64-pc-windows-msvc"
          : "x86_64-pc-windows-msvc",
        "codex",
        "codex.exe",
      );
      if (existsSync(vendored)) return vendored;
    }
  }
  if (!win || engine !== "codex") return;
  const bundled = process.env.CODEX_APP_RUNTIME_CLI_PATH;
  if (bundled && isAbsolute(bundled) && existsSync(bundled)) return bundled;
  // A normal terminal may not inherit the desktop app's private PATH.
  const root = process.env.SystemRoot;
  if (!root) return;
  const location = await new Promise<string>((resolve) =>
    execFile(
      join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "(Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation",
      ],
      { windowsHide: true, timeout: 3500 },
      (error, out) => resolve(error ? "" : out.trim()),
    ),
  );
  const file = join(location, "app", "resources", "codex.exe");
  if (isAbsolute(location) && existsSync(file)) return file;
}
type Output = { code: number | string | null; out: string; err: string };
export function cliEnvironment() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      /^(path|home|userprofile|localappdata|appdata|temp|tmp|systemroot|windir|comspec|username|lang|codex_home|claude_config_dir|xdg_config_home|xdg_data_home|pathext|programfiles|programdata)$/i.test(
        k,
      ),
    ),
  );
}
async function run(
  engine: Cli,
  args: string[],
  prompt?: string,
): Promise<Output> {
  const file = await binary(engine);
  if (!file) return { code: "ENOENT", out: "", err: "" };
  const cwd = await mkdtemp(join(tmpdir(), "chz-"));
  const env = cliEnvironment();
  try {
    return await new Promise<Output>((resolve) => {
      const child = execFile(
        file,
        args,
        {
          cwd,
          env,
          windowsHide: true,
          timeout: prompt ? 120000 : 10000,
          maxBuffer: 2 * 1024 * 1024,
        },
        (error, out, err) =>
          resolve({ code: error ? (error.code ?? null) : 0, out, err }),
      );
      child.stdin?.on("error", () => {}).end(prompt);
    });
  } finally {
    await rm(cwd, { recursive: true, force: true }).catch(() => {});
  }
}
export async function probe(engine: Cli, execute = run): Promise<Status> {
  try {
    const { code, out, err } = await execute(engine, probes[engine]);
    if (code === "ENOENT") return "CLI 미감지";
    if (engine === "claude") {
      const { loggedIn } = JSON.parse(out);
      if (loggedIn === true && code === 0) return "로그인됨";
      if (loggedIn !== false) return "확인 불가";
      // Claude reports loginExpiresAt=null for some expired sessions.
      const detail = await execute(engine, ["auth", "status", "--text"]);
      return /^\s*Login:\s*Expired\b/im.test(detail.out + "\n" + detail.err)
        ? "로그인 만료"
        : "로그아웃";
    }
    if (
      /not (logged|signed) in|not authenticated|authentication required|no active (session|profile)/i.test(
        out + err,
      )
    )
      return "로그아웃";
    if (
      code === 0 &&
      (engine === "codex" ||
        /authenticated|logged in|signed in|active profile/i.test(out + err))
    )
      return "로그인됨";
  } catch {}
  return "확인 불가";
}
export async function invoke(
  engine: Cli,
  model: string,
  prompt: string,
  execute = run,
) {
  const status = await probe(engine, execute);
  if (status !== "로그인됨")
    return { error: status + " · 팀원 관리에서 연결 상태를 확인하세요." };
  const options = model ? ["--model", model] : [];
  const args = {
    codex: [
      "exec",
      "--json",
      "--ignore-user-config",
      "--ephemeral",
      "--skip-git-repo-check",
      "--sandbox",
      "read-only",
      "--disable",
      "shell_tool",
      ...options,
      "-",
    ],
    claude: [
      "-p",
      "--tools",
      "",
      "--no-session-persistence",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--output-format",
      "json",
      ...options,
    ],
    agy: [
      "--sandbox",
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      ...options,
    ],
  };
  const input =
    engine === "agy"
      ? JSON.stringify({ event: "user", message: { content: prompt } }) + "\n"
      : prompt;
  const { code, out } = await execute(engine, args[engine], input);
  if (code !== 0) throw Error();
  if (engine === "codex") {
    if (!out.trim().startsWith("{")) return { answer: out.trim() };
    const lines = out
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line))
      .reverse();
    const answer = lines.find(
      (e) => e.type === "item.completed" && e.item?.type === "agent_message",
    )?.item.text;
    const u = lines.find((e) => e.type === "turn.completed")?.usage;
    const usage =
      u &&
      Number.isSafeInteger(u.input_tokens) &&
      Number.isSafeInteger(u.output_tokens)
        ? {
            total: u.input_tokens + u.output_tokens,
            input: u.input_tokens,
            output: u.output_tokens,
            cached: u.cached_input_tokens,
            model,
          }
        : undefined;
    return { answer, usage, tokens: usage?.total };
  }
  if (engine === "claude") {
    const data = JSON.parse(out);
    if (data.is_error) throw Error();
    const usage = claudeUsage(data);
    return { answer: data.result?.trim(), usage, tokens: usage?.total };
  }
  const result = out
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .reverse()
    .find((e) => e.event === "result")?.result;
  if (result?.status !== "SUCCESS") throw Error();
  return { answer: result.response.trim(), tokens: result.usage?.total_tokens };
}
