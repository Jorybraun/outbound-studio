import { execFileSync, spawnSync } from "node:child_process";
import {
  unlinkSync,
  rmdirSync,
  lstatSync,
  realpathSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { digest } from "./graph";
import type { Program } from "../../app/agents/factory";
import {
  baseline,
  checks,
  emit,
  evaluate,
  policyPath,
  regression,
} from "./factory-compiler";

const git = (root: string, ...args: string[]) =>
  execFileSync(
    "git",
    [
      "-C",
      root,
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "core.fsmonitor=false",
      ...args,
    ],
    {
      encoding: "utf8",
      stdio: "pipe",
      timeout: 20000,
      env: {
        PATH: process.env.PATH,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_TERMINAL_PROMPT: "0",
      },
    },
  );
export const projectRoot = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(path, "utf8");
function checkedPath(root: string, path: string) {
  let p = root;
  for (const part of path.split("/")) {
    p = join(p, part);
    if (lstatSync(p).isSymbolicLink())
      throw Error("Refuse an indirect review path.");
  }
  return p;
}
export function pinnedBase(project: string) {
  const base = git(project, "rev-parse", "HEAD").trim();
  if (!/^[0-9a-f]{40,64}$/.test(base)) throw Error("Missing review base.");
  const source = baseline().source;
  if (
    read(checkedPath(project, policyPath)) !== source ||
    git(project, "show", base + ":" + policyPath) !== source
  )
    throw Error("Commit or restore the exact title policy before review.");
  return base;
}

function replay(tree: string, test: string, failed: number) {
  const run = spawnSync(
    process.execPath,
    [
      "--permission",
      "--allow-fs-read=" + realpathSync(join(tree, test)),
      "--allow-fs-read=" + realpathSync(join(tree, policyPath)),
      test,
    ],
    {
      cwd: tree,
      timeout: 6000,
      env: {},
      encoding: "utf8",
      stdio: "pipe",
      maxBuffer: 65536,
    },
  );
  if (
    run.error ||
    run.status !== (failed ? 1 : 0) ||
    run.stdout.trim() !== JSON.stringify({ checks: checks.length, failed })
  )
    throw Error("Independent regression run disagreed.");
}

export function stageReview(
  project: string,
  base: string,
  id: string,
  steps: Program,
  current: () => boolean,
) {
  const input = baseline(),
    candidate = evaluate(steps),
    source = emit(steps);
  if (
    !/^[0-9a-f]{10}$/.test(id) ||
    candidate.failed ||
    !input.failed ||
    pinnedBase(project) !== base ||
    !current()
  )
    throw Error("No reproducible authorized change.");
  const ticket = "OS-034-" + id,
    root = mkdtempSync(join(tmpdir(), "studio-code-"));
  const tree = join(root, "review"),
    patch = join(root, ticket + ".patch");
  const folder = "integrations/eve/repairs",
    test = folder + "/" + ticket + ".test.mjs",
    plan = folder + "/" + ticket + ".md";
  try {
    git(project, "worktree", "add", "--detach", tree, base);
    const file = checkedPath(tree, policyPath);
    if (read(file) !== input.source) throw Error("Review base differs.");
    mkdirSync(join(tree, folder), { recursive: true });
    checkedPath(tree, folder);
    const memo = [
      "# " +
        ticket +
        " · Keep distinct programming languages separate in job search",
      "",
      "Owner — Studio operator. Review only. Base " + base + ".",
      "Limit edits to " + policyPath + ", " + test + " and this ticket.",
      "C++, C# and C can currently collapse to one search key. Keep each distinct. Preserve Unicode compatibility, lowercase words and punctuation boundaries. Do not change eligibility or any outbound permissions.",
      "",
      "Run node " +
        test +
        " on Node 24 or later. Before the change, " +
        input.failed +
        " of " +
        checks.length +
        " normalization cases must fail. After the change all must pass. Check the broader discovery tests before merging.",
      "",
      "The live checkout has not changed. To reject this proposal leave the base untouched. To undo it after application, reverse only the reviewed patch against its matching revision.",
      "",
    ].join("\n");
    const suite = regression();
    writeFileSync(join(tree, plan), memo, { flag: "wx", mode: 0o600 });
    writeFileSync(join(tree, test), suite, { flag: "wx", mode: 0o600 });
    replay(tree, test, input.failed);
    if (!current()) throw Error("Authorization changed.");
    writeFileSync(file, source);
    replay(tree, test, 0);
    const paths = [policyPath, test, plan];
    if (
      read(file) !== source ||
      read(join(tree, test)) !== suite ||
      read(join(tree, plan)) !== memo
    )
      throw Error("Unexpected review edits.");
    git(tree, "add", "--intent-to-add", "--", test, plan);
    git(tree, "diff", "--check", "--", ...paths);
    const diff = git(
      tree,
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--",
      ...paths,
    );
    if (!diff.includes("titleKey") || diff.split("diff --git ").length !== 4)
      throw Error("Unexpected review scope.");
    writeFileSync(patch, diff, { flag: "wx", mode: 0o600 });
    if (!current() || pinnedBase(project) !== base)
      throw Error("Stale review.");
    git(project, "apply", "--check", patch);
    git(tree, "apply", "--reverse", "--check", patch);
    return {
      ticket,
      tree,
      patch,
      base,
      revision: candidate.revision,
      diffDigest: digest(diff),
      verified: checks.length,
      reversible: true as const,
    };
  } catch (error) {
    discardReview(project, { tree, patch });
    throw error;
  }
}

// Only called with paths allocated above during the current invocation.
// A review handed off to the operator is never removed by this routine.
export function discardReview(
  project: string,
  { tree, patch }: { tree: string; patch: string },
) {
  try {
    git(project, "worktree", "remove", "--force", tree);
  } catch {}
  try {
    unlinkSync(patch);
  } catch {}
  try {
    rmdirSync(resolve(tree, ".."));
  } catch {}
}
export type Review = ReturnType<typeof stageReview>;
export function inspectReview(project: string, review: Review) {
  const path = checkedPath(review.tree, policyPath);
  const diff = read(review.patch);
  if (
    digest(diff) !== review.diffDigest ||
    pinnedBase(project) !== review.base ||
    git(review.tree, "rev-parse", "HEAD").trim() !== review.base ||
    git(
      review.tree,
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--",
      policyPath,
      "integrations/eve/repairs/",
    ) !== diff ||
    digest(read(path)).slice(0, 10) !== review.revision
  )
    throw Error("Review artifact or source has changed.");
  git(project, "apply", "--check", review.patch);
  git(review.tree, "apply", "--reverse", "--check", review.patch);
  return review;
}

// The tutorial uses a local repository containing the real policy file only.
// It has no remote, secrets, hooks, application checkout or operator database.
export function fixtureProject() {
  const root = mkdtempSync(join(tmpdir(), "studio-policy-"));
  git(root, "init", "-q");
  mkdirSync(join(root, "integrations/eve"), { recursive: true });
  writeFileSync(join(root, policyPath), baseline().source, { flag: "wx" });
  git(root, "add", "--", policyPath);
  git(
    root,
    "-c",
    "user.name=Studio fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "-qm",
    "Isolated title policy",
  );
  return root;
}
