import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { reviewAdapter } from "./factory";

test("a generated adapter reproduces the defect and passes regression in an isolated Git worktree", () => {
  const root = mkdtempSync(join(tmpdir(), "factory-origin-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" });
  git("init", "-q");
  writeFileSync(join(root, "TICKETS.md"), "# Synthetic repair tickets\n");
  git("add", "TICKETS.md");
  git(
    "-c",
    "user.name=Studio fixture",
    "-c",
    "user.email=local@example.invalid",
    "commit",
    "-qm",
    "Fixture",
  );
  const base = git("rev-parse", "HEAD").trim();
  const result = reviewAdapter("jobTitle", root);
  assert.equal(result.base, base);
  assert.match(result.check, /hold preservation/);
  assert.match(readFileSync(result.patch, "utf8"), /jobTitle/);
  assert.doesNotMatch(readFileSync(result.patch, "utf8"), /\/Users\//);
  git("apply", "--check", result.patch);
  assert.equal(git("status", "--porcelain"), "");
  assert.equal(git("rev-parse", "HEAD").trim(), base);
  assert.throws(() => reviewAdapter("evidence", root));
  assert.throws(() => reviewAdapter("bad field", root));
  assert.equal(
    git("worktree", "list", "--porcelain").split("worktree ").length,
    3,
  );
});
