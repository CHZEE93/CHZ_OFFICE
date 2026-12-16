import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir, homedir } from "node:os";
import { join, delimiter, isAbsolute } from "node:path";
import { existsSync } from "node:fs";
import type { Status } from "../src/agents/providers";

const probes = {
  codex: ["login", "status"],
  claude: ["auth", "status"],
  agy: ["login", "--status"],
};
export type Cli = keyof typeof probes;
function binary(engine: Cli) {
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
}
type Output = { code: number | string | null; out: string; err: string };
async function run(
  engine: Cli,
  args: string[],
  prompt?: string,
): Promise<Output> {
  const file = binary(engine);
  if (!file) return { code: "ENOENT", out: "", err: "" };
  const cwd = await mkdtemp(join(tmpdir(), "chz-"));
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      /^(path|home|userprofile|localappdata|appdata|temp|tmp|systemroot|windir|comspec|username|lang|codex_home|claude_config_dir|xdg_config_home|xdg_data_home|pathext|programfiles|programdata)$/i.test(
        k,
      ),
    ),
  );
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
      return loggedIn === true && code === 0
        ? "로그인됨"
        : loggedIn === false
          ? "로그아웃"
          : "확인 불가";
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
  if (engine === "codex") return { answer: out.trim() };
  if (engine === "claude") {
    const data = JSON.parse(out);
    if (data.is_error) throw Error();
    return { answer: data.result?.trim() };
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
