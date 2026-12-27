import { test, expect } from "@playwright/test";
import { bridge } from "../server/claudeStream";
import { defaults } from "../src/staff";

test("Claude bridge accepts only declared tools for this session", async () => {
  const controller = new AbortController();
  const calls: string[] = [];
  const url = await bridge({
    signal: controller.signal,
    tools: [{ name: "read_source", description: "test", inputSchema: {} }],
    invoke: async ({ tool }) => {
      calls.push(tool);
      return { success: true, text: "내용" };
    },
  });
  try {
    const call = (
      name: string,
      path = url,
      headers: Record<string, string> = {},
    ) =>
      fetch(path, {
        method: "POST",
        headers,
        body: JSON.stringify({
          id: 1,
          jsonrpc: "2.0",
          method: "tools/call",
          params: { name, arguments: {} },
        }),
      });
    expect((await call("read_source", url + "wrong")).status).toBe(403);
    expect(
      (await call("read_source", url, { origin: "https://example.org" }))
        .status,
    ).toBe(403);
    expect((await (await call("edit_source")).json()).error).toBeTruthy();
    expect(
      (await (await call("read_source")).json()).result.content[0].text,
    ).toBe("내용");
    expect(calls).toEqual(["read_source"]);
  } finally {
    controller.abort();
  }
});

test("Claude profile, live monitor filters and edit decision", async ({
  page,
}) => {
  const staff = structuredClone(defaults);
  Object.assign(staff[0], {
    engine: "claude",
    model: "sonnet",
    effort: "medium",
  });
  await page.addInitScript(
    (list) => localStorage.setItem("chz-staff-v1", JSON.stringify(list)),
    staff,
  );
  let accepted = false;
  await page.route("**/api/live", (route) => {
    const p = route.request().postDataJSON();
    if (p.action === "start") {
      expect(p.member).toMatchObject({
        engine: "claude",
        model: "sonnet",
        effort: "medium",
      });
      expect(p.confirm && p.development).toBe(true);
    }
    if (p.action === "approve" && p.approval === "request1") accepted = true;
    const events = [
      "파일 읽음 · src/staff.ts",
      "수정 승인 대기 · src/staff.ts",
    ];
    if (accepted) events.push("수정 완료 · src/staff.ts", "타입 검사 통과");
    return route.fulfill({
      json: {
        busy: !accepted,
        model: "sonnet",
        answer: accepted ? "수정 결과" : "",
        pending: accepted
          ? undefined
          : {
              id: "request1",
              path: "src/staff.ts",
              from: "before",
              to: "after",
            },
        events: events.map((detail, at) => ({ detail, at })),
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "루미 대화 열기" }).click();
  await expect(page.locator("aside .liveToggle")).toContainText("Claude Code");
  await page.click("aside .liveToggle");
  await page.click("aside .liveEdit");
  await page.click("aside .confirmEdit");
  await page.fill("aside form input", "주석 수정");
  await page.press("aside form input", "Enter");
  await page.click("aside .liveWatch");
  await expect(page.locator("#monitor .approval")).toContainText("before");
  await page.click("#monitor .approval button:last-child");
  await expect(page.locator(".monitorRows")).toContainText("타입 검사 통과");
  await page.getByRole("button", { name: "변경 파일", exact: true }).click();
  await expect(page.locator(".monitorRows")).toContainText("수정 완료");
  await expect(page.locator(".monitorRows")).not.toContainText("파일 읽음");
  await page.selectOption("#monitor select", "2");
  await expect(page.locator(".monitorRows")).not.toContainText("staff.ts");
});
