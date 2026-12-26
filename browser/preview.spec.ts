import { createHash } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}
const node = (page: Page, op: string) =>
  page.locator('[data-operation="' + op + '"]');
async function addSave(page: Page) {
  await button(page, "Add step").click();
  await page.getByRole("button", { name: /^Save to People/ }).click();
}
test.beforeEach(async ({ page, baseURL }) => {
  const unexpected: string[] = [];
  page.on("pageerror", (e) => unexpected.push(e.message));
  await page.route("**/*", (route) => {
    const request = route.request(),
      u = new URL(request.url());
    if (u.protocol === "blob:") return route.continue();
    if (
      u.origin === baseURL &&
      request.method() === "GET" &&
      (u.pathname === "/preview.html" ||
        u.pathname === "/index.html" ||
        u.pathname === "/agents.html" ||
        u.pathname.startsWith("/_next/") ||
        u.pathname.startsWith("/icon.svg") ||
        u.pathname === "/favicon.ico")
    )
      return route.continue();
    unexpected.push(request.method() + " " + u.pathname);
    return route.abort();
  });
  await page.goto("/preview.html");
  await expect(button(page, "Add step")).toBeVisible();
  errors.set(page, unexpected);
});
const errors = new WeakMap<Page, string[]>();
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

test("save one person, trigger a review once and keep it after a reload", async ({
  page,
}) => {
  await page.screenshot({ path: "evidence/loops.png" });
  await button(page, "Simulate 4 accounts").click();
  await expect(page.getByRole("status")).toContainText("1 matched");
  await addSave(page);
  await button(page, "Simulate 4 accounts").click();
  await expect(page.getByRole("status")).toContainText(
    "1 new person saved · 1 new draft",
  );
  await page.screenshot({ path: "evidence/saved.png" });
  await button(page, "Simulate 4 accounts").click();
  await expect(page.getByRole("status")).toContainText("No duplicate");
  await page.reload();
  await expect(node(page, "save")).toBeVisible();
  await button(page, "Simulate 4 accounts").click();
  await expect(page.getByRole("status")).toContainText("No duplicate");
  await button(page, "See records").click();
  await expect(
    page.getByRole("heading", { name: "Ada Example" }),
  ).toBeVisible();
  await expect(page.locator(".lp-letter")).toContainText("Nothing sent");
  await page.screenshot({ path: "evidence/people.png" });
  await button(page, "Open draft loop").click();
  await expect(node(page, "draft")).toBeVisible();
  await button(page, "Reset preview").click();
  await button(page, "Reset examples").click();
  await expect(node(page, "save")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Records 0/ })).toBeVisible();
});

test("holds stop work and a rule change produces a second person with a manual handoff", async ({
  page,
}) => {
  await page.getByRole("button", { name: /Harbor/ }).click();
  await expect(page.locator(".lp-hint")).toContainText("Active hold");
  await page.getByRole("button", { name: /Birch Labs/ }).click();
  await expect(page.locator(".lp-hint")).toContainText("Needs another source");
  await button(page, "Configure").click();
  await page.getByLabel("Independent sources required").selectOption("1");
  await button(page, "Save step").click();
  await addSave(page);
  await button(page, "Prepare drafts").click();
  await page.getByLabel("Draft trigger").selectOption("manual");
  await button(page, "Find hiring contacts").click();
  await button(page, "Simulate 4 accounts").click();
  await expect(page.getByRole("status")).toContainText(
    "2 new people saved · 0 new drafts",
  );
  await button(page, "See records").click();
  await page.getByRole("button", { name: /Riley Sample/ }).click();
  await button(page, "Open draft loop").click();
  await expect(page.locator(".lp-inspect")).toContainText("Hi Riley");
  await button(page, "Simulate").click();
  await expect(page.getByRole("status")).toContainText("2 new drafts");
});

test("export a step and its schema, reject incompatible changes and recover", async ({
  page,
}) => {
  await button(page, "Open step file").click();
  const editor = page.getByLabel("Definition JSON");
  const original = JSON.parse(await editor.inputValue());
  const received = page.waitForEvent("download");
  await button(page, "Download").click();
  const file = await received;
  expect(JSON.parse(readFileSync(await file.path(), "utf8"))).toEqual(original);
  const schemaDownload = page.waitForEvent("download");
  await button(page, "Get schema").click();
  const schema = JSON.parse(
    readFileSync(await (await schemaDownload).path(), "utf8"),
  );
  expect(schema.$defs.contact.properties.person.type).toBe("string");
  await editor.fill(JSON.stringify({ ...original, input: "person" }));
  await button(page, "Apply changes").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Invalid step",
  );
  await page.getByLabel("Import JSON").setInputFiles({
    name: "find.step.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ ...original, name: "Identify team lead" }),
    ),
  });
  await button(page, "Apply changes").click();
  await expect(node(page, "find")).toContainText("Identify team lead");
  await button(page, "Open loop files").click();
  const plan = JSON.parse(await editor.inputValue());
  await editor.fill(JSON.stringify({ ...plan, steps: plan.steps.reverse() }));
  await button(page, "Apply changes").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Invalid loops",
  );
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(node(page, "find")).toContainText("Identify team lead");
});

test("inspect architecture, return to unsaved work and use the dark theme", async ({
  page,
}) => {
  await button(page, "Configure").click();
  await page.getByLabel("Step name").fill("Unsaved change");
  await button(page, "Architecture").click();
  await expect(page.locator(".arch-map button")).toHaveCount(9);
  await page.screenshot({ path: "evidence/guide.png" });
  await button(page, "GTM blueprint").click();
  await expect(page.locator(".arch-list button")).toHaveCount(16);
  await button(page, "Build plan").click();
  await expect(page.locator(".arch-list button")).toHaveCount(5);
  await button(page, "Full plan").click();
  await expect(
    page.getByRole("region", { name: "Full plan text" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "Toggle theme").click();
  await button(page, "Back to loops").click();
  await expect(page.getByLabel("Step name")).toHaveValue("Unsaved change");
  await button(page, "Save step").click();
  await expect(page.locator("main.lp")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({ path: "evidence/dark.png" });
});
test("fit the canvas, inspect the source, and open a module on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fits = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll("main")].every(
          (m) => m.scrollWidth <= innerWidth,
        ),
    );
  expect(await fits()).toBe(true);
  await page.screenshot({ path: "evidence/phone.png" });
  await node(page, "watch").click();
  await expect(page.locator(".lp-inspect")).toBeInViewport();
  await button(page, "Architecture").click();
  await page.locator(".arch-map button").first().click();
  await expect(page.locator(".arch-detail")).toBeInViewport();
  expect(await fits()).toBe(true);
  await page.keyboard.press("Escape");
  await button(page, "Back to loops").click();
  await addSave(page);
  await expect(node(page, "save")).toBeVisible();
});

test("save a filtered plan, reject an unknown action and recover from stale preview data", async ({
  page,
}) => {
  await button(page, "Add step").click();
  await page.getByRole("button", { name: /^Filter by title/ }).click();
  await button(page, "Configure").click();
  await page.getByLabel("Job title includes").fill("Design");
  await button(page, "Save step").click();
  await addSave(page);
  await button(page, "Simulate 4 accounts").click();
  await expect(page.getByRole("status")).toContainText("No matches");
  await button(page, "Open step file").click();
  const editor = page.getByLabel("Definition JSON");
  const current = JSON.parse(await editor.inputValue());
  await editor.fill(JSON.stringify({ ...current, operation: "unsupported" }));
  await button(page, "Apply changes").click();
  await expect(page.locator("dialog [role=alert]")).toContainText(
    "Invalid step",
  );
  await page.keyboard.press("Escape");
  await page.evaluate(() =>
    localStorage.setItem(
      "studio.loop-preview.v1",
      JSON.stringify({ format: "stale" }),
    ),
  );
  await page.reload();
  await expect(page.locator(".lp-error")).toContainText("could not be opened");
  await page.locator(".lp-error button").click();
  await button(page, "Reset examples").click();
  await expect(page.locator(".lp-error")).toHaveCount(0);
  await expect(node(page, "filter")).toHaveCount(0);
});

test("open Loops from Studio when its source folder is unavailable", async ({
  page,
}) => {
  await page.route("**/systems", (route) =>
    route.fulfill({ status: 422, json: { detail: "Missing example folder" } }),
  );
  await page.goto("/index.html");
  await page.getByRole("link", { name: "Open loop preview" }).click();
  await expect(button(page, "Add step")).toBeVisible();
});

test("move both loops to an empty preview without exporting contact data", async ({
  page,
}) => {
  await addSave(page);
  await button(page, "Simulate 4 accounts").click();
  await button(page, "Open loop files").click();
  const pending = page.waitForEvent("download");
  await button(page, "Download").click();
  const exported = readFileSync(await (await pending).path());
  const plan = JSON.parse(exported.toString());
  expect(Object.keys(plan).sort()).toEqual([
    "format",
    "review",
    "steps",
    "trigger",
  ]);
  expect(exported.toString()).not.toContain("Ada Example");
  await page.keyboard.press("Escape");
  await button(page, "Reset preview").click();
  await button(page, "Reset examples").click();
  await button(page, "Open loop files").click();
  await page.getByLabel("Import JSON").setInputFiles({
    name: "import.loops.json",
    mimeType: "application/json",
    buffer: exported,
  });
  await expect(page.getByLabel("Definition JSON")).toHaveValue(
    /Save to People/,
  );
  await button(page, "Apply changes").click();
  await expect(node(page, "save")).toBeVisible();
  await expect(page.getByRole("button", { name: /Records 0/ })).toBeVisible();
  await button(page, "Simulate 4 accounts").click();
  await expect(page.getByRole("status")).toContainText(
    "1 new person saved · 1 new draft",
  );
});

test("reconcile the company funnel and export exactly one stopped cohort", async ({
  page,
}) => {
  await button(page, "Pipeline").click();
  await expect(page.locator(".pf-strip")).toHaveCount(8);
  await expect(page.locator(".pf-intro")).toContainText("2,400 companies");
  const stages = await page.locator(".pf-strip").evaluateAll((nodes) =>
    nodes.map((n) =>
      Array.from(n.querySelectorAll(":scope > b,:scope > span"))
        .slice(1)
        .map((e) => e.textContent),
    ),
  );
  let previous = 2400;
  for (const [count, rate, lost] of stages.slice(1)) {
    const remaining = Number(count!.replaceAll(",", ""));
    expect(remaining + Number(lost!.replace(/[−,—]/g, ""))).toBe(previous);
    expect(rate).toBe(((100 * remaining) / previous).toFixed(1) + "%");
    previous = remaining;
  }
  await page.screenshot({ path: "evidence/funnel.png" });
  await page.locator(".pf-strip").nth(1).click();
  const reason = page.getByRole("button", { name: /Opt-out or active hold/ });
  const held = Number(await reason.locator("b").innerText());
  expect(held).toBeGreaterThan(25);
  await reason.click();
  await expect(page.locator("tbody tr")).toHaveCount(25);
  await page.screenshot({ path: "evidence/sheet.png" });
  await button(page, "Next page").click();
  await page.locator("tbody button").first().click();
  await expect(page.getByRole("dialog")).toContainText(
    "Keep the account suppressed",
  );
  await button(page, "Close record").click();
  const download = page.waitForEvent("download");
  await button(page, "Export CSV").click();
  const csv = readFileSync(await (await download).path(), "utf8").split("\r\n");
  expect(csv).toHaveLength(held + 1);
  expect(csv.slice(1).every((s) => s.includes("Opt-out or active hold"))).toBe(
    true,
  );
  const id = await page.locator("tbody td").first().innerText();
  await page.getByLabel("Search sheet").fill(id);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await button(page, "Clear filter").click();
  await expect(page.locator(".pf-sheet h2")).toHaveText("All records");
  await page.getByLabel("Segment").selectOption({ index: 2 });
  await page.locator(".pf-tabs").getByText("Funnel").click();
  await expect(page.locator(".pf-intro b")).toHaveText("0.0%");
  await page
    .getByRole("combobox", { name: "Pipeline", exact: true })
    .selectOption("support");
  await expect(page.locator(".pf-intro")).toContainText("800 tickets");
  await expect(page.locator(".pf-strip")).toHaveCount(5);
  await button(page, "Toggle theme").click();
  await page.screenshot({ path: "evidence/support.png" });
});

test("isolate a changed source, repair the field locally, reload and roll back", async ({
  page,
}) => {
  await button(page, "Pipeline").click();
  const total = page.locator(".pf-strip b").last();
  const healthy = await total.innerText();
  expect(healthy).not.toBe("0");
  await button(page, "Monitor").click();
  await button(page, "Simulate field change").click();
  await expect(total).toHaveText("0");
  await button(page, "Work log").click();
  await expect(page.getByRole("dialog")).toContainText("Missing open_role");
  await button(page, "Close work log").click();
  await button(page, "Review repair").click();
  await expect(page.locator(".pf-compare")).toContainText("0 → " + healthy);
  await button(page, "Activate locally").click();
  await expect(total).toHaveText(healthy);
  await page.reload();
  await button(page, "Pipeline").click();
  await expect(total).toHaveText(healthy);
  await button(page, "Work log").click();
  await expect(page.getByRole("dialog")).toContainText(
    "Source mapping repaired",
  );
  await page.screenshot({ path: "evidence/work-log.png" });
  await button(page, "Close work log").click();
  await button(page, "Roll back").click();
  await button(page, "Confirm rollback").click();
  await expect(total).toHaveText("0");
  await button(page, "Source issue").click();
  await button(page, "Restore source field").click();
  await expect(total).toHaveText(healthy);
});

test("reject a gate bypass, then safely regroup pipeline steps on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Pipeline").click();
  await page.screenshot({ path: "evidence/funnel-phone.png" });
  await button(page, "Pipeline file").click();
  const editor = page.getByLabel("Pipeline JSON");
  const plan = JSON.parse(await editor.inputValue());
  const removed = plan.stages.shift();
  await editor.fill(JSON.stringify(plan));
  await button(page, "Preview changes").click();
  await expect(page.locator("dialog [role=alert]")).toContainText(
    "required check",
  );
  plan.stages.unshift({ ...removed, name: "Account health" });
  await editor.fill(JSON.stringify(plan));
  await button(page, "Preview changes").click();
  await button(page, "Activate locally").click();
  await expect(page.locator(".pf-strip").nth(1)).toContainText(
    "Account health",
  );
  await button(page, "Data sheet").click();
  await expect(page.locator("tbody tr")).toHaveCount(25);
  expect(
    await page.locator(".pf").evaluate((m) => m.scrollWidth <= innerWidth),
  ).toBe(true);
});

test("trace stage handoffs, destination totals and exits to matching sheet rows", async ({
  page,
}) => {
  await page.goto("/preview.html#handoffs");
  const groups = page.locator(".hm-group");
  await expect(groups).toHaveCount(5);
  const total = await groups.locator("text:last-child").allTextContents();
  expect(total.reduce((sum, v) => sum + Number(v.replaceAll(",", "")), 0)).toBe(
    2400,
  );
  await page.screenshot({ path: "evidence/handoffs.png" });
  await page.locator(".hm-stage").first().press("Enter");
  await expect(page.locator(".pf-side")).toContainText("Eligible accounts");
  await page.locator(".hm-edge").first().press("Enter");
  await expect(page.locator(".pf-sheet h2")).toContainText(
    "Eligible accounts · Passed",
  );
  await expect(page.locator(".pf-sheet")).toContainText("2,149 of 2,400");
  await page.locator(".pf-tabs").getByText("Handoffs").click();
  await groups.first().click();
  await expect(page.locator(".pf-sheet")).toContainText(total[0] + " of 2,400");
  await expect(page.locator("tbody td").nth(3)).toContainText("Hold");
  await page.locator(".pf-tabs").getByText("Handoffs").click();
  await page.locator(".hm-exit").first().click();
  await expect(page.locator(".pf-sheet")).toBeVisible();
  await page.locator(".pf-tabs").getByText("Handoffs").click();
  await page
    .getByRole("combobox", { name: "Pipeline", exact: true })
    .selectOption("support");
  await expect(page.locator(".hm-stage")).toHaveCount(4);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "evidence/map-phone.png" });
  expect(
    await page.locator(".pf").evaluate((m) => m.scrollWidth <= innerWidth),
  ).toBe(true);
});

test("build an agent, connect it, limit its tools and round-trip the workflow", async ({
  page,
}) => {
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  await expect(page.locator(".react-flow__node-step")).toHaveCount(6);
  await expect(page.locator(".react-flow__edge").first()).toBeAttached();
  await page.screenshot({ path: "evidence/agent-canvas.png" });
  await button(page, "Add agent").click();
  await page.getByLabel("Agent name").fill("Confirm remit");
  await page
    .getByLabel("Purpose", { exact: true })
    .fill(
      "Extract a single example of production scope and state what remains unclear.",
    );
  await page.getByLabel("Model", { exact: true }).fill("example/paid");
  await page.getByLabel("Role evidence", { exact: true }).check();
  await page.getByLabel("Receives from").selectOption("map_team");
  await page.getByLabel("Output name").fill("Scope check");
  await button(page, "Create agent").click();
  const card = page
    .locator(".react-flow__node-step")
    .filter({ hasText: "Confirm remit" });
  await expect(card).toContainText("Role evidence");
  await expect(card).not.toContainText("Company profile");
  await page.reload();
  await card.click();
  await expect(page.getByLabel("Purpose", { exact: true })).toHaveValue(
    /production scope/,
  );
  await expect(page.getByLabel("Receives from")).toHaveValue("map_team");
  await page.getByLabel("Receives from").selectOption("ingest_gate");
  await button(page, "Save agent").click();
  await button(page, "Workflow file").click();
  const received = page.waitForEvent("download");
  await button(page, "Download workflow").click();
  const workflowFile = await received;
  expect(workflowFile.suggestedFilename()).toBe("agents.outbound.json");
  const document = readFileSync(await workflowFile.path(), "utf8");
  writeFileSync("evidence/agent-flow.json", document);
  const graph = JSON.parse(document);
  expect(graph.format).toBe("studio.outbound/v1");
  expect(graph.nodes[1].tools).toEqual(["role_source"]);
  expect(graph.nodes[0].pass).toBe(graph.nodes[1].id);
  expect(graph.nodes[1].next).toBe("read_role");

  await button(page, "Eve mission").click();
  const objective =
    "Verify the scope of the role and prepare a short draft for review.";
  await page.getByLabel("Mission objective").fill("  " + objective + "  ");
  await expect(page.locator(".ac-command")).toHaveText(
    "npm run --silent studio -- try-mission /path/to/mission.json > /path/to/report.json",
  );
  await page.screenshot({ path: "evidence/mission-export.png" });
  const download = page.waitForEvent("download");
  await button(page, "Download mission").click();
  const missionFile = await download;
  expect(missionFile.suggestedFilename()).toBe("mission.json");
  const raw = readFileSync(await missionFile.path(), "utf8");
  expect(JSON.parse(raw)).toEqual({
    format: "studio.mission/v1",
    workspace: expect.stringMatching(/^preview-[0-9a-f-]{36}$/),
    source: { id: "hiring-board", openingAliases: [] },
    objective,
    days: 14,
    maxAgeHours: 72,
    maxPlanningSessions: 1,
    model: "fixture/offline",
    tools: ["role_source", "team_owner", "company_profile"],
    specialistSessions: { daily: 4, total: 4 },
    workflow: graph,
  });
  writeFileSync("evidence/agent-mission.json", raw);
  await button(page, "Workflow JSON").click();
  graph.nodes[0].rules.shift();
  await page.getByLabel("Workflow JSON").fill(JSON.stringify(graph));
  await button(page, "Eve mission").click();
  await expect(button(page, "Download mission")).toBeHidden();
  await expect(page.locator("dialog [role=alert]")).toContainText(
    "required evidence",
  );
  await button(page, "Load workflow").click();
  await expect(page.locator("dialog [role=alert]")).toContainText(
    "required evidence",
  );
  await button(page, "Close file").click();
  await button(page, "Remove agent").click();
  await button(page, "Confirm removal").click();
  await expect(card).toHaveCount(0);
  await button(page, "Workflow file").click();
  await page.getByLabel("Import workflow").setInputFiles({
    name: "workflow.json",
    mimeType: "application/json",
    buffer: Buffer.from(document),
  });
  await expect(page.getByLabel("Workflow JSON")).toHaveValue(/Confirm remit/);
  await button(page, "Load workflow").click();
  await expect(card).toBeVisible();
});
test("repair invalid mission settings and export the edited JSON on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  await button(page, "Workflow file").click();
  const json = page.getByLabel("Workflow JSON");
  const original = JSON.parse(await json.inputValue());
  const downloaded: string[] = [];
  page.on("download", (file) => downloaded.push(file.suggestedFilename()));
  const error = page.locator("dialog [role=alert]");
  const empty = {
    ...original,
    nodes: [
      { ...original.nodes[0], pass: "note" },
      ...original.nodes.slice(-3),
    ],
  };
  await json.fill(JSON.stringify(empty));
  await button(page, "Eve mission").click();
  await button(page, "Download mission").click();
  await expect(error).toContainText("Add an agent");

  await button(page, "Workflow JSON").click();
  original.nodes[1].model = "example/first";
  original.nodes[2].model = "example/other";
  await json.fill(JSON.stringify(original));
  await button(page, "Eve mission").click();
  await button(page, "Download mission").click();
  await expect(error).toContainText("one named model");

  await button(page, "Workflow JSON").click();
  original.nodes[2].model = "example/first";
  original.nodes[2].tools = [];
  await json.fill(JSON.stringify(original));
  await button(page, "Eve mission").click();
  const goal = page.getByLabel("Mission objective");
  const objective = await goal.inputValue();
  await goal.fill("   hi   ");
  await button(page, "Download mission").click();
  await expect(error).toContainText("Enter an objective");
  expect(downloaded).toEqual([]);
  await goal.fill(objective);
  await goal.blur();
  await expect(error).toHaveCount(0);
  const dialog = page.getByRole("dialog", { name: "Workflow file" });
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(
    true,
  );
  await expect(dialog.getByText("Open report")).toBeInViewport();
  await page.screenshot({ path: "evidence/mission-export-phone.png" });
  const download = page.waitForEvent("download");
  await button(page, "Download mission").click();
  const exported = JSON.parse(
    readFileSync(await (await download).path(), "utf8"),
  );
  expect(exported.workflow).toEqual(original);
  expect(exported.tools).toEqual(["role_source"]);
  expect(exported.objective).toBe(objective);
  expect(exported.specialistSessions).toEqual({ daily: 3, total: 3 });
  expect(downloaded).toEqual(["mission.json"]);
});

test("a rehearsal shows the saved handoffs only for the exact canvas version", async ({
  page,
}) => {
  // The optional second pass reads the preceding browser export and the
  // separately generated CLI result without running another worker.
  const exported = process.env.STUDIO_TEST_EVE_EXPORT === "1";
  if (exported) {
    const text = readFileSync("evidence/agent-flow.json", "utf8");
    await page.evaluate(
      (raw) =>
        localStorage.setItem(
          "studio.agent-canvas.v1",
          JSON.stringify({ graph: JSON.parse(raw), layout: {} }),
        ),
      text,
    );
  }
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  await button(page, "Workflow file").click();
  const graph = JSON.parse(await page.getByLabel("Workflow JSON").inputValue());
  const revision = createHash("sha256")
    .update(JSON.stringify(graph))
    .digest("hex");
  await button(page, "Close file").click();
  const sample = JSON.parse(
    readFileSync("app/agents/example-boards.json", "utf8"),
  );
  delete sample.discovery;
  sample.mode = "rehearsal";
  sample.rehearsal = {
    revision,
    calls: [
      ["role_source"],
      ["team_owner", "company_profile"],
      ["role_source"],
    ],
  };
  sample.rounds[0].a = sample.baseline = revision.slice(0, 10);
  const report = exported
    ? JSON.parse(readFileSync("evidence/mission-report.json", "utf8"))
    : sample;
  expect(report.rehearsal.revision).toBe(revision);
  const calls = report.rehearsal.calls.length;
  await button(page, "Work log").click();
  const log = page.getByRole("dialog", { name: "Operator work log" });
  async function openReport(data: unknown) {
    await page.getByLabel("Open activity report").setInputFiles({
      name: "report.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  }
  await openReport(report);
  await expect(log).toContainText("Offline rehearsal");
  await expect(log).toContainText(calls + " agents ran");
  await expect(log).not.toContainText("Waiting for outcomes");
  await expect(log).not.toContainText("Window closes");
  await expect(log.locator(".wa-walk li")).toHaveCount(calls);
  await expect(log.locator(".wa-walk li").first()).toContainText(
    exported ? "Confirm remit" : "Read the role",
  );
  await expect(log).toContainText(
    exported ? "Scope check → Role brief" : "Role brief → Team brief",
  );
  await expect(log).toContainText("Hiring owner · Company profile");
  const readable = () =>
    log
      .locator(".wa-walk li strong")
      .evaluateAll((names) =>
        names.every(
          (n) =>
            n.getBoundingClientRect().width >= 200 &&
            n.getBoundingClientRect().height < 33,
        ),
      );
  expect(await readable()).toBe(true);
  await page.screenshot({ path: "evidence/mission-result.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await log.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  expect(await readable()).toBe(true);
  await page.screenshot({ path: "evidence/mission-result-phone.png" });
  const altered = structuredClone(report);
  altered.rehearsal.calls.pop();
  await openReport(altered);
  await expect(log.getByRole("alert")).toContainText("unchanged");
  const changed = structuredClone(report);
  changed.rehearsal.revision =
    revision.slice(0, -1) + (revision.endsWith("a") ? "b" : "a");
  await openReport(changed);
  await expect(log).toContainText("Open the saved workflow");
  await expect(log.locator(".wa-walk")).not.toContainText("Read the role");
  await openReport(report);
  await expect(log).toContainText("Read the role");
});

test("inspect a custom agent on a small screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  await page.locator('[data-step="map_team"]').click();
  await expect(page.getByLabel("Agent name")).toHaveValue("Map the team");
  await page.screenshot({ path: "evidence/agent-phone.png" });
  await button(page, "Close settings").click();
  await expect(page.getByLabel("Agent name")).toHaveCount(0);
  expect(
    await page.locator("main.ac").evaluate((m) => m.scrollWidth <= innerWidth),
  ).toBe(true);
});

test("handoff sample uses selected tools, passes the exact result and honors stops", async ({
  page,
}) => {
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  await button(page, "Test flow").click();
  const sample = page.locator(".ac-sample");
  await expect(sample).toContainText("Read the role");
  await expect(sample.locator("summary")).toHaveCount(1);
  await sample.getByText("Role evidence", { exact: true }).click();
  await expect(sample).toContainText("fixture/");
  await button(page, "Fill from input").click();
  await expect(page.getByLabel("Sample output")).toHaveValue(/fixture/);
  await page.getByLabel("Sample output").fill("The role involves deployment.");
  await button(page, "Pass to Map the team").click();
  await expect(sample).toContainText("The role involves deployment.");
  await expect(sample.locator("summary")).toHaveCount(2);
  await page.getByLabel("Sample output").fill("Review the team first.");
  await button(page, "Pass to Find a talking point").click();
  await expect(sample).not.toContainText("The role involves deployment.");
  await page.getByLabel("Sample output").fill("Confirm scope.");
  await button(page, "Pass to Prepare draft").click();
  await expect(sample).toContainText("Review by hand");
  await expect(sample).toContainText("The role involves deployment.");
  await expect(sample).toContainText("Confirm scope.");
  await expect(sample).toContainText("Hi Example owner");
  await page.getByLabel("Test record").selectOption({ label: "Active hold" });
  await expect(sample).toContainText("Stopped before agents");
  await expect(sample).toContainText("Opt-out or active hold");
  await expect(sample).not.toContainText("Example owner");
  await expect(sample.locator("summary")).toHaveCount(0);
  await page.getByLabel("Test record").selectOption({ label: "Missing owner" });
  await expect(sample).toContainText("Stopped before agents");
  await button(page, "Back to editing").click();
  await expect(page.getByLabel("Agent name")).toBeVisible();
  await button(page, "Toggle theme").click();
  await button(page, "Test flow").click();
  await sample.getByText("Role evidence", { exact: true }).click();
  await page.screenshot({ path: "evidence/agent-sample.png" });
});

test("switch between a new agent flow, a copy and an untouched original", async ({
  page,
}) => {
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  await button(page, "Switch workflow").click();
  await page.getByLabel("Workflow name").fill("Partner research");
  await page.screenshot({ path: "evidence/agent-library.png" });
  await button(page, "Create workflow").click();
  await expect(page.locator(".react-flow__node-step")).toHaveCount(3);
  await button(page, "Add agent").click();
  await page.getByLabel("Agent name").fill("Find partner");
  await page.getByLabel("Purpose", { exact: true }).fill("Check channel fit.");
  await page.getByLabel("Output name").fill("Partnership evidence");
  await expect(button(page, "Switch workflow")).toBeDisabled();
  await button(page, "Create agent").click();
  await expect(page.locator(".react-flow__node-step")).toHaveCount(4);
  await button(page, "Switch workflow").click();
  await page.getByLabel("Workflow name").fill("Partner copy");
  await page.getByLabel("Copy current agents and draft").check();
  await button(page, "Create workflow").click();
  await page.getByLabel("Agent name").fill("Changed partner");
  await expect(button(page, "Test flow")).toBeDisabled();
  await button(page, "Save agent").click();
  await page.reload();
  await expect(page.getByLabel("Agent name")).toHaveValue("Changed partner");
  await button(page, "Switch workflow").click();
  await page.getByRole("button", { name: /Partner research/ }).click();
  await expect(page.getByLabel("Agent name")).toHaveValue("Find partner");
  await button(page, "Switch workflow").click();
  await page.getByRole("button", { name: /Hiring research/ }).click();
  await expect(page.locator(".react-flow__node-step")).toHaveCount(6);
});

test("guard against overwriting a flow saved in a second tab", async ({
  page,
  context,
}) => {
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  const second = await context.newPage();
  await second.goto("/agents.html");
  await expect(second.getByLabel("Agent name")).toHaveValue("Read the role");
  await page.getByLabel("Agent name").fill("Updated scope");
  await button(page, "Save agent").click();
  await expect(page.getByRole("status")).toContainText("Agent saved");
  await second.getByLabel("Agent name").fill("Stale scope");
  await button(second, "Save agent").click();
  await expect(second.locator("main").getByRole("alert")).toContainText(
    "Another tab",
  );
  await button(second, "Discard").click();
  await second.reload();
  await expect(second.getByLabel("Agent name")).toHaveValue("Updated scope");
  await second.close();
});

test("recover a damaged layout independently and preserve unreadable storage on recovery", async ({
  page,
}) => {
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  await page.getByLabel("Agent name").fill("Saved role");
  await button(page, "Save agent").click();
  await expect(page.getByRole("status")).toContainText("Agent saved");
  const key = "studio.agent-canvas.v1";
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved.flows[0].layout = { read_role: { x: 10001, y: 0 } };
    localStorage.setItem(key, JSON.stringify(saved));
  }, key);
  await page.reload();
  await expect(page.getByLabel("Agent name")).toHaveValue("Saved role");
  await page.evaluate((key) => localStorage.setItem(key, "damaged"), key);
  await page.reload();
  await expect(button(page, "Add agent")).toBeDisabled();
  await button(page, "Workflow file").click();
  await button(page, "Load workflow").click();
  await expect(button(page, "Add agent")).toBeEnabled();
  expect(
    await page.evaluate(
      (key) =>
        Object.keys(localStorage).some(
          (k) =>
            k.startsWith(key + ".backup.") &&
            localStorage.getItem(k) === "damaged",
        ),
      key,
    ),
  ).toBe(true);
});

test("the operator work log traces the rollback, preserves edits and rejects unsafe reports", async ({
  page,
}) => {
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  await page.getByLabel("Agent name").fill("Unsaved work");
  await button(page, "Work log").click();
  const log = page.getByRole("dialog", { name: "Operator work log" });
  await expect(log).toContainText("Offline example");
  await expect(log).toContainText("2,400 companies");
  await expect(log).toContainText("Previously chose B");
  const research = log.locator(".wa-research");
  const metric = (name: string) =>
    research.getByText(name, { exact: true }).locator("..").locator("dd");
  await expect(log).toContainText("Today’s priorities");
  await expect(log).toContainText("3 of 6 today · 6 of 12 total");
  await expect(log).toContainText("2 planning sessions");
  await expect(
    log
      .getByRole("listitem")
      .filter({ hasText: /Completed research for 1 company$/ }),
  ).toHaveCount(2);
  await expect(research.locator("summary")).toContainText(
    "1 completed · 0 available",
  );
  await page.screenshot({ path: "evidence/agent-worklog.png" });
  await research.locator("summary").click();
  await expect(metric("Withheld")).toBeVisible();
  await expect(metric("Withheld")).toHaveText("1");
  await expect(metric("Sessions reserved")).toHaveText("3");
  await expect(metric("Pending now")).toHaveText("0");
  await expect(research).toContainText("one fictional company per round");
  await research.locator("summary").click();
  await log.getByText("Why 283 were held").click();
  await expect(log).toContainText("Supplier policy unresolved · 148");
  await log.getByText("Why 283 were held").click();
  await button(page, "Round 2").click();
  await expect(log).toContainText("On hold");
  await log.getByText("Revision details").click();
  await expect(log).toContainText("0 drafts available");
  const example = JSON.parse(
    readFileSync("app/agents/example-activity.json", "utf8"),
  );
  const load = async (data: unknown) =>
    page.getByLabel("Open activity report").setInputFiles({
      name: "example.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await load({ ...example, rows: [{ email: "never@example.invalid" }] });
  await expect(log.getByRole("alert")).toContainText("unchanged");
  await expect(log).not.toContainText("never@example.invalid");
  await load(example);
  await expect(log).toContainText("Offline example");
  await expect(log).toContainText("Fictional outcomes");
  const legacy = structuredClone(example);
  delete legacy.allowance;
  for (const round of legacy.rounds) delete round.research;
  await load({ ...legacy, mode: "local", phase: "paused" });
  await expect(log).toContainText("Local snapshot");
  await expect(log).toContainText("paused planning");
  await expect(log.getByRole("alert")).toHaveCount(0);
  await expect(research).toHaveCount(0);
  await expect(log).not.toContainText("Specialist sessions reserved");

  const active = {
    ...example,
    mode: "local",
    checked: "2026-01-10T23:37:00Z",
    phase: "observing",
    allowance: { daily: 6, total: 20, usedToday: 6, used: 12 },
    rounds: [
      {
        ...example.rounds[1],
        available: 398,
        research: {
          completed: 2,
          available: 1,
          pending: 3,
          running: 1,
          failed: 1,
          interrupted: 1,
          sessions: 12,
        },
      },
    ],
  };
  await load(active);
  await expect(log).toContainText(/Next check if running · 11 Jan.*00:00 UTC/);
  await expect(log).toContainText("Daily allowance reached");
  await expect(log).toContainText("Investigate 2 failed or interrupted cases");
  await expect(research.locator("summary")).toContainText(
    "2 completed · 1 available",
  );
  await research.locator("summary").click();
  await expect(metric("Running")).toHaveText("1");
  await expect(metric("Pending now")).toHaveText("3");
  await expect(metric("Interrupted")).toHaveText("1");
  await expect(metric("Failed")).toHaveText("1");
  await expect(metric("Withheld")).toHaveText("1");

  // Reject extra private fields, impossible progress and invalid session caps.
  const round = active.rounds[0];
  for (const invalid of [
    { allowance: { ...active.allowance, usedToday: 7 } },
    { allowance: { ...active.allowance, used: 21 } },
    { allowance: { ...active.allowance, used: 5 } },
    { allowance: { ...active.allowance, used: 11 } },
    { allowance: { ...active.allowance, daily: 21 } },
    { allowance: { ...active.allowance, total: 1_000_001 } },
    ...[
      { available: 3 },
      { pending: 399 },
      { sessions: -1 },
      { note: "private-note" },
    ].map((change) => ({
      rounds: [{ ...round, research: { ...round.research, ...change } }],
    })),
  ]) {
    await load({ ...active, ...invalid });
    await expect(log.getByRole("alert")).toContainText("unchanged");
    await expect(research.locator("summary")).toContainText(
      "2 completed · 1 available",
    );
    await expect(log).not.toContainText("private-note");
    await load(active);
    await expect(log.getByRole("alert")).toHaveCount(0);
  }
  await button(page, "Show example").click();
  await button(page, "Close work log").click();
  await expect(page.getByLabel("Agent name")).toHaveValue("Unsaved work");
  await button(page, "Discard").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Toggle theme").click();
  await page.goto("/agents.html#work-log");
  await expect(log).toBeVisible();
  await research.locator("summary").click();
  await expect(metric("Withheld")).toBeVisible();
  await expect(metric("Sessions reserved")).toHaveText("3");
  await expect(log.locator(".wa-scroller")).toContainText(
    "Next check if running",
  );
  expect(
    await log
      .locator(".wa-scroller")
      .evaluate((d) => d.scrollWidth <= d.clientWidth),
  ).toBe(true);
  await page.screenshot({ path: "evidence/agent-worklog-phone.png" });
  expect(await log.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(log).not.toBeVisible();
});

test("employer boards separate unavailable sources, empty boards and company stops before a first round", async ({
  page,
}) => {
  await page.goto("/agents.html#work-log");
  const log = page.getByRole("dialog", { name: "Operator work log" });
  await expect(log).toBeVisible();
  const discovery = {
    boards: 15,
    healthy: 12,
    failed: 1,
    stale: 1,
    missing: 1,
    postings: 46,
    matching: 11,
    ignored: 3,
    duplicates: 2,
    companies: 12,
    unavailable: 3,
    empty: 1,
    unmatched: 2,
    matched: 6,
    eligible: 2,
    held: 1,
    research: 2,
    excluded: 1,
    reasons: {
      hold: 0,
      policy: 1,
      signal: 0,
      fresh: 0,
      live: 0,
      uk: 1,
      code: 0,
      team: 0,
      owner: 1,
      proof: 1,
      route: 0,
      generic: 0,
      url: 0,
      conflict: 0,
      copy: 0,
      segment: 0,
    },
  };
  const checked = "2026-01-12T12:00:00Z";
  const snapshot = {
    format: "studio.activity/v1",
    mode: "local",
    checked,
    phase: "needs companies",
    baseline: "abcd123456",
    sessions: 0,
    rounds: [],
    discovery,
    work: [{ at: checked, action: "check", phase: "needs companies" }],
  };
  const load = async (data: unknown) =>
    log.getByLabel("Open activity report").setInputFiles({
      name: "coverage.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });

  await load(snapshot);
  const boards = log.locator(".wa-discovery");
  const metric = (label: string) =>
    boards.locator("dt").filter({ hasText: label }).locator("..").locator("dd");
  await expect(log).toContainText("Local snapshot");
  await expect(log).toContainText("No experiment has been registered yet");
  await expect(button(page, "Round 1")).toHaveCount(0);
  await expect(boards.locator("summary")).toContainText("12 of 15 current");
  await expect(
    boards.getByText("1 failed · 1 stale · 1 missing"),
  ).toBeVisible();
  await expect(metric("Matching postings")).toHaveText("11 of 46");
  await expect(metric("Matched companies")).toHaveText("6 of 12");
  await expect(metric("Eligible companies")).toHaveText("2 of 6");
  await expect(boards).toContainText(
    "2 duplicates removed · 3 listings ignored",
  );
  await expect(metric("Board unavailable")).toContainText("Restore coverage");
  await expect(metric("No published openings")).toContainText(
    "Watch for new listings",
  );
  await expect(metric("No matching title")).toContainText(
    "approved role titles",
  );
  await expect(boards).toContainText(
    "2 eligible · 1 held · 2 need research · 1 excluded",
  );
  await expect(metric("No named hiring owner")).toContainText(
    "Find the functional lead",
  );
  await expect(metric("One source for the owner")).toContainText(
    "second independent",
  );
  await page.screenshot({ path: "evidence/agent-sources.png" });

  for (const invalid of [
    { healthy: 13 },
    { healthy: 0, failed: 13 },
    { matching: 47 },
    { eligible: 3 },
    { reasons: { ...discovery.reasons, policy: 2 } },
    { sourceText: "private-source-text" },
  ]) {
    await load({ ...snapshot, discovery: { ...discovery, ...invalid } });
    await expect(log.getByRole("alert")).toContainText("unchanged");
    await expect(metric("Eligible companies")).toHaveText("2 of 6");
    await expect(log).not.toContainText("private-source-text");
    await load(snapshot);
    await expect(log.getByRole("alert")).toHaveCount(0);
  }

  await boards.locator("summary").click();
  await expect(metric("Matching postings")).not.toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await boards.locator("summary").click();
  await expect(metric("Matching postings")).toBeVisible();
  expect(
    await log
      .locator(".wa-scroller")
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  await page.screenshot({ path: "evidence/agent-sources-phone.png" });

  const example = JSON.parse(
    readFileSync("app/agents/example-activity.json", "utf8"),
  );
  await load({ ...example, discovery });
  await expect(boards.locator("summary")).toBeVisible();
  await button(page, "Round 2").click();
  await expect(log).toContainText("On hold");
  await expect(metric("Matching postings")).not.toBeVisible();
  await boards.locator("summary").click();
  await expect(metric("Matching postings")).toHaveText("11 of 46");
  await expect(button(page, "Round 2")).toHaveAttribute("aria-pressed", "true");
});

test("the source example opens the offline Eve drill and preserves the editor", async ({
  page,
}) => {
  await page.goto("/agents.html#sources");
  const log = page.getByRole("dialog", { name: "Operator work log" });
  await expect(
    log.getByRole("heading", { name: "225 companies qualify for review" }),
  ).toBeVisible();
  await expect(log).toContainText("1,125 of 1,200 current");
  await expect(log).toContainText("1,050 of 2,175");
  await expect(log).toContainText("975 of 1,200");
  await expect(log).toContainText("225 of 975");
  await expect(log).toContainText("75 failed");
  await expect(log).toContainText("1 completed · 1 available");
  await page.screenshot({ path: "evidence/board-drill.png" });
  await button(page, "Rollback example").click();
  await expect(log).toContainText("late opt-out");
  await button(page, "Close work log").click();
  await page.getByLabel("Agent name").fill("My unsaved research step");
  await button(page, "Work log").click();
  await button(page, "Source example").click();
  await expect(log).toContainText("225 companies qualify");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(log.locator(".wa-discovery summary")).toBeVisible();
  expect(
    await log
      .locator(".wa-scroller")
      .evaluate((d) => d.scrollWidth <= d.clientWidth),
  ).toBe(true);
  await page.screenshot({ path: "evidence/board-drill-phone.png" });
  await button(page, "Close work log").click();
  await expect(page.getByLabel("Agent name")).toHaveValue(
    "My unsaved research step",
  );
  await button(page, "Discard").click();
});

test("trace a rolled-back recovery, reject invalid checks and preserve an unsaved agent", async ({
  page,
}) => {
  await page.goto("/agents.html#recovery");
  const log = page.getByRole("dialog", { name: "Operator work log" });
  const recovery = log.getByRole("region", { name: "Agent recovery" });
  const timeline = recovery.getByRole("list", { name: "Recovery timeline" });
  const actions = recovery.locator(".wa-recovery-next");
  async function verifyRecovery() {
    await expect(recovery.locator("summary")).toContainText("Round 1 · Step 2");
    await expect(recovery).toContainText("exceeded 2,000 characters");
    await expect(recovery).toContainText("shorter response");
    await expect(recovery).toContainText("156 companies are waiting");
    await expect(actions).toContainText(/Case [a-f0-9]{10}/);
    await expect(recovery).toContainText("5 of 5 today · 5 of 10 total");
    await expect(recovery.locator("dd")).toHaveText(["2 of 2", "2 of 2", "2"]);
    await expect(timeline.getByRole("listitem")).toContainText([
      "Isolated",
      "Testing",
      "Trial",
      "Active",
      "Rolled back",
    ]);
    await expect(timeline.locator("time")).toHaveCount(5);
    await expect(actions).toContainText("2 packets withdrawn");
    await expect(actions).toContainText("review its instructions");
    await expect(log.locator(".wa-conclusion")).toContainText(
      "cannot be promoted",
    );
    await expect(log).not.toContainText("Better measured outcome");
    await expect(log).toContainText("Specialist sessions reserved");
    for (const selector of [".wa-scroller", "footer"]) {
      expect(
        await log
          .locator(selector)
          .evaluate((d) => d.scrollWidth <= d.clientWidth),
      ).toBe(true);
    }
  }
  await expect(log).toContainText("Offline example");
  await expect(log).toContainText("Eve rolled back a change to step 2");
  await verifyRecovery();
  await page.screenshot({ path: "evidence/recovery.png" });
  await button(page, "Source example").click();
  await expect(recovery).toHaveCount(0);
  await button(page, "Close work log").click();
  await expect(page).toHaveURL(/agents\.html$/);
  await page.getByLabel("Agent name").fill("Unsaved recovery check");
  await button(page, "Work log").click();
  await expect(recovery).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Recovery example").click();
  await expect(page).toHaveURL(/#recovery$/);
  await verifyRecovery();
  await expect(actions).toBeInViewport();
  await page.screenshot({ path: "evidence/recovery-phone.png" });

  const file =
    process.env.STUDIO_TEST_RECOVERY === "1"
      ? "evidence/recovery-report.json"
      : "app/agents/example-recovery.json";
  const snapshot = JSON.parse(readFileSync(file, "utf8"));
  async function load(report: unknown) {
    await page.getByLabel("Open activity report").setInputFiles({
      name: "recovery.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(report)),
    });
  }
  await load(snapshot);
  await expect(button(page, "Show example")).toBeVisible();
  await expect(log).toContainText(
    snapshot.mode === "example" ? "Offline example" : "Local snapshot",
  );
  await verifyRecovery();
  await load({ ...snapshot, mode: "local" });
  await expect(log).toContainText("Local snapshot");
  await expect(log).not.toContainText("This fictional run");
  const invalid = structuredClone(snapshot);
  invalid.recovery.cases[0].passed = 3;
  await load(invalid);
  await expect(log.getByRole("alert")).toContainText("unchanged");
  await expect(log).toContainText("Local snapshot");
  await verifyRecovery();
  await button(page, "Show example").click();
  await expect(recovery).toHaveCount(0);
  await button(page, "Close work log").click();
  await expect(page.getByLabel("Agent name")).toHaveValue(
    "Unsaved recovery check",
  );
  await button(page, "Discard").click();
});

test("a revised step resumes research while the earlier packets stay withdrawn", async ({
  page,
}) => {
  await page.goto("/agents.html#rewrite");
  const log = page.getByRole("dialog", { name: "Operator work log" });
  const queue = log.getByRole("region", { name: "Research queue" });
  const edit = log.getByRole("region", { name: "Revised step" });
  const earlier = edit
    .locator("summary")
    .filter({ hasText: "Earlier response rule" });
  async function verifyRewrite() {
    await expect(log).toContainText("Eve revised step 2 and resumed research");
    await expect(log).toContainText("Revision active");
    await expect(queue).toContainText("160 eligible companies · 2 failed");
    await expect(queue.locator("dt")).toHaveText([
      "For manual review",
      "Pending",
      "Isolated",
    ]);
    await expect(queue.locator("dd")).toHaveText(["2", "154", "0"]);
    await expect(edit).toContainText("2 earlier packets withdrawn");
    await expect(edit).toContainText(/Revision [a-f0-9]{10}/);
    await expect(edit).toContainText("Hiring owner tool");
    await expect(edit).toContainText("verified owner and source");
    await expect(edit.locator(":scope > dl dd")).toHaveText([
      "2 of 2",
      "2 of 2",
      "2",
    ]);
    await expect(log).toContainText(
      "Revision sessions reserved · 5 of 5 today · 5 of 10 total",
    );
    await expect(log).not.toContainText("Keep this step isolated");
    await expect(log.locator(".wa-conclusion")).toContainText(
      "cannot be promoted",
    );
    for (const region of [".wa-scroller", "footer"]) {
      expect(
        await log
          .locator(region)
          .evaluate((d) => d.scrollWidth <= d.clientWidth),
      ).toBe(true);
    }
  }
  await expect(log).toContainText("Offline example");
  await expect(log).toContainText("fictional companies and scripted replies");
  await verifyRewrite();
  await page.screenshot({ path: "evidence/rewrite.png" });
  await earlier.click();
  await expect(
    edit.getByRole("list", { name: "Recovery timeline" }),
  ).toContainText("Rolled back");
  await expect(edit).toContainText("exceeded 2,000 characters");
  await earlier.click();
  await button(page, "Recovery example").click();
  await expect(edit).toHaveCount(0);
  await expect(log).toContainText("156 companies are waiting");
  await button(page, "Close work log").click();
  await page.getByLabel("Agent name").fill("Unsaved step revision");
  await button(page, "Work log").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Rewrite example").click();
  await expect(page).toHaveURL(/#rewrite$/);
  await verifyRewrite();
  await expect(edit.locator(":scope > dl")).toBeInViewport();
  await page.screenshot({ path: "evidence/rewrite-phone.png" });

  const file =
    process.env.STUDIO_TEST_REWRITE === "1"
      ? "evidence/rewrite-report.json"
      : "app/agents/example-rewrite.json";
  const snapshot = JSON.parse(readFileSync(file, "utf8"));
  async function load(report: unknown) {
    await page.getByLabel("Open activity report").setInputFiles({
      name: "rewrite.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(report)),
    });
  }
  await load(snapshot);
  await expect(button(page, "Show example")).toBeVisible();
  await expect(log).toContainText(
    snapshot.mode === "example" ? "Offline example" : "Local snapshot",
  );
  await verifyRewrite();
  await load({ ...snapshot, mode: "local" });
  await expect(log).toContainText("Local snapshot");
  await expect(log).not.toContainText("scripted replies");
  const invalid = structuredClone(snapshot);
  invalid.recovery.rewrites.cases[0].passed = 1;
  await load(invalid);
  await expect(log.getByRole("alert")).toContainText("unchanged");
  await expect(log).toContainText("Local snapshot");
  await verifyRewrite();
  await button(page, "Show example").click();
  await expect(queue).toHaveCount(0);
  await button(page, "Close work log").click();
  await expect(page).toHaveURL(/agents\.html$/);
  await expect(page.getByLabel("Agent name")).toHaveValue(
    "Unsaved step revision",
  );
  await button(page, "Discard").click();
});

test("inspect the exact step instruction and clear private details when changing reports", async ({
  page,
}) => {
  await page.goto("/agents.html#rewrite");
  const log = page.getByRole("dialog", { name: "Operator work log" });
  const step = log.getByRole("region", { name: "Revised step" });
  const summary = step
    .locator("summary")
    .filter({ hasText: "Inspect instruction change" });
  const comparison = step.getByRole("region", {
    name: "Instruction comparison",
  });
  const privateFile = page.getByLabel("Open private edit");
  const addition = "Check which team the hiring owner represents.";
  async function expand() {
    await expect(summary).toBeVisible();
    if (
      !(await summary.evaluate((s) => s.parentElement?.hasAttribute("open")))
    ) {
      await summary.click();
    }
  }
  async function verifyComparison() {
    await expect(comparison).toBeVisible();
    for (const text of [
      "Map the team",
      "Use the role brief",
      "Team brief",
      "Hiring owner",
      "Company profile",
      addition,
      "observedAt",
    ]) {
      await expect(comparison).toContainText(text);
    }
    expect(
      await comparison.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    expect(
      await log
        .locator(".wa-scroller")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
  }
  async function capture(path: string) {
    await verifyComparison();
    await comparison.evaluate((el) =>
      el.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await expect(comparison).toBeInViewport();
    await page.screenshot({ path });
  }
  await expand();
  await capture("evidence/instruction.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await capture("evidence/instruction-phone.png");
  await button(page, "Close work log").click();

  await page.setViewportSize({ width: 1280, height: 900 });
  const unsaved = "Unsaved instruction review";
  await page.getByLabel("Agent name").fill(unsaved);
  await button(page, "Work log").click();
  const fresh = process.env.STUDIO_TEST_REWRITE === "1";
  const report = readFileSync(
    fresh ? "evidence/rewrite-report.json" : "app/agents/example-rewrite.json",
    "utf8",
  );
  const matching = JSON.parse(
    readFileSync(
      fresh ? "evidence/step-edit.json" : "app/agents/example-edit.json",
      "utf8",
    ),
  );
  expect(report).not.toContain(addition);
  expect(report).not.toContain("Use the role brief");
  async function importReport() {
    await page.getByLabel("Open activity report").setInputFiles({
      name: "rewrite.json",
      mimeType: "application/json",
      buffer: Buffer.from(report),
    });
    await expect(button(page, "Show example")).toBeVisible();
    await expand();
    await expect(privateFile).toHaveCount(1);
    await expect(comparison).toHaveCount(0);
    await expect(step).not.toContainText(addition);
  }
  async function importEdit(value: unknown) {
    await privateFile.setInputFiles({
      name: "step-edit.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(value)),
    });
  }
  await importReport();
  const altered = structuredClone(matching);
  altered.edit.instruction = "Use a different source for every team.";
  await importEdit(altered);
  await expect(log.getByRole("alert")).toContainText("does not match");
  await expect(comparison).toHaveCount(0);
  await expect(step).not.toContainText(altered.edit.instruction);
  await importEdit(matching);
  await verifyComparison();
  await expect(log.getByRole("alert")).toHaveCount(0);

  await button(page, "Show example").click();
  await expect(step).toHaveCount(0);
  await importReport();
  const changedGraph = structuredClone(matching);
  const agent = changedGraph.workflow.nodes.find(
    (node: { kind: string }) => node.kind === "agent",
  );
  agent.purpose = "Replace a saved agent purpose without approval.";
  await importEdit(changedGraph);
  await expect(log.getByRole("alert")).toContainText("does not match");
  await expect(comparison).toHaveCount(0);
  await expect(step).not.toContainText(agent.purpose);
  await importEdit(matching);
  await verifyComparison();
  await button(page, "Close work log").click();
  await expect(page.getByLabel("Agent name")).toHaveValue(unsaved);
  expect(
    await page.evaluate(
      (text) =>
        [localStorage, sessionStorage].some((storage) =>
          Object.values(storage).some((value) => String(value).includes(text)),
        ),
      addition,
    ),
  ).toBe(false);
  await button(page, "Discard").click();
});

test("inspect the title repair, reject forged verification and preserve the unsaved workflow", async ({
  page,
}) => {
  const example = JSON.parse(
    readFileSync("app/agents/example-factory.json", "utf8"),
  );
  const snapshot =
    process.env.STUDIO_TEST_FACTORY === "1"
      ? JSON.parse(readFileSync("evidence/factory-report.json", "utf8"))
      : example;
  await page.goto("/agents.html#factory");
  const log = page.getByRole("dialog", { name: "Operator work log" });
  const repair = log.getByRole("region", { name: "Software repair" });
  const tests = repair.locator(".wa-title-tests");
  const decision = repair.locator(".wa-code-decision");
  async function verifyRepair({ factory } = example) {
    await expect(
      log.getByRole("heading", { name: "A job title fix needs human review" }),
    ).toBeVisible();
    await expect(log).toContainText("Verified a reversible patch for review");
    await expect(log).toContainText("Held disputed job titles");
    await expect(log).toContainText("C# Engineer");
    await expect(log).toContainText("C++ Engineer");
    await expect(repair.locator("dt")).toHaveText([
      "Postings quarantined",
      "Checks affected",
      "Proposals tested",
    ]);
    await expect(repair.locator("dd")).toHaveText(["12", "2", "2"]);
    await expect(repair.locator("time")).toHaveCount(2);
    await expect(tests.locator(":scope > .line")).toContainText(
      /Current logic.*[1-9]\d* of \d+ failed/,
    );
    await expect(tests.locator(":scope > code")).toContainText(
      "value.normalize",
    );
    await expect(tests.locator("summary")).toContainText(
      /Proposal 1.*[1-9]\d* of \d+ failed/,
    );
    await expect(tests.locator(".wa-selected-code")).toContainText(
      "Proposal 2",
    );
    await expect(tests.locator(".wa-selected-code")).toContainText(
      factory.checks + " of " + factory.checks + " passed",
    );
    await expect(tests.locator(".wa-selected-code code")).toContainText(
      /\+#|#\+/,
    );
    await expect(decision).toContainText("Patch " + factory.patch.ticket);
    await expect(decision).toContainText(factory.patch.revision);
    await expect(decision).toContainText("patch can be reversed");
    await expect(decision).toContainText("Nothing has been merged");
    await expect(repair).toContainText("1 of 1 today · 1 of 3 total");
    expect(
      await log
        .locator(".wa-scroller")
        .evaluate((d) => d.scrollWidth <= d.clientWidth),
    ).toBe(true);
  }
  await expect(log).toContainText("Offline example");
  await expect(log).toContainText("fictional run");
  await verifyRepair();
  await page.screenshot({ path: "evidence/factory.png" });
  await tests.locator("summary").click();
  await expect(tests.locator("details code")).toBeVisible();
  await expect(tests.locator("details")).toContainText(
    example.factory.proposals[0].revision,
  );
  await button(page, "Back to source example").click();
  await expect(page).toHaveURL(/#sources$/);
  await expect(repair).toHaveCount(0);
  await button(page, "Close work log").click();
  await expect(page).toHaveURL(/agents\.html$/);
  const unsaved = "Unsaved title check";
  await page.getByLabel("Agent name").fill(unsaved);
  await button(page, "Work log").click();
  await button(page, "Source example").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "See software repair").click();
  await expect(page).toHaveURL(/#factory$/);
  await verifyRepair();
  await expect(decision).toBeInViewport();
  await page.screenshot({ path: "evidence/factory-phone.png" });

  async function load(value: unknown) {
    await page.getByLabel("Open activity report").setInputFiles({
      name: "factory.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(value)),
    });
  }
  await load(snapshot);
  await expect(button(page, "Show example")).toBeVisible();
  await expect(log).toContainText(
    snapshot.mode === "example" ? "Offline example" : "Local snapshot",
  );
  await verifyRepair(snapshot);
  await load({ ...snapshot, mode: "local" });
  await expect(log).toContainText("Local snapshot");
  await expect(log).not.toContainText("fictional run");
  const invalid = structuredClone(snapshot);
  invalid.factory.patch.verified += 1;
  await load(invalid);
  await expect(log.getByRole("alert")).toContainText("unchanged");
  await expect(log).toContainText("Local snapshot");
  await verifyRepair(snapshot);
  await button(page, "Show example").click();
  await expect(repair).toHaveCount(0);
  await button(page, "Close work log").click();
  await expect(page.getByLabel("Agent name")).toHaveValue(unsaved);
  await button(page, "Discard").click();
});

test("compare daily targets with completed research and keep an unsaved workflow across report imports", async ({
  page,
}) => {
  const bundled = JSON.parse(
    readFileSync("app/agents/example-daily.json", "utf8"),
  );
  const snapshot =
    process.env.STUDIO_TEST_DAILY === "1"
      ? JSON.parse(readFileSync("evidence/daily-report.json", "utf8"))
      : bundled;
  await page.goto("/agents.html#daily");
  const log = page.getByRole("dialog", { name: "Operator work log" });
  const daily = log.getByRole("region", { name: "Daily research" });
  const previous = daily.getByRole("region", { name: "Previous days" });
  const priorDay = previous.locator(":scope > details").first();
  const actions = daily.locator(":scope > .wa-day-events");
  async function verifyPlan(report = bundled) {
    const {
      days,
      nextAt,
      daily: allowance,
      usedToday,
      total,
      used,
    } = report.daily;
    const [current, prior] = days;
    const round = report.rounds.at(-1);
    await expect(
      log.getByRole("heading", { name: "Daily research plan" }),
    ).toBeVisible();
    await expect(log.locator(".wa-checks time")).toHaveAttribute(
      "datetime",
      nextAt,
    );
    await expect(log.locator(".wa-checks")).toContainText(
      "Next check if running",
    );
    await expect(daily.locator(".wa-day-heading time")).toHaveAttribute(
      "datetime",
      current.day,
    );
    await expect(daily.locator(".wa-day-heading")).toContainText(
      "Target reached",
    );
    await expect(daily.locator(":scope > dl dt")).toHaveText([
      "Target",
      "Attempted",
      "Completed",
    ]);
    await expect(daily.locator(":scope > dl dd")).toHaveText(["2", "2", "2"]);
    await expect(daily.locator(":scope > .wa-day-choice")).toContainText(
      "Balance A and B",
    );
    await expect(daily.locator(":scope > .wa-day-choice")).toContainText(
      "Attempts · A " + current.a + " · B " + current.b,
    );
    await expect(daily.locator(":scope > .wa-day-choice")).toContainText(
      "capacity for " + current.capacity + " of " + current.waiting,
    );
    await expect(daily.locator(".wa-day-review")).toContainText(
      round.research.available +
        (round.research.available === 1 ? " packet" : " packets") +
        " available for manual review",
    );
    await expect(daily.locator(".wa-day-review")).toContainText(
      round.intake.held + " held at intake",
    );
    await expect(daily.locator(".wa-day-limit")).toContainText(
      usedToday +
        " of " +
        allowance +
        " today · " +
        used +
        " of " +
        total +
        " total",
    );
    await expect(priorDay.locator(":scope > summary time")).toHaveAttribute(
      "datetime",
      prior.day,
    );
    await expect(priorDay.locator(":scope > summary")).toContainText("Closed");
    await expect(priorDay.locator(":scope > summary")).toContainText(
      "1 of 1 attempted",
    );
    await expect(priorDay.locator(":scope > summary")).toContainText(
      "1 completed",
    );
    expect(
      await log
        .locator(".wa-scroller")
        .evaluate((d) => d.scrollWidth <= d.clientWidth),
    ).toBe(true);
  }
  await expect(log).toContainText("Offline example");
  await expect(log).toContainText("fictional companies and scripted decisions");
  await verifyPlan();
  await page.screenshot({ path: "evidence/daily.png" });
  await actions.locator("summary").click();
  const events = actions.getByRole("list", { name: "Daily activity" });
  await expect(events.getByRole("listitem")).toHaveCount(
    bundled.daily.days[0].events.length,
  );
  await expect(events.locator("time").first()).toHaveAttribute(
    "datetime",
    bundled.daily.days[0].events[0].at,
  );
  await actions.locator("summary").click();
  await priorDay.locator(":scope > summary").click();
  await expect(priorDay.locator("dd")).toHaveText(["1", "1", "1"]);
  await button(page, "Back to work log").click();
  await expect(page).toHaveURL(/#work-log$/);
  await expect(daily).toHaveCount(0);
  await button(page, "Close work log").click();
  await expect(page).toHaveURL(/agents\.html$/);

  const unsaved = "Unsaved daily review";
  await page.getByLabel("Agent name").fill(unsaved);
  await button(page, "Work log").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "See daily plan").click();
  await expect(page).toHaveURL(/#daily$/);
  await verifyPlan();
  await expect(priorDay.locator(":scope > summary")).toBeInViewport();
  await page.screenshot({ path: "evidence/daily-phone.png" });
  async function load(value: unknown) {
    await page.getByLabel("Open activity report").setInputFiles({
      name: "daily.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(value)),
    });
  }
  await load(snapshot);
  await expect(button(page, "Show example")).toBeVisible();
  await expect(log).toContainText(
    snapshot.mode === "example" ? "Offline example" : "Local snapshot",
  );
  await verifyPlan(snapshot);
  await load({ ...snapshot, mode: "local" });
  await expect(log).toContainText("Local snapshot");
  await expect(log).toContainText("This snapshot records");
  const invalid = structuredClone(snapshot);
  invalid.daily.days[0].completed += 1;
  await load(invalid);
  await expect(log.getByRole("alert")).toContainText("unchanged");
  await expect(log).toContainText("Local snapshot");
  await verifyPlan(snapshot);
  await button(page, "Show example").click();
  await expect(daily).toHaveCount(0);
  await button(page, "Close work log").click();
  await expect(page.getByLabel("Agent name")).toHaveValue(unsaved);
  await button(page, "Discard").click();
});

function watchExample() {
  const report = JSON.parse(
    readFileSync("app/agents/example-daily.json", "utf8"),
  );
  return {
    format: "studio.watch/v1",
    session: "4e0e39f5-69fb-42e6-9a09-f053fcfad217",
    seq: 1,
    written: new Date().toISOString(),
    state: "running",
    report: { ...report, mode: "local" },
  };
}

async function picker(
  page: Page,
  written: string,
  read: () => string | null | Promise<string>,
) {
  // Start with the exact file timestamp. Advance only once each read has settled.
  await page.clock.install({ time: new Date(Date.parse(written) - 3600000) });
  await page.clock.pauseAt(new Date(written));
  await page.exposeFunction("watchContents", read);
  await page.addInitScript(() => {
    Object.defineProperty(window, "showOpenFilePicker", {
      configurable: true,
      value: async () => [
        {
          async getFile() {
            const text = await (
              window as Window & { watchContents(): Promise<string | null> }
            ).watchContents();
            if (text === null)
              throw new DOMException("Read access expired", "NotAllowedError");
            return new File([text], "studio-watch.json", {
              type: "application/json",
            });
          },
        },
      ],
    });
  });
  await page.goto("/agents.html");
}

test("follow a local work log through changes, a missed heartbeat and an operator stop", async ({
  page,
}) => {
  const watch =
    process.env.STUDIO_TEST_WATCH === "1"
      ? JSON.parse(readFileSync("evidence/watch-running.json", "utf8"))
      : watchExample();
  let reads = 0;
  await picker(page, watch.written, () => {
    reads++;
    return JSON.stringify(watch);
  });
  const unsaved = "Keep my workflow change";
  await page.getByLabel("Agent name").fill(unsaved);
  await button(page, "Work log").click();
  const log = page.getByRole("dialog", { name: "Operator work log" });
  const status = log.getByRole("status");
  const review = log.locator(".wa-day-review");
  await button(page, "Follow local file").click();
  await expect(status).toContainText("Checking for updates");
  await expect(status).toContainText("Update " + watch.seq + " at");
  await expect(review).toContainText("3 packets available");
  await page.screenshot({ path: "evidence/follow.png" });

  const scroller = log.locator(".wa-scroller");
  await scroller.evaluate((el) => el.scrollTo(0, 145));
  expect(reads).toBe(1);
  await page.clock.fastForward(2000);
  await expect.poll(() => reads).toBe(2);
  watch.seq++;
  watch.state = "blocked";
  watch.report.rounds.at(-1).research.available = 1;
  await page.clock.fastForward(2000);
  await expect(status).toContainText("Operator blocked");
  await expect(review).toContainText("1 packet available");
  expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  // No new heartbeat. A previously valid file must age out on its own.
  await page.clock.fastForward(101000);
  await expect(status).toContainText("Stale file");
  watch.state = "running";
  watch.seq++;
  watch.written = await page.evaluate(() => new Date().toISOString());
  await page.clock.fastForward(2000);
  await expect(status).toContainText("Update " + watch.seq + " at");
  await expect(status).not.toContainText("Stale file");
  watch.seq++;
  watch.state = "stopped";
  await page.clock.fastForward(2000);
  await expect(status).toContainText("Operator stopped");
  await expect(button(page, "Follow local file")).toBeVisible();
  await button(page, "Close work log").click();
  await expect(page.getByLabel("Agent name")).toHaveValue(unsaved);
  await button(page, "Discard").click();
});

test("stop following on replaced, inconsistent or unreadable files and discard late reads", async ({
  page,
}) => {
  const watch = { ...watchExample(), seq: 2 };
  let read: () => string | null | Promise<string> = () => JSON.stringify(watch);
  await picker(page, watch.written, () => read());
  await button(page, "Work log").click();
  const log = page.getByRole("dialog", { name: "Operator work log" });
  const follow = button(page, "Follow local file");
  const status = log.getByRole("status");
  const review = log.locator(".wa-day-review");
  const changed = structuredClone(watch);
  changed.report.rounds.at(-1).research.available = 0;
  for (const next of [
    { ...changed, seq: 3, session: "2e4ea184-a0bb-4a60-af99-6eef8cd19dd5" },
    { ...changed, seq: 1 },
    changed, // A conflicting update with the same sequence.
    { ...changed, seq: 3, report: { ...changed.report, mode: "example" } },
    null,
  ]) {
    read = () => JSON.stringify(watch);
    await follow.click();
    await expect(status).toContainText("Checking for updates");
    read = () => next && JSON.stringify(next);
    await page.clock.fastForward(2000);
    await expect(log.getByRole("alert")).toContainText("Following stopped");
    await expect(review).toContainText("3 packets available");
    await expect(follow).toBeVisible();
  }

  let release: ((value: string) => void) | undefined;
  read = () =>
    new Promise<string>((resolve) => {
      release = resolve;
    });
  await follow.click();
  await expect.poll(() => !!release).toBe(true);
  await button(page, "Stop following").click();
  release!(JSON.stringify(changed));
  await expect(status).toHaveCount(0);
  await expect(review).toContainText("3 packets available");

  read = () => JSON.stringify(watch);
  await follow.click();
  await expect(status).toContainText("Checking for updates");
  await page.getByLabel("Open activity report").setInputFiles({
    name: "snapshot.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(changed)),
  });
  await expect(review).toContainText("0 packets available");
  await expect(status).toHaveCount(0);
  await expect(follow).toBeVisible();
  await follow.click();
  await expect(status).toContainText("Checking for updates");
  await button(page, "Show example").click();
  await expect(status).toHaveCount(0);
  await expect(log).toContainText("Offline example");
  await expect(review).toHaveCount(0);
});

test("a browser without local handle access can open the watch file once", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/agents.html#work-log");
  const log = page.getByRole("dialog", { name: "Operator work log" });
  await log.getByLabel("Open activity report").setInputFiles({
    name: "snapshot.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(watchExample())),
  });
  await expect(log.locator(".wa-day-review")).toContainText(
    "3 packets available",
  );
  await expect(log).toContainText("Local snapshot");
  await expect(log.getByRole("status")).toHaveCount(0);
  await expect(button(page, "Follow local file")).toHaveCount(0);
});

test("compare audience results and specialist tools across rounds without losing workflow edits", async ({
  page,
}) => {
  const bundled = JSON.parse(
    readFileSync("app/agents/example-audiences.json", "utf8"),
  );
  const snapshot =
    process.env.STUDIO_TEST_AUDIENCES === "1"
      ? JSON.parse(readFileSync("evidence/audiences-report.json", "utf8"))
      : bundled;
  const labels: Record<string, string> = {
    role_source: "Role evidence",
    team_owner: "Hiring owner",
    company_profile: "Company profile",
  };
  const num = (n: number) => n.toLocaleString("en-US");
  const log = page.getByRole("dialog", { name: "Operator work log" });
  const panel = log.getByRole("region", { name: "Audience comparison" });
  const note = panel.locator(".wa-audience-note");
  const rates = panel.getByRole("table", { name: "Qualification by audience" });
  const tools = panel.getByRole("table", {
    name: "Tools granted to the third specialist",
  });
  async function compare(report = bundled, index = 0) {
    const round = report.rounds[index];
    await expect(button(page, "Round " + (index + 1))).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(tools.locator('th[aria-current="true"]')).toHaveText(
      "Round " + (index + 1),
    );
    const arms = [round, round.audiences.focus, round.audiences.rest].flatMap(
      (group) => [group.A, group.B],
    );
    await expect(rates.locator("td small")).toHaveText(
      arms.map((g) => num(g.qualified) + " of " + num(g.assigned)),
    );
    await expect(rates.locator("td b")).toHaveText(
      arms.map((g) =>
        g.contacted ? ((100 * g.qualified) / g.assigned).toFixed(1) + "%" : "—",
      ),
    );
    const grants = ["focus", "rest"].flatMap((key) =>
      [0, 1].map(
        (i) =>
          report.rounds[i].audiences[key].tools
            .map((t: string) => labels[t])
            .join(" · ") || "None",
      ),
    );
    expect(grants[2]).not.toBe(grants[3]);
    await expect(tools.locator("tbody td")).toHaveText(grants);
    if (index === 0) {
      await expect(note).toContainText(
        "B led overall. A led among other eligible companies.",
      );
      await expect(note).toContainText("The next round kept control A.");
    } else {
      await expect(note).toContainText("no winner yet");
    }
    expect(
      await log
        .locator(".wa-scroller")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
  }

  await page.goto("/agents.html#audiences");
  await expect(log).toContainText("Offline example");
  await expect(log).toContainText("segments chosen before assignment");
  await compare();
  await page.screenshot({ path: "evidence/audiences.png" });
  await panel.locator("summary").click();
  const checks = panel.getByRole("table", { name: "Other eligible checks" });
  const { A, B } = bundled.rounds[0].audiences.rest;
  await expect(checks.locator("td")).toHaveText([
    ...[A, B].map((g) => num(g.contacted) + " of " + num(g.assigned)),
    ...["optOuts", "wrongTeam", "hardBounces", "contaminated"].flatMap(
      (key) => [num(A[key]), num(B[key])],
    ),
  ]);
  await button(page, "Round 2").click();
  await compare(bundled, 1);
  await button(page, "Back to work log").click();
  await expect(page).toHaveURL(/#work-log$/);
  await expect(panel).toHaveCount(0);
  await button(page, "Close work log").click();
  await expect(page).toHaveURL(/agents\.html$/);

  const unsaved = "Keep my specialist changes";
  await page.getByLabel("Agent name").fill(unsaved);
  await button(page, "Work log").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Compare audiences").click();
  await expect(page).toHaveURL(/#audiences$/);
  await compare();
  await expect(tools.locator("thead")).toBeInViewport();
  await page.screenshot({ path: "evidence/audiences-phone.png" });
  await button(page, "Round 2").click();
  await compare(bundled, 1);
  async function load(value: unknown) {
    await page.getByLabel("Open activity report").setInputFiles({
      name: "audiences.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(value)),
    });
  }
  await load(snapshot);
  await expect(button(page, "Show example")).toBeVisible();
  await compare(snapshot);
  const invalid = structuredClone(snapshot);
  invalid.rounds[0].audiences.rest.B.assigned++;
  await load(invalid);
  await expect(log.getByRole("alert")).toContainText("unchanged");
  await compare(snapshot);
  await button(page, "Show example").click();
  await expect(panel).toHaveCount(0);
  await button(page, "Close work log").click();
  await expect(page.getByLabel("Agent name")).toHaveValue(unsaved);
  await button(page, "Discard").click();
});

test("review hiring evidence, export two explicit decisions and clear the private sheet on close", async ({
  page,
}) => {
  const report = JSON.parse(
    readFileSync(
      process.env.STUDIO_TEST_PEOPLE === "1"
        ? "evidence/people-sheet.json"
        : "app/agents/example-people.json",
      "utf8",
    ),
  );
  const [first, second] = report.items;
  const people = page.getByRole("dialog", { name: "People" });
  const detail = people.getByRole("region", { name: "Hiring evidence" });
  const upload = (data: unknown) =>
    people.getByLabel("Open People sheet").setInputFiles({
      name: "sheet.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  const passage = detail.getByLabel("Supporting passage");
  const confirm = detail.getByRole("checkbox");
  const approve = button(page, "Approve match");
  const download = button(page, "Download decisions");
  const stored = () =>
    page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));

  await page.goto("/agents.html#people");
  await expect(people).toContainText("Fictional example");
  await upload(report);
  await expect(button(page, "Show example")).toBeVisible();
  await expect(detail).toContainText(first.owner);
  await expect(detail).toContainText(first.team);
  await expect(detail).toContainText(
    first.channel === "email" ? "Email" : "LinkedIn",
  );
  await expect(passage).toHaveValue(first.suggestion);
  await expect(approve).toBeDisabled();
  await expect(download).toBeDisabled();
  await page.screenshot({ path: "evidence/people-review.png" });
  for (const [i, proof] of first.proof.entries()) {
    const source = detail.locator(".pe-source").nth(i);
    await source.locator("summary").click();
    await expect(source).toContainText(proof.source);
    await expect(source).toContainText(proof.publisher);
    await source.locator("summary").click();
  }
  const permission = detail.locator(".pe-source").nth(2);
  await permission.locator("summary").click();
  await expect(permission).toContainText(first.route.source);
  await permission.locator("summary").click();
  await passage.fill("This passage does not occur in the hiring evidence.");
  await expect(detail.getByRole("alert")).toContainText("copied exactly");
  await expect(confirm).toBeDisabled();
  await expect(approve).toBeDisabled();
  await detail.getByText("Read the full posting").click();
  await expect(detail).toContainText(first.postingUrl);
  await expect(people.getByRole("link")).toHaveCount(0);
  await detail
    .getByLabel("Posting description")
    .evaluate((node: HTMLTextAreaElement, text: string) => {
      const start = node.value.indexOf(text);
      node.setSelectionRange(start, start + text.length);
    }, first.suggestion);
  await button(page, "Use selected text").click();
  await expect(passage).toHaveValue(first.suggestion);
  await detail.getByText("Read the full posting").click();
  await confirm.check();
  await approve.click();
  await expect(detail).toContainText(second.company);
  await expect(confirm).not.toBeChecked();
  await button(page, "Decline").click();
  await expect(people).toContainText(
    "2 of " + report.items.length + " decided",
  );
  page.once("dialog", (d) => void d.dismiss());
  await button(page, "Close People").click();
  await expect(people).toBeVisible();
  const malformed = structuredClone(report);
  malformed.items[0].proof[1] = malformed.items[0].proof[0];
  await upload(malformed);
  await expect(people.getByRole("alert")).toContainText("queue is unchanged");
  const received = page.waitForEvent("download");
  await download.click();
  const file = await received;
  expect(file.suggestedFilename()).toBe("people-decisions.json");
  const content = readFileSync(await file.path(), "utf8");
  expect(JSON.parse(content)).toEqual({
    format: "studio.role-decisions/v1",
    mode: "example",
    mission: report.mission,
    items: [
      { seal: first.seal, decision: "approve", quote: first.suggestion },
      { seal: second.seal, decision: "decline" },
    ],
  });
  writeFileSync("evidence/people-decisions.json", content);
  await expect(people).toContainText(
    "Example only. These decisions cannot be applied to a mission.",
  );
  await button(page, "Close People").click();
  await expect(page).toHaveURL(/agents\.html$/);

  if (process.env.STUDIO_TEST_PEOPLE_LOCAL === "1") {
    // This sheet comes from an isolated CLI with a new database and fictional inputs.
    const local = JSON.parse(
      readFileSync("evidence/people-local.json", "utf8"),
    );
    expect(local.mode).toBe("local");
    await button(page, "People").click();
    await upload(local);
    await expect(people).toContainText("Private sheet");
    await expect(detail).toContainText(first.owner);
    await confirm.check();
    await approve.click();
    await expect(detail).toContainText(second.owner);
    await button(page, "Decline").click();
    const pending = page.waitForEvent("download");
    await download.click();
    const exported = await pending;
    await exported.saveAs("evidence/people-local-decisions.json");
    await expect(people).toContainText(
      "apply-roles mission.json people-decisions.json",
    );
    await button(page, "Close People").click();
  }

  const unsaved = "Keep this agent name";
  await page.getByLabel("Agent name").fill(unsaved);
  const before = await stored();
  await button(page, "People").click();
  await expect(page).toHaveURL(/#people$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(people).toContainText("0 of ");
  await expect(download).toBeDisabled();
  await expect(people.getByLabel("Choose a role")).toBeVisible();
  await expect(approve).toBeInViewport();
  for (const area of [people, detail]) {
    expect(await area.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
  }
  await page.screenshot({ path: "evidence/people-phone.png" });
  await people.getByLabel("Choose a role").selectOption("1");
  const privateSheet = structuredClone(report);
  privateSheet.mode = "local";
  const marker = "Private fictional owner";
  privateSheet.items[0].owner = marker;
  function stamp(at: number) {
    privateSheet.asOf = new Date(at).toISOString();
    for (const item of privateSheet.items) {
      item.expires = new Date(at + 3600000).toISOString();
      item.route.at = privateSheet.asOf;
      for (const proof of item.proof) proof.at = privateSheet.asOf;
      const { seal, ...fields } = item;
      item.seal = createHash("sha256")
        .update(JSON.stringify([privateSheet.mission, fields]))
        .digest("hex");
    }
  }
  stamp(Date.now() - 86400000);
  await upload(privateSheet);
  await expect(people.getByRole("alert")).toContainText("expired");
  await expect(people).not.toContainText(marker);
  stamp(Date.now() - 1000);
  const altered = structuredClone(privateSheet);
  altered.items[0].owner = "Unverified alternate";
  await upload(altered);
  await expect(people.getByRole("alert")).toContainText("evidence changed");
  await expect(people).not.toContainText("Unverified alternate");
  await upload(privateSheet);
  await expect(people).toContainText("Private sheet");
  await expect(detail).toContainText(marker);
  await expect(people.getByRole("link")).toHaveCount(0);
  expect(await stored()).toBe(before);
  await button(page, "Close People").click();
  await expect(people).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(marker);
  await button(page, "People").click();
  await expect(people).toContainText("Fictional example");
  await expect(people).not.toContainText(marker);
  await button(page, "Close People").click();
  expect(await stored()).toBe(before);
  await expect(page.getByLabel("Agent name")).toHaveValue(unsaved);
  await button(page, "Discard").click();
});

test("review hiring evidence totals in Work log without private records", async ({
  page,
}) => {
  const fresh =
    process.env.STUDIO_TEST_PEOPLE === "1" &&
    existsSync("evidence/people-report.json");
  const report = JSON.parse(
    readFileSync(
      fresh ? "evidence/people-report.json" : "app/agents/example-boards.json",
      "utf8",
    ),
  );
  if (!fresh)
    report.discovery.people = {
      checked: 28,
      ready: 7,
      approved: 5,
      declined: 1,
      missing: 3,
      ambiguous: 2,
      expired: 4,
      unproven: 5,
      restricted: 1,
    };
  const totals = report.discovery.people;
  await page.goto("/agents.html#work-log");
  const log = page.getByRole("dialog", { name: "Operator work log" });
  const load = () =>
    log.getByLabel("Open activity report").setInputFiles({
      name: "report.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(report)),
    });
  await load();
  const panel = log.getByRole("region", { name: "People checks" });
  const sources = log.locator(".wa-discovery");
  if (fresh) {
    await expect(log).toContainText("Hiring matches need review");
    await expect(log).toContainText("Reviewed 2 hiring matches");
  }
  await expect(sources).toBeVisible();
  if ((await sources.getAttribute("open")) === null)
    await sources.locator("summary").first().click();
  await expect(panel).toContainText(
    totals.checked.toLocaleString("en-US") + " companies checked",
  );
  await expect(panel).toContainText(
    totals.ready.toLocaleString("en-US") + " ready for review",
  );
  await expect(panel).toContainText(
    totals.approved.toLocaleString("en-US") + " approved",
  );
  expect(await panel.locator("dt").count()).toBe(
    ["missing", "ambiguous", "expired", "unproven", "restricted"].filter(
      (k) => totals[k] > 0,
    ).length,
  );
  totals.checked++;
  await load();
  await expect(log.getByRole("alert")).toContainText("unchanged");
});
