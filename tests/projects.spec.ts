import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  within,
  active,
  projects,
  register,
  download,
  context,
  library,
  load,
} from "../server/projects";
import { codeJob, git, checkout, review, targets } from "../server/worktree";
import { gitDesk, tested } from "../server/gitDesk";

function project(home: string, id: string) {
  const root = join(home, id);
  mkdirSync(root, { recursive: true });
  return { root, id, name: id, home: join(home, "storage-" + id) };
}

test("simultaneous projects isolate notes, AI permissions and revisions", async ({}, info) => {
  const a = project(info.outputPath("scope"), "a"),
    b = project(info.outputPath("scope"), "b");
  const input = {
    id: "",
    title: "로그인",
    owner: 0,
    use: true,
    text: "사용자 설정",
    at: 0,
  };
  await Promise.all([
    within(a, async () => {
      const upload = "data:application/pdf;base64,JVBERi0=";
      const old = library({
        action: "save",
        note: input,
        upload,
        filename: "memo.pdf",
      }).notes[0];
      expect(download(old.attachment!.id).url).toBe(upload);
      expect(context(0, "로그인")).not.toContain(upload);
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(active()).toBe(a);
      expect(context(0, "디자인")).toContain("사용자 설정");
      expect(context(1, "로그인")).toBe("");
      const next = library({ action: "save", note: { ...old, use: false } })
        .notes[0];
      expect(context(0, "로그인")).toBe("");
      expect(() => library({ action: "delete", note: old })).toThrow();
      library({ action: "delete", note: next });
      expect(() => download(old.attachment!.id)).toThrow();
      expect(library({}).notes).toEqual([]);
    }),
    within(b, async () => {
      expect(library({}).notes).toEqual([]);
      library({
        action: "save",
        note: { ...input, owner: -1, text: "공유 문서" },
      });
      expect(context(1, "로그인을")).toContain("공유 문서");
      expect(context(1, "다른 질문")).toBe("");
    }),
  ]);
});

test("reviewed changes become an isolated branch, checked integration and reversible local application", async ({}, info) => {
  test.skip(!!process.env.CHZ_TEST_PORT, "워크트리 안에서 중첩 실행하지 않음");
  test.setTimeout(90000);
  const p = project(info.outputPath("git"), "fixture");
  const g = (...args: string[]) => git(p.root, ...args);
  await g("init", "-b", "main");
  await g("config", "user.name", "Test");
  await g("config", "user.email", "fixture@example.invalid");
  writeFileSync(join(p.root, ".gitignore"), "node_modules/\n.office/\n");
  writeFileSync(join(p.root, "README.md"), "one\n");
  await g("add", ".");
  await g("commit", "-m", "base");
  // Small fixture scripts check the file in the detached test workspace.
  for (const script of ["typescript/bin/tsc", "@playwright/test/cli.js"]) {
    const path = join(p.root, "node_modules", script);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(
      path,
      "if(!/one|two/.test(require('fs').readFileSync('README.md','utf8'))) process.exit(1)",
    );
  }
  const registry = info.outputPath("registry");
  const id = await register(p.root, registry);
  expect(await register(p.root, registry)).toBe(id);
  expect(projects(registry)).toHaveLength(2);
  await expect(register(p.home, registry)).rejects.toThrow();
  await within(p, async () => {
    const { dir } = await checkout(0);
    expect(await targets()).toEqual(["README.md"]);
    writeFileSync(join(dir, "README.md"), "two\n");
    const { revision } = await review(dir);
    const input = {
      action: "commit",
      id: 0,
      revision,
      title: "change",
      branches: [] as string[],
      repo: "",
      branch: "",
      hash: "",
      confirm: true,
    };
    await expect(gitDesk(input)).rejects.toThrow();
    tested(0, revision, true);
    await gitDesk(input);
    expect(readFileSync(join(dir, "README.md"), "utf8").trim()).toBe("one");
    const latest = () =>
      load<{ hash: string; branch: string; tested: boolean }[]>(
        "branches",
        [],
      )[0];
    const task = latest();
    const head = await g("rev-parse", "HEAD");
    await gitDesk({
      ...input,
      action: "integrate",
      branches: [task.branch],
      hash: head,
    });
    expect(await g("rev-parse", "HEAD")).toBe(head);
    const combined = latest();
    const other = await checkout(1);
    writeFileSync(join(other.dir, "README.md"), "unfinished\n");
    expect(combined.tested).toBe(true);
    await gitDesk({ ...input, ...combined, action: "apply" });
    expect(readFileSync(join(p.root, "README.md"), "utf8").trim()).toBe("two");
    await codeJob(0, "README.md", async () =>
      JSON.stringify({ edits: [{ from: "two", to: "two revised" }] }),
    );
    expect(await git(dir, "rev-parse", "HEAD")).toBe(combined.hash);
    await codeJob(1, "README.md", async () =>
      JSON.stringify({
        edits: [{ from: "unfinished", to: "unfinished work" }],
      }),
    );
    expect(await git(other.dir, "rev-parse", "HEAD")).toBe(head);
    await gitDesk({
      ...input,
      action: "rollback",
      hash: combined.hash,
      branches: [combined.branch],
    });
    expect(latest().tested).toBe(true);
    await gitDesk({ ...input, ...latest(), action: "apply" });
    expect(readFileSync(join(p.root, "README.md"), "utf8").trim()).toBe("one");
  });
});

test("project hub saves, filters and removes a member memory on mobile", async ({
  page,
}) => {
  let notes: object[] = [];
  await page.route("**/api/library", async (route) => {
    const { action, note } = route.request().postDataJSON();
    if (action === "save") notes = [{ ...note, id: "test" }];
    if (action === "delete") notes = [];
    await route.fulfill({ json: { notes } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.click("#projects");
  const hub = page.locator("#projectHub");
  await hub.getByText("기억 · 자료실").click();
  await hub.locator("select").selectOption("2");
  await hub.getByLabel("자료 제목").fill("개발 원칙");
  await hub.getByLabel("자료 내용").fill("접근성 점검");
  await hub.getByLabel("AI 참조 허용").check();
  await hub.getByText("저장", { exact: true }).click();
  await expect(hub.locator(".hubNotes")).toContainText("코비");
  await hub.getByLabel("자료 검색").fill("다른 내용");
  await expect(hub.locator(".hubNotes button")).toHaveCount(0);
  await hub.getByLabel("자료 검색").fill("접근성");
  await hub.locator(".hubNotes button").click();
  page.once("dialog", (d) => d.accept());
  await hub.getByText("삭제", { exact: true }).click();
  await expect(hub.locator(".hubNotes button")).toHaveCount(0);
  expect(await hub.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
});
test("project selection scopes API requests and browser storage", async ({
  page,
}) => {
  let current = "";
  await page.route("**/api/projects", async (route) => {
    current = route.request().headers()["x-chz-project"] ?? "";
    await route.fulfill({
      json: {
        list: [
          { id: "", name: "Main", root: "A" },
          { id: "abcdef0123456789", name: "Other", root: "B" },
        ],
      },
    });
  });
  await page.goto("/");
  await page.click("#projects");
  await page.locator("#projectHub").getByText("열기", { exact: true }).click();
  await expect(page).toHaveURL(/project=abcdef/);
  await expect(page.locator("#projects")).toContainText("Other");
  expect(current).toBe("abcdef0123456789");
  expect(
    await page.evaluate(async () =>
      (await indexedDB.databases()).map((d) => d.name),
    ),
  ).toEqual(
    expect.arrayContaining(["chz-office", "chz-office-abcdef0123456789"]),
  );
});

test("project and Git panels open without overlapping navigation", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#projects")).toBeVisible();
  for (const width of [360, 390, 900, 1024, 1201, 1280, 1301, 1440]) {
    await page.setViewportSize({ width, height: 840 });
    const nav = await page.locator("#views").boundingBox(),
      button = await page.locator("#projects").boundingBox();
    expect
      .soft(
        nav!.y >= button!.y + button!.height ||
          nav!.x + nav!.width <= button!.x,
        JSON.stringify({ width, nav, button }),
      )
      .toBeTruthy();
  }
  await page.click("#projects");
  await page.locator(".hubTabs").getByText("Git · 검토").click();
  await expect(page.locator(".hubBody")).toContainText("팀원 작업 폴더", {
    timeout: 15000,
  });
});
