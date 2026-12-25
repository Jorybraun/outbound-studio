import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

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
  await page
    .getByLabel("Import JSON")
    .setInputFiles({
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
