import { test, expect } from "@playwright/test";
test("edit, inspect the live graph, recover from lint, approve only the edited copy and replay", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("response", (r) => {
    if (r.status() === 404) errors.push(new URL(r.url()).pathname);
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("422"))
      errors.push(m.text().slice(0, 180));
  });
  await page.goto("/#Northwind");
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(page.getByText("System prompt", { exact: true })).toBeVisible();
  await page.waitForTimeout(750);
  await page.screenshot({ path: "evidence/canvas.png" });
  await page
    .getByRole("combobox", { name: "Model", exact: true })
    .selectOption("Short template");
  await page
    .locator("#systemPrompt")
    .fill("Hi {{first}}, how is hiring at {{company}}?");
  await btn("pilot_copy").click();
  await btn("Save changes").click();
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await page.getByTitle("Toggle theme").click();
  await btn("Run lead").click();
  await expect
    .poll(
      () => page.locator('[data-step="research_team"].running').isVisible(),
      { intervals: [35] },
    )
    .toBe(true);
  await page.screenshot({ path: "evidence/running.png" });
  await expect(btn("Approve draft")).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Email", exact: true }),
  ).toHaveValue("Hi Ada, how is hiring at Northwind?");
  await page.screenshot({ path: "evidence/review.png" });
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("I hope this email finds you well.");
  await btn("Approve draft").click();
  await expect(page.locator("main [role=alert]")).toContainText("Fix email");
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("Hi Ada, can I share a role brief?");
  await btn("Config").click();
  await page.getByRole("button", { name: /Live trace/ }).click();
  await expect(
    page.getByRole("textbox", { name: "Email", exact: true }),
  ).toHaveValue("Hi Ada, can I share a role brief?");
  await btn("Approve draft").click();
  await expect(page.getByText("Approved draft", { exact: true })).toBeVisible();
  await expect(page.locator(".node.done")).toHaveCount(6);
  await expect(page.locator(".review")).toContainText(
    "Hi Ada, can I share a role brief?",
  );
  await btn("Trace").click();
  await page.waitForTimeout(420);
  await page.screenshot({ path: "evidence/done.png" });
  const slider = page.getByRole("slider");
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(page.locator(".node.done")).toHaveCount(0);
  await page.getByTitle("Replay", { exact: true }).click();
  await expect(page.locator(".node.done")).toHaveCount(6);
  await page.reload();
  await page.getByTitle("Run history").click();
  await page.locator(".results button").first().click();
  await expect(page.getByText("Historical copy · Read only")).toBeVisible();
  await expect(btn("Approve draft")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("step, pause, stop, change workspace, generate and inspect a held account", async ({
  page,
}) => {
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/#Northwind");
  await btn("Step").click();
  await expect(btn("Resume")).toBeVisible();
  await expect(page.locator(".node.done")).toHaveCount(1);
  await btn("Resume").click();
  await expect
    .poll(
      () => page.locator('[data-step="enrich_owner"].running').isVisible(),
      { intervals: [35] },
    )
    .toBe(true);
  await btn("Pause").click();
  await expect(btn("Resume")).toBeVisible();
  await btn("Stop").click();
  await btn("Edit workflow").click();
  await btn("PIPEY").click();
  await page.getByPlaceholder("Workspace name").fill("Test system");
  await btn("Create system").click();
  await expect(btn("Test system")).toBeVisible();
  await btn("Generate").click();
  await page
    .getByPlaceholder(/Research open/)
    .fill(
      "Include an extra approval step if no roles were found and write a short email.",
    );
  await btn("Update workflow").click();
  await expect(page.locator(".node")).toHaveCount(7);
  await expect(
    page.getByRole("combobox", { name: "Run this step" }),
  ).toHaveValue("missing_roles");
  await page.waitForTimeout(500);
  await page.screenshot({ path: "evidence/conditional.png" });
  await btn("Run lead").click();
  await expect(btn("Approve draft")).toBeVisible();
  await expect(page.locator(".node.skipped")).toHaveCount(1);
  await page.getByRole("button", { name: "Stop", exact: true }).first().click();
  await btn("Edit workflow").click();
  await page.locator("button.lead").click();
  await page.getByRole("button", { name: /Held Labs/ }).click();
  await btn("Run lead").click();
  await expect(page.locator(".notice")).toContainText("suppression");
  await expect(page.locator(".node.done")).toHaveCount(0);
});
test("mobile inspector and canvas fit", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#Northwind");
  await expect(page.locator(".node")).toHaveCount(6);
  await page.waitForTimeout(700);
  await page.screenshot({ path: "evidence/mobile.png" });
  await page.locator('[data-step="draft_copy"]').click();
  await expect(page.locator("#systemPrompt")).toBeVisible();
  await page.screenshot({ path: "evidence/mobile-config.png" });
  await page.getByTitle("Close inspector").click();
  await expect(page.locator("aside")).toHaveCount(0);
});
