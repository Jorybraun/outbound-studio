import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { adapterSource } from "./feed";
import { digest } from "./graph";

// The patch family is fixed in reviewed code. Only a checked column identifier
// can vary. There is no prompt, repository selector, shell or path in Eve's tools.
function git(root: string, ...args: string[]) {
  return execFileSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    stdio: "pipe",
    timeout: 30000,
  });
}
function regression(alias: string, moduleName: string) {
  return [
    'import assert from "node:assert/strict";',
    'import { normalizeOpening } from "./' + moduleName + '.mts";',
    "const key=" + JSON.stringify(alias) + ";",
    'const row={ id:"example", company:"Fictional workshop", [key]:"Engineer", evidence:{hold:{status:"blocked"}} };',
    'assert.equal(Object.hasOwn(row,"opening"), false);',
    "const fixed=normalizeOpening(row);",
    'assert.deepEqual(fixed,{id:row.id,company:row.company,evidence:row.evidence,opening:"Engineer"});',
    'assert.equal(Object.hasOwn(row,"opening"),false);',
    'assert.throws(()=>normalizeOpening({...row,opening:"Existing"}));',
    'assert.throws(()=>normalizeOpening({...row,[key]:" "}));',
    "assert.throws(()=>normalizeOpening({}));",
    'console.log("Reproduced missing opening. Mapping, hold preservation and rejection checks passed.");',
    "",
  ].join("\n");
}

export function reviewAdapter(
  alias: string,
  project = resolve(__dirname, "../.."),
) {
  const source = adapterSource(alias);
  const key = digest(source).slice(0, 12);
  const ticket = "OS-017-" + key;
  const base = git(project, "rev-parse", "HEAD").trim();
  const root = mkdtempSync(join(tmpdir(), "studio-" + key + "-"));
  const tree = join(root, "review");
  const folder = "integrations/eve/adapters";
  const file = "opening-" + key;
  const test = folder + "/" + file + ".test.mts";
  const patch = join(root, ticket + ".patch");
  git(project, "worktree", "add", "--detach", tree, base);
  const change =
    "\n## " +
    ticket +
    " · Recover a renamed opening field\n\n" +
    "Owner — Studio operator. Review worktree only. Given one approved " +
    alias +
    " column, restore opening without changing the source, company identity or hold. " +
    "Only this ticket and " +
    folder +
    "/" +
    file +
    "{,.test}.mts may change.\n\n" +
    "Run the regression on Node 24 or later with `node " +
    test +
    "`. Verify the original row lacks opening, the adapted row preserves a hold, and missing, empty and colliding fields stop. " +
    "Review the patch before merge. To roll back, keep the original base " +
    base +
    " and disable the proposed adapter.\n";
  appendFileSync(join(tree, "TICKETS.md"), change);
  mkdirSync(join(tree, folder), { recursive: true });
  const module = folder + "/" + file + ".mts";
  writeFileSync(join(tree, module), source, { flag: "wx" });
  const code = regression(alias, file);
  writeFileSync(join(tree, test), code, { flag: "wx" });
  const result = execFileSync(process.execPath, [test], {
    cwd: tree,
    stdio: "pipe",
    encoding: "utf8",
    timeout: 10000,
  });
  if (
    !result.includes("checks passed") ||
    readFileSync(join(tree, module), "utf8") !== source ||
    readFileSync(join(tree, test), "utf8") !== code
  )
    throw Error("Adapter replay failed.");
  git(tree, "add", "--intent-to-add", "--", module, test);
  git(tree, "diff", "--check", "--", "TICKETS.md", module, test);
  const diff = git(
    tree,
    "diff",
    "--no-ext-diff",
    "--",
    "TICKETS.md",
    module,
    test,
  );
  if (!diff.includes("normalizeOpening")) throw Error("No reviewed change.");
  writeFileSync(patch, diff, { flag: "wx", mode: 0o600 });
  git(project, "apply", "--check", patch);
  return {
    ticket,
    revision: digest(diff),
    base,
    tree,
    patch,
    check: result.trim(),
  };
}
