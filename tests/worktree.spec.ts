import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { applyChange, targets } from "../server/worktree";
test("apply only a unique matching edit to the selected tracked file", async ({}, info) => {
  const dir = info.outputPath("sample");
  mkdirSync(join(dir, "src"), { recursive: true });
  const path = join(dir, "src", "sample.ts");
  const before = "const value = 1;\n";
  writeFileSync(path, before);
  execFileSync("git", ["init", "-q"], { cwd: dir });
  execFileSync("git", ["add", "src/sample.ts"], { cwd: dir });
  expect(await targets(dir)).toEqual(["src/sample.ts"]);
  const edits = JSON.stringify({ edits: [{ from: "1", to: "2" }] });
  await expect(
    applyChange(dir, "../src/sample.ts", before, edits),
  ).rejects.toThrow();
  await applyChange(dir, "src/sample.ts", before, edits);
  expect(readFileSync(path, "utf8")).toBe("const value = 2;\n");
  await expect(
    applyChange(dir, "src/sample.ts", before, edits),
  ).rejects.toThrow();
});
test("work from lounge, inspect diff, run checks, return to lounge", async ({
  page,
}) => {
  await page.route("**/api/connections", (r) =>
    r.fulfill({ json: { codex: "로그인됨" } }),
  );
  await page.route("**/api/chat", (r) => {
    const { id, file } = r.request().postDataJSON();
    return r.fulfill({
      json: {
        answer: "diff --git " + file,
        source: "Codex",
        code: { file, typed: true, revision: "abc" + id },
      },
    });
  });
  await page.route("**/api/verify", (r) =>
    r.fulfill({
      json: {
        ok: r.request().postDataJSON().revision === "abc0",
        output: "playwright",
      },
    }),
  );
  await page.goto("/");
  const first = page.locator(".member").first();
  await expect(first).toHaveAttribute("data-pose", "rest");
  await page.click("#manage");
  await page.click("#aiTab");
  await page.selectOption("#engine", "codex");
  await page.click("#applyTeam");
  await page.click(".taskbar .primary");
  await page.click("#coding");
  await page.selectOption("#files select", "src/main.ts");
  await page.fill("#compose textarea", "코드 검토");
  await page.click("#compose .primary");
  await expect(first).toHaveAttribute("data-pose", "work", { timeout: 8000 });
  await page.click("#review");
  await page.click("#workspace summary");
  await expect(page.locator("#workspace pre")).toContainText(
    "diff --git src/main.ts",
  );
  await expect(
    page.getByRole("button", { name: "승인", exact: true }),
  ).toHaveCount(0);
  await page.getByText("워크트리 테스트 실행").click();
  await expect(page.locator("#workspace")).toContainText("테스트 통과");
  await expect(
    page.getByRole("button", { name: "승인", exact: true }),
  ).toBeVisible();
  await expect(first).toHaveAttribute("data-pose", "rest", { timeout: 12000 });
});
