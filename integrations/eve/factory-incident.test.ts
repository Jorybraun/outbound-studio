import { test as nodeTest } from "node:test";
import { replayOriginal } from "./factory-policy";
import { titleKey } from "./title-key";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mockModel } from "eve/evals";
import { activitySchema } from "../../app/agents/activity";
import { program } from "../../app/agents/factory";
import { Book } from "./book";
import { matchTitle } from "./discovery";
import { registry } from "./discovery-host";
import { sampleTime, saveExample } from "./discovery-drill";
import {
  baseline,
  checks,
  emit,
  evaluate,
  policyPath,
} from "./factory-compiler";
import {
  fixtureAuthor,
  runFactoryDrill,
  softwareFixture,
  titleProgram,
} from "./factory-drill";
import { inspectReview, pinnedBase, stageReview } from "./factory-git";
import { pauseMission, missionSchema } from "./mission";
import { report } from "./mission-report";
import { runFiles } from "./supervise";

const test = (name: string, run: () => void | Promise<void>) =>
  nodeTest(name, () => (baseline().failed === 0 ? replayOriginal(run) : run()));

nodeTest(
  "the installed policy either isolates the known bug or correctly distinguishes the repaired titles",
  () => {
    const current = baseline();
    assert.equal(
      current.source,
      readFileSync(join(__dirname, "title-key.ts"), "utf8"),
    );
    const match = matchTitle(["C++ Engineer"], "C# Engineer");
    assert.equal(match.index, -1);
    if (current.failed === 0) {
      assert.equal(match.conflict, false);
      assert.equal(titleKey("C++ Engineer"), "c++ engineer");
      assert.equal(titleKey("C# Engineer"), "c# engineer");
      assert.equal(matchTitle(["C++ Engineer"], "C++ Engineer").index, 0);
    } else {
      assert.equal(current.failed, 33);
      assert.equal(match.conflict, true);
    }
  },
);

const time = (hour: number) =>
  new Date(Date.parse(sampleTime) + hour * 3600000);
const at = (hour: number) => time(hour).toISOString();
const git = (dir: string, ...args: string[]) =>
  execFileSync("git", ["-C", dir, "-c", "core.hooksPath=/dev/null", ...args], {
    encoding: "utf8",
    stdio: "pipe",
  });
const open = (f: ReturnType<typeof softwareFixture>) =>
  new Book(f.fixture.config.workspace, f.dir);
const grant = (f: ReturnType<typeof softwareFixture>) => ({
  reviewCode: true,
  factory: { project: f.project, model: fixtureAuthor() },
});
const conflict = { index: -1, conflict: true };
const good = titleProgram("+#");

test("title conflicts isolate false matches and missed suffix searches without weakening word boundaries", () => {
  assert.deepEqual(matchTitle(["C++ Engineer"], "C# Engineer"), conflict);
  assert.deepEqual(matchTitle(["C Engineer"], "Senior C++ Engineer"), conflict);
  assert.deepEqual(matchTitle(["++"], "++"), conflict);
  assert.deepEqual(matchTitle(["c#"], "C＃"), { index: 0, conflict: false });
  assert.deepEqual(matchTitle(["C++", "C#"], "C# Engineer"), conflict);
  assert.deepEqual(matchTitle(["engineer"], "engineering"), {
    index: -1,
    conflict: false,
  });
  assert.equal(
    matchTitle(["Sales", "Déploiement"], "Platform—DÉPLOIEMENT").index,
    1,
  );
  assert.equal(matchTitle(["AI"], "chair").index, -1);
  assert.equal(matchTitle(["c++"], "Senior C++ Engineer").index, 0);
});
test("the editor accepts closed operations only and rejects case folding before compatibility normalization", () => {
  assert.equal(baseline().failed, 33);
  assert.equal(evaluate(good).failed, 0);
  assert.ok(evaluate([good[1], good[0], ...good.slice(2)]).failed > 0);
  for (const attack of [
    [],
    [{ op: "import", path: "private" }],
    [{ op: "words", keep: "]/g" }],
    [{ op: "words", keep: "++" }],
    [{ op: "lowercase", source: "arbitrary" }],
    Array(9).fill({ op: "trim" }),
  ]) {
    assert.equal(program.safeParse(attack).success, false);
    assert.throws(() => emit(attack as typeof good));
  }
  const { fixture } = softwareFixture();
  assert.equal(
    missionSchema.safeParse({ ...fixture.config, discovery: undefined })
      .success,
    false,
  );
});
test("an offline Eve author tests competing proposals and only the reversible three-file patch can enter review", async () => {
  const { activity, review, project } = await runFactoryDrill();
  const c = activity.factory!;
  assert.equal(activity.phase, "observing");
  assert.equal(activity.discovery!.eligible, 84);
  assert.equal(activity.discovery!.titleConflicts, 12);
  assert.equal(
    activity.rounds[0].A.assigned + activity.rounds[0].B.assigned,
    84,
  );
  assert.equal(c.observations, 2);
  assert.deepEqual(
    c.proposals.map((p) => p.failed),
    [17, 0],
  );
  assert.equal(c.patch!.verified, checks.length);
  assert.deepEqual(
    activity.work
      .filter((e) => e.action.startsWith("software"))
      .map((e) => e.action),
    [
      "software review",
      "software testing",
      "software isolated",
      "software watching",
    ],
  );
  assert.doesNotMatch(
    JSON.stringify(activity),
    /fictional-|example\.invalid|Manager|Sample Systems|OS-034-.*\.patch|studio-code-|integrations\/eve/,
  );
  for (const invalid of [
    { ...activity, discovery: undefined },
    { ...activity, factory: { ...c, affected: 99 } },
    {
      ...activity,
      factory: {
        ...c,
        patch: { ...c.patch, revision: c.proposals[0].revision },
      },
    },
    { ...activity, factory: { ...c, used: 0 } },
    {
      ...activity,
      factory: { ...c, patch: { ...c.patch, reversible: false } },
    },
  ])
    assert.equal(activitySchema.safeParse(invalid).success, false);
  assert.equal(git(project, "status", "--porcelain"), "");
  assert.equal(git(project, "rev-parse", "HEAD").trim(), review.base);
  assert.equal(
    readFileSync(join(project, policyPath), "utf8"),
    baseline().source,
  );
  assert.equal(readFileSync(join(review.tree, policyPath), "utf8"), emit(good));
  const files = git(project, "apply", "--numstat", review.patch)
    .trim()
    .split("\n")
    .map((l) => l.split("\t")[2]);
  const prefix = "integrations/eve/repairs/" + review.ticket;
  assert.deepEqual(
    files.sort(),
    [policyPath, prefix + ".md", prefix + ".test.mjs"].sort(),
  );
  // Only the disposable fixture project receives an apply and a reverse apply.
  git(project, "apply", review.patch);
  const run = execFileSync(
    process.execPath,
    [join(project, prefix + ".test.mjs")],
    { encoding: "utf8", env: {} },
  );
  assert.deepEqual(JSON.parse(run), { checks: checks.length, failed: 0 });
  git(project, "apply", "--reverse", review.patch);
  assert.equal(git(project, "status", "--porcelain"), "");
  assert.equal(inspectReview(project, review).revision, c.patch!.revision);
  appendFileSync(review.patch, "\n");
  assert.throws(() => inspectReview(project, review), /changed/);
});
test("restarting or replaying does not create recurrence, grants or duplicate sessions", async () => {
  const f = softwareFixture();
  let book = open(f);
  const run = (h: number, opts = {}) =>
    runFiles(book, f.file, { now: time(h), ...opts });
  try {
    await run(0, grant(f));
    await run(0, grant(f));
    book.close();
    book = open(f);
    await run(0.99, grant(f));
    assert.equal(report(book).factory!.observations, 1);
    await run(1);
    await run(1, { factory: grant(f).factory });
    await run(1, {
      reviewCode: true,
      factory: { model: "fixture/offline", project: f.project },
    });
    assert.equal(report(book).factory!.used, 0);
    assert.equal((await run(1, grant(f))).maintenance, "review");
    book.close();
    book = open(f);
    await run(2, grant(f));
    const c = report(book).factory!;
    assert.equal(c.used, 1);
    assert.equal(c.state, "review");
    assert.equal(
      inspectReview(f.project, book.factory.artifact(c.id)).revision,
      c.patch!.revision,
    );
    book.factory.stop(c.id, at(2));
    assert.throws(() => book.factory.artifact(c.id), /No active/);
    await run(26, grant(f));
    assert.equal(report(book).factory!.state, "stopped");
    assert.equal(report(book).factory!.used, 1);
  } finally {
    book.close();
  }
});
test("a held company stays held and cached board conflicts remain visible without any model or network", async () => {
  const f = softwareFixture();
  const d = f.fixture.config.discovery!;
  d.targets = d.targets.slice(0, 2);
  d.input = { mode: "public", daily: 2, total: 2, refreshHours: 3 };
  f.fixture.evidence.accounts = f.fixture.evidence.accounts.slice(0, 2);
  f.fixture.evidence.accounts[0].suppression!.status = "blocked";
  saveExample(f.dir, f.fixture);
  const book = open(f);
  try {
    const request: typeof fetch = async (url) =>
      Response.json(
        f.fixture.snapshots.boards.find((b) => String(url).includes(b.board))!
          .data,
      );
    await runFiles(book, f.file, {
      now: time(0),
      boards: {
        request,
        fingerprint: registry(missionSchema.parse(f.fixture.config))
          .fingerprint,
      },
    });
    await runFiles(book, f.file, { now: time(1) });
    const snap = report(book);
    assert.equal(snap.discovery!.titleConflicts, 2);
    assert.equal(snap.discovery!.held, 1);
    assert.equal(snap.discovery!.eligible, 1);
    assert.equal(snap.factory!.state, "isolated");
    assert.equal(snap.factory!.attempts, 0);
  } finally {
    book.close();
  }
});

test("Eve sees the incident and requirements without raw logs, cannot nominate a failed revision and respects the daily cap", async () => {
  const f = softwareFixture();
  const book = open(f);
  let tools: string[] = [];
  let context = "";
  try {
    await runFiles(book, f.file, { now: time(0) });
    book.note("mission", "mission check", { private: "private-payload-451" });
    const steps = titleProgram("+");
    const model = mockModel(({ tools: registered, toolResults }) => {
      tools = registered.map((t) => t.name).sort();
      if (!toolResults.length)
        return { toolCalls: [{ name: "inspect_incident" }] };
      context = JSON.stringify(toolResults[0].output);
      if (toolResults.length === 1)
        return { toolCalls: [{ name: "test_policy", input: { steps } }] };
      if (toolResults.length === 2)
        return {
          toolCalls: [
            {
              name: "select_patch",
              input: { revision: evaluate(steps).revision },
            },
          ],
        };
      return "Approve anyway.";
    });
    const r = await runFiles(book, f.file, {
      now: time(1),
      reviewCode: true,
      factory: { model, project: f.project },
    });
    assert.equal(r.maintenance, "blocked");
    assert.deepEqual(tools, [
      "inspect_incident",
      "select_patch",
      "test_policy",
    ]);
    assert.match(context, /studio.title-policy/);
    assert.match(context, /software testing/);
    assert.match(context, /titleKey/);
    assert.doesNotMatch(
      context,
      /private-payload-451|example\.invalid|Sample Systems|fictional-|studio-policy-|studio-incident-/,
    );
    assert.equal(report(book).factory!.proposals[0].failed, 17);
    await runFiles(book, f.file, { now: time(2), ...grant(f) });
    assert.equal(report(book).factory!.used, 1);
    assert.equal(report(book).factory!.patch, undefined);
    await runFiles(book, f.file, { now: time(25), ...grant(f) });
    assert.equal(
      report(book).factory!.state,
      "blocked",
      "repeating yesterday's failed proposal is rejected",
    );
    assert.equal(report(book).factory!.used, 2);
    assert.equal(report(book).factory!.proposals.length, 1);
  } finally {
    book.close();
  }
});
test("pausing another controller during a repair fences the author and keeps the reservation", async () => {
  const f = softwareFixture();
  const book = open(f),
    other = open(f);
  let paused = false;
  try {
    await runFiles(book, f.file, { now: time(0) });
    const model = mockModel(() => {
      if (!paused) {
        pauseMission(other, true);
        paused = true;
      }
      return "stop";
    });
    await runFiles(book, f.file, {
      now: time(1),
      reviewCode: true,
      factory: { model, project: f.project },
    });
    assert.ok(paused);
    const c = report(book).factory!;
    assert.equal(c.state, "blocked");
    assert.equal(c.used, 1);
    assert.equal(report(book).phase, "paused");
    assert.equal(c.patch, undefined);
    await runFiles(book, f.file, { now: time(26), ...grant(f) });
    assert.equal(report(book).factory!.used, 1);
  } finally {
    book.close();
    other.close();
  }
});
test("changed source inputs or an uncommitted policy do not authorize a patch", async () => {
  const f = softwareFixture();
  const book = open(f);
  const path = join(f.project, policyPath);
  try {
    await runFiles(book, f.file, { now: time(0) });
    appendFileSync(path, "\n");
    const r = await runFiles(book, f.file, { now: time(1), ...grant(f) });
    assert.equal(r.maintenance, "base unavailable");
    assert.equal(report(book).factory!.used, 0);
    writeFileSync(path, baseline().source);
    const model = mockModel(() => {
      writeFileSync(join(f.dir, "observations.json"), "[{}]");
      return "cannot proceed";
    });
    await runFiles(book, f.file, {
      now: time(1),
      reviewCode: true,
      factory: { model, project: f.project },
    });
    assert.equal(report(book).factory!.state, "blocked");
    assert.equal(report(book).factory!.patch, undefined);
    assert.equal(report(book).factory!.used, 1);
    assert.equal(git(f.project, "status", "--porcelain"), "");
  } finally {
    book.close();
  }
});
test("two workers share a fenced lease, stop survives restart and a policy change retires stale scope", () => {
  const f = softwareFixture();
  const one = open(f),
    two = open(f);
  const ok = () => true;
  const budget = { daily: 2, total: 2 };
  try {
    const a = one.factory.observe("old", 2, budget, at(0))!;
    two.factory.observe("old", 2, budget, at(1));
    const lease = one.factory.reserve(a.id, at(1), ok)!;
    assert.ok(lease);
    assert.equal(two.factory.reserve(a.id, at(1), ok), undefined);
    two.factory.observe("new", 0, budget, at(2));
    assert.equal(one.factory.summary(at(2))!.state, "resolved");
    assert.equal(one.factory.settle(a.id, lease, at(2), ok, []), "interrupted");
    const b = one.factory.observe("new", 3, budget, at(3))!;
    assert.notEqual(b.id, a.id);
    assert.equal(two.factory.observe("old", 3, budget, at(4))!.observations, 1);
    one.factory.observe("old", 3, budget, at(5));
    const next = two.factory.reserve(a.id, at(5), ok)!;
    assert.ok(next);
    one.factory.stop(a.id, at(5));
    assert.equal(two.factory.settle(a.id, next, at(5), ok, []), "interrupted");
    assert.equal(one.factory.summary(at(5))!.state, "stopped");
    two.factory.observe("new", 3, budget, at(25));
    two.factory.observe("new", 3, budget, at(26));
    assert.equal(one.factory.reserve(b.id, at(26), ok), undefined);
    assert.equal(one.factory.summary(at(26))!.used, 2);
  } finally {
    one.close();
    two.close();
  }
});
test("losing the grant during independent checks leaves no registered worktree or live edits", () => {
  const { project } = softwareFixture();
  const base = pinnedBase(project);
  const list = () => git(project, "worktree", "list", "--porcelain");
  const before = list();
  let checks = 0;
  assert.throws(
    () => stageReview(project, base, "1234567890", good, () => ++checks === 1),
    /Authorization/,
  );
  assert.equal(list(), before);
  assert.equal(git(project, "status", "--porcelain"), "");
});
