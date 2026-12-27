import { test, expect } from "@playwright/test";
import { invoke, probe } from "../server/cli";
import { souls } from "../server/souls";
import { validConnection } from "../src/agents/providers";
test("CLI protocols keep prompts off argv and reject unsigned sessions", async () => {
  for (const engine of ["codex", "agy", "claude"] as const) {
    const answer = await invoke(
      engine,
      "my-model",
      "hello",
      async (_, args, input) => {
        expect(args).not.toContain("hello");
        if (!input)
          return {
            code: 0,
            out: engine === "claude" ? '{"loggedIn":true}' : "Logged in",
            err: "",
          };
        expect(args).toContain("my-model");
        expect(input).toContain("hello");
        return {
          code: 0,
          err: "",
          out:
            engine === "codex"
              ? "ok"
              : engine === "agy"
                ? '{"event":"result","result":{"status":"SUCCESS","response":"ok"}}'
                : '{"result":"ok"}',
        };
      },
    );
    expect(answer.answer).toBe("ok");
  }
  expect(
    await probe("claude", async () => ({
      code: 1,
      out: '{"loggedIn":false}',
      err: "",
    })),
  ).toBe("로그아웃");
  expect(validConnection({ engine: "codex", model: "--help" })).toBe(false);
});
test("Claude reports expired login separately from a missing CLI", async () => {
  expect(
    await probe("claude", async (_, args) => ({
      code: 1,
      out: args.includes("--json")
        ? '{"loggedIn":false,"loginExpiresAt":null}'
        : "Login: Expired — log in again",
      err: "",
    })),
  ).toBe("로그인 만료");
  expect(
    await probe("claude", async () => ({ code: "ENOENT", out: "", err: "" })),
  ).toBe("CLI 미감지");
});
test("soul files are isolated and stale changes are rejected", async ({}, info) => {
  const root = info.outputPath("profiles"),
    s = souls(root);
  const before = s.read(1);
  await s.update([{ id: 1, before, text: "변경" }]);
  expect(souls(root).read(1)).toBe("변경");
  expect(s.read(0)).not.toBe("변경");
  await expect(
    s.update([{ id: 1, before, text: "덮어쓰기" }]),
  ).rejects.toThrow();
});
test("save independent engines and dispatch in parallel with retry", async ({
  page,
}) => {
  const profiles = Array.from({ length: 9 }, (_, i) => "profile " + i);
  await page.route("**/api/souls", (route) => {
    for (const c of route.request().postDataJSON().changes ?? [])
      profiles[c.id] = c.text;
    return route.fulfill({ json: { souls: profiles } });
  });
  await page.route("**/api/connections", (route) =>
    route.fulfill({ json: { codex: "로그인됨", claude: "로그인 만료" } }),
  );
  const providers: string[] = [];
  await page.route("**/api/chat", (route) => {
    const { id, member } = route.request().postDataJSON();
    providers.push(member.engine + " " + member.model);
    return route.fulfill({
      json:
        id === 1 && providers.filter((p) => p === "claude sonnet").length === 1
          ? { error: "로그아웃" }
          : { answer: "결과 " + id, source: member.engine },
    });
  });
  await page.goto("/");
  await page.click("#manage");
  await page.click("#aiTab");
  await expect(page.locator('[data-service="claude"]')).toHaveText(
    "설치됨 · 로그인 만료",
  );
  await expect(page.locator("#loginHelp")).toBeVisible();
  await expect(page.locator("#soul")).toHaveValue("profile 0");
  await page.selectOption("#engine", "codex");
  await page.fill("#model", "m1");
  await page.fill("#soul", "새 원칙");
  await page.click('[data-member="1"]');
  await expect(page.locator("#soul")).toHaveValue("profile 1");
  await page.selectOption("#engine", "claude");
  await page.fill("#model", "sonnet");
  await page.click("#applyTeam");
  await expect(page.locator("#manager")).not.toBeVisible();
  expect(profiles[0]).toBe("새 원칙");
  await page.reload();
  await page.click(".taskbar .primary");
  await page.click("#parallel summary");
  await page.locator("#parallel button").filter({ hasText: "모모" }).click();
  await page.fill("#compose textarea", "공동 조사");
  await page.click("#compose .primary");
  await page.click("#review");
  await expect(page.locator("#workspace")).toContainText("로그아웃", {
    timeout: 10000,
  });
  await expect(page.locator("#review span")).toHaveText("1");
  expect(providers.sort()).toEqual(["claude sonnet", "codex m1"]);
  await page.getByText("다시 실행").click();
  await expect(page.locator("#review span")).toHaveText("2", {
    timeout: 10000,
  });
  await page.getByRole("button", { name: "승인", exact: true }).first().click();
  await page.getByText("후속 업무 배정").click();
  await page.click("#handoff summary");
  const attachment = await page.locator("#handoff pre").innerText();
  expect(attachment).toMatch(/결과 [01]/);
  await page.fill("#compose textarea", "후속 검토");
  const pending = page.waitForRequest((r) => r.url().endsWith("/api/chat"));
  await page.click("#compose .primary");
  expect((await pending).postDataJSON().messages[0].content).toContain(
    attachment,
  );
});
test("protect local endpoints and private files", async ({ request }) => {
  expect(
    (
      await request.post("/api/souls", {
        data: {},
        headers: { origin: "https://example.org" },
      })
    ).status(),
  ).toBe(403);
  expect((await request.get("/.office/01/soul.md")).status()).toBe(403);
});
