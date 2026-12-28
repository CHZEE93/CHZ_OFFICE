import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { active, load, save } from "./projects";
import {
  git,
  review,
  verify,
  checkout,
  workLocation,
  JobError,
  targets,
} from "./worktree";
import { defaults } from "../src/staff";
const run = promisify(execFile);
export type Branch = {
  branch: string;
  hash: string;
  title: string;
  at: number;
  files: string[];
  pr?: string;
  merged?: boolean;
  base: string;
  tested?: boolean;
  verified?: string;
  output?: string;
  applied?: string;
  source?: string[];
};
const tasks = () => load<Branch[]>("branches", []);
export function tested(id: number, revision: string, ok: boolean) {
  save("test-" + id, ok ? revision : "");
}
async function github() {
  const { root } = active();
  try {
    const remote = await git(
      root,
      "remote",
      "get-url",
      "--push",
      "--all",
      "origin",
    );
    const match =
      /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(
        remote,
      );
    return match?.[1] ?? "";
  } catch {
    return "";
  }
}
export async function gitDesk(data: {
  action?: string;
  id: number;
  revision: string;
  title: string;
  branches: string[];
  repo: string;
  branch: string;
  hash: string;
  confirm?: boolean;
}) {
  const { root, home } = active();
  const g = (...args: string[]) => git(root, ...args);
  const base = await g("branch", "--show-current");
  const head = await g("rev-parse", "HEAD");
  const repo = await github();
  const list = tasks();
  const { action, id, revision } = data;
  const gh = async (...args: string[]) => {
    if (!repo || repo !== data.repo)
      throw new JobError("GitHub 원격 저장소를 확인하세요.");
    return (
      await run("gh", args[0] === "api" ? args : [...args, "--repo", repo], {
        cwd: root,
        windowsHide: true,
        timeout: 45000,
        env: { ...process.env, GH_PROMPT_DISABLED: "1" },
      })
    ).stdout.trim();
  };
  if (!action) {
    const work = [];
    for (const id of defaults.keys()) {
      const { dir, branch } = workLocation(id);
      if (!existsSync(dir)) continue;
      const files = (await git(dir, "diff", "--name-only", "HEAD", "--"))
        .split("\n")
        .filter(Boolean);
      work.push({ id, branch, files });
    }
    return {
      base,
      head,
      repo,
      work,
      list,
      dirty: !!(await g("status", "--porcelain")),
    };
  }
  if (process.env.CHZ_TEST_PORT || !base || data.confirm !== true)
    throw new JobError("기준 브랜치와 실행 승인을 확인하세요.");
  if (action === "closeIssue" && Number.isSafeInteger(id) && id > 0) {
    await gh("issue", "close", String(id));
    return { message: "이슈 닫힘" };
  }
  if (action === "issues")
    return {
      issues: JSON.parse(
        await gh(
          "issue",
          "list",
          "--state",
          "open",
          "--limit",
          "50",
          "--json",
          "number,title,url",
        ),
      ),
    };
  if (action === "commit") {
    if (
      !Number.isInteger(id) ||
      !defaults[id] ||
      !revision ||
      load("test-" + id, "") !== revision ||
      typeof data.title !== "string" ||
      !data.title.trim()
    )
      throw new JobError("대표실에서 최신 변경을 테스트하고 승인하세요.");
    const { dir, branch: original } = await checkout(id);
    const files = (await git(dir, "diff", "--name-only", "HEAD", "--")).split(
      "\n",
    );
    const allowed = await targets(dir);
    if (
      files.some((f) => !allowed.includes(f)) ||
      (await git(dir, "diff", "--cached", "--name-only")) ||
      (await git(dir, "rev-parse", "HEAD")) !== head ||
      (await review(dir)).revision !== revision
    )
      throw new JobError(
        "기준 커밋, 변경 파일 또는 스테이징 상태가 달라졌습니다. 다시 검토하세요.",
      );
    const title = data.title.trim().slice(0, 140);
    const branch = "chz/task-" + (id + 1) + "-" + randomUUID().slice(0, 8);
    await git(dir, "switch", "-c", branch);
    try {
      if ((await review(dir)).revision !== revision)
        throw new JobError("검토 이후 변경이 있습니다.");
      await git(dir, "commit", "-m", title, "--", ...files);
      const hash = await git(dir, "rev-parse", "HEAD");
      list.unshift({ branch, hash, title, base, files, at: Date.now() });
      save("branches", list);
      tested(id, revision, false);
    } finally {
      await git(dir, "switch", original);
    }
    return { message: "업무 브랜치에 커밋했습니다. " + branch };
  }
  const find = async (branch: string) => {
    const entry = list.find((t) => t.branch === branch);
    if (
      !entry ||
      entry.base !== base ||
      (await g("rev-parse", "refs/heads/" + entry.branch)) !== entry.hash
    )
      throw new JobError("저장된 브랜치와 현재 Git 상태가 다릅니다.");
    return entry;
  };
  if (action === "integrate" || action === "rollback") {
    if (
      !Array.isArray(data.branches) ||
      !data.branches.length ||
      data.branches.length > 9 ||
      head !== data.hash
    )
      throw new JobError("통합할 업무와 기준 커밋을 다시 선택하세요.");
    const items = await Promise.all(data.branches.map(find));
    const rollback = action === "rollback";
    if (
      rollback &&
      (items.length !== 1 ||
        items[0].hash !== head ||
        !items[0].applied ||
        !items[0].verified)
    )
      throw new JobError("현재 적용된 최신 통합 결과만 복구할 수 있습니다.");
    const branch = "chz/integration-" + randomUUID().slice(0, 8);
    const dir = join(home, "checks", branch.slice(4));
    const start = rollback
      ? await g(
          "commit-tree",
          items[0].verified + "^{tree}",
          "-p",
          head,
          "-m",
          "Revert " + head,
        )
      : head;
    await g("worktree", "add", "-b", branch, dir, start);
    try {
      if (!rollback)
        for (const item of items)
          await git(dir, "merge", "--no-ff", "--no-edit", item.hash);
    } catch {
      throw new JobError(
        "통합 충돌 또는 병합 실패. 원본은 유지됩니다. 확인 경로 " + dir,
      );
    }
    const hash = await git(dir, "rev-parse", "HEAD");
    if (hash === head) {
      await g("worktree", "remove", dir);
      throw new JobError("이미 반영된 변경입니다.");
    }
    const files = (await git(dir, "diff", "--name-only", head, hash)).split(
      "\n",
    );
    const type = await verify(dir, 10, false);
    const build =
      type.ok && existsSync(join(dir, "vite.config.ts"))
        ? await verify(dir, 10, false, undefined, true)
        : type;
    const result = build.ok ? await verify(dir, 10, true) : build;
    const clean =
      !(await git(dir, "status", "--porcelain")) &&
      (await git(dir, "rev-parse", "HEAD")) === hash;
    const ok = result.ok && clean;
    list.unshift({
      branch,
      hash,
      base,
      title:
        (rollback ? "복구 · " : "통합 · ") +
        items.map((i) => i.title).join(" / "),
      source: data.branches,
      files,
      at: Date.now(),
      tested: ok,
      output:
        (!type.ok ? "타입 검사" : !build.ok ? "Vite 빌드" : "Playwright") +
        " · " +
        result.output +
        (clean ? "" : "\n검사 도중 변경 감지 · " + dir),
      verified: head,
    });
    save("branches", list);
    if (clean) await g("worktree", "remove", dir);
    return {
      message: ok
        ? "통합 검사 통과 · 적용 전 변경을 확인하세요."
        : "통합 검사 실패 · " + result.output + (clean ? "" : "\n" + dir),
    };
  }
  const entry = await find(data.branch);
  if (action === "diff")
    return {
      message:
        (
          await g(
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            entry.verified ?? entry.hash + "^",
            entry.hash,
          )
        ).slice(0, 60000) || "변경 내용이 없습니다.",
    };
  if (data.hash !== entry.hash || entry.tested === false)
    throw new JobError("검사 결과와 커밋을 확인하세요.");
  if (action === "apply") {
    if (
      !entry.tested ||
      head !== entry.verified ||
      (await g("status", "--porcelain"))
    )
      throw new JobError(
        "기준 브랜치가 변경되었습니다. 미커밋 작업을 확인하고 재검사하세요.",
      );
    await g("merge", "--ff-only", entry.hash);
    entry.applied = new Date().toISOString();
    save("branches", list);
    return {
      message: "로컬 " + base + " 반영 완료. 원격에는 푸시하지 않았습니다.",
    };
  }
  if (action === "pr" && !entry.pr && repo && repo === data.repo) {
    await g("push", "origin", entry.hash + ":refs/heads/" + entry.branch);
    entry.pr = await gh(
      "pr",
      "create",
      "--head",
      entry.branch,
      "--base",
      base,
      "--title",
      entry.title,
      "--body",
      "CHZ 오피스 · " + entry.hash,
    );
    save("branches", list);
    return { message: entry.pr };
  }
  if (
    action === "release" &&
    entry.tested &&
    entry.applied &&
    entry.hash === head
  ) {
    const tag = "chz-" + head.slice(0, 10);
    await gh("api", "repos/" + repo + "/commits/" + head, "--jq", ".sha");
    const link = await gh(
      "release",
      "create",
      tag,
      "--draft",
      "--target",
      head,
      "--title",
      tag,
      "--notes",
      entry.title,
    );
    return { message: "릴리스 초안 · " + link };
  }
  if (action === "merge" && entry.pr && !entry.merged && entry.tested) {
    await gh(
      "pr",
      "merge",
      entry.branch,
      "--merge",
      "--match-head-commit",
      entry.hash,
    );
    entry.merged = true;
    save("branches", list);
    return {
      message: "GitHub에 병합을 요청했습니다. PR에서 최종 상태를 확인하세요.",
    };
  }
  throw new JobError("실행할 작업이 없습니다.");
}
