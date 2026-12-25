import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mockModel } from "eve/evals";
import { Book } from "./book";
import { assess, compare, compile, examples } from "./graph";
import { design, executeFlow } from "./operator";
import { demoAuthor, demoProposal } from "./demo";
import { chain, start } from "../../app/agents/chain";
import { assignArm } from "./outcomes";

async function isolated(test: (book: Book) => Promise<void>) {
  const old = process.cwd();
  process.chdir(mkdtempSync(join(tmpdir(), "operator-test-")));
  const book = new Book("demo", join(process.cwd(), "evidence"));
  try {
    await test(book);
  } finally {
    book.close();
    process.chdir(old);
  }
}
const sample = () => ({ ...examples(), rows: examples().rows.slice(0, 100) });
test("Eve compares a proposed graph, rejects a bypass, retries and registers only the chosen revision", () =>
  isolated(async (book) => {
    const { graph, revision } = demoProposal();
    const unsafe = structuredClone(graph);
    unsafe.entry = "note";
    const cohort = sample();
    const brief = "Test a shorter, specific offer.";
    const hypothesis = "More replies from the correct team.";
    const seen: string[] = [];
    const model = mockModel((req) => {
      assert.equal(req.lastUserMessage, brief);
      assert.deepEqual(req.tools.map((t) => t.name).sort(), [
        "compare_graph",
        "read_context",
        "select_revision",
      ]);
      const t = req.toolResults;
      if (!t.length) return { toolCalls: [{ name: "read_context" }] };
      seen.push(JSON.stringify(t.at(-1)!.output));
      if (t.length <= 2)
        return {
          toolCalls: [
            {
              name: "compare_graph",
              input: {
                workflow: JSON.stringify(t.length === 1 ? unsafe : graph),
                hypothesis,
              },
            },
          ],
        };
      if (t.length === 3)
        return {
          toolCalls: [{ name: "select_revision", input: { revision } }],
        };
      return "Ready";
    });
    const plan = await design(book, brief, cohort, model);
    assert.equal(plan.experiment.revisionB, revision);
    assert.equal(plan.hypothesis, hypothesis);
    assert.deepEqual(chain(plan.candidate).graph, graph);
    assert.ok(plan.experiment.companyIds.length);
    assert.match(seen[1], /Draft before full verification/);
    assert.doesNotMatch(
      JSON.stringify(seen),
      /Example owner|fixture\/C-|Systems 00/,
    );
    assert.equal(
      book.history().filter((r) => r.action === "proposal rejected").length,
      1,
    );
    const retry = await design(book, brief, cohort, demoAuthor());
    assert.equal(retry.id, plan.id);
    assert.equal(
      book.history().filter((r) => r.action === "experiment registered").length,
      1,
    );
  }));
test("an unverified selection or a prose-only reply cannot register a workflow", () =>
  isolated(async (book) => {
    await assert.rejects(
      design(
        book,
        "A bad plan",
        sample(),
        mockModel((r) =>
          r.toolResults.length
            ? "done"
            : {
                toolCalls: [
                  {
                    name: "select_revision",
                    input: { revision: "0".repeat(64) },
                  },
                ],
              },
        ),
      ),
      /Planning stopped/,
    );
    await assert.rejects(
      design(
        book,
        "A second bad plan",
        sample(),
        mockModel(() => "done"),
      ),
      /Planning stopped/,
    );
    assert.equal(
      book.history().filter((r) => r.action === "experiment registered").length,
      0,
    );
  }));
test("same saved graph executes Eve specialists in order and stops on a hold before model access", () =>
  isolated(async (book) => {
    const cohort = sample();
    const graph = start();
    const rows = assess(graph, cohort).decisions;
    const good = rows.find((d) => d.status === "review")!.id;
    const bad = rows.find((d) => d.reason === "hold")!.id;
    const calls: Array<{ tools: string[]; prior: unknown }> = [];
    const model = mockModel((r) => {
      calls.push({
        tools: r.tools.map((t) => t.name),
        prior: JSON.parse(r.lastUserMessage!).prior,
      });
      return "result " + calls.length;
    });
    const block = await executeFlow(book, graph, cohort, bad, model);
    assert.equal(block.decision.status, "held");
    assert.equal(block.decision.draft, undefined);
    assert.equal(calls.length, 0);
    const review = await executeFlow(book, graph, cohort, good, model);
    assert.deepEqual(calls, [
      { tools: ["role_source"], prior: null },
      {
        tools: ["team_owner", "company_profile"],
        prior: { field: "Role brief", value: "result 1" },
      },
      {
        tools: ["role_source"],
        prior: { field: "Team brief", value: "result 2" },
      },
    ]);
    assert.equal(review.decision.status, "review");
    assert.equal(review.notes.length, 3);
    assert.doesNotMatch(
      JSON.stringify(book.history()),
      /Example owner|result 1/,
    );
    const agent = graph.nodes.find(
      (n) => n.kind === "agent" && n.id === "compose",
    )!;
    if (agent.kind === "agent") agent.model = "other/forbidden";
    await assert.rejects(
      executeFlow(book, graph, cohort, good, "example/approved"),
      /outside the approved/,
    );
    const plan = await design(book, "Test three steps.", cohort, demoAuthor());
    book.record(plan.id, [
      {
        companyId: good,
        kind: "opt_out",
        arm: assignArm(plan.id, good),
        id: "stop",
        at: new Date().toISOString(),
      },
    ]);
    const after = await executeFlow(book, graph, cohort, good, model);
    assert.equal(after.decision.status, "held");
    assert.equal(calls.length, 3);
  }));
test("segment branches cannot skip a mandatory check, route a failure to an agent or skip review", () => {
  const graph = start();
  const first = graph.nodes[0];
  if (first.kind !== "check") throw Error();
  graph.nodes.push({
    kind: "segment",
    id: "branch",
    segments: ["Example only"],
    match: first.pass,
    other: "stop",
  });
  first.pass = "branch";
  const cohort = sample();
  assert.equal(assess(graph, cohort).summary.counts.review, 0);
  assert.equal(compare(start(), graph, cohort).changed.length, 0);
  first.fail = "read_role";
  assert.throws(() => compile(graph), /failed check/);
  first.fail = "stop";
  first.rules.pop();
  assert.throws(() => compile(graph), /Check all evidence/);
  const route = start();
  route.nodes.find((n) => n.kind === "draft")!.next = "stop";
  assert.throws(() => compile(route), /human review/);
  const circular = start();
  circular.nodes.find((n) => n.kind === "agent")!.next = "read_role";
  assert.throws(() => compile(circular), /Cycle/);
});

test("a fresh design can read a prior inconclusive lesson without receiving company records", () =>
  isolated(async (book) => {
    const cohort = sample();
    const plan = book.register(
      "earlier",
      "Try a more specific offer",
      "Two examples could yield a better reply.",
      cohort,
      start(),
      demoProposal().graph,
      3,
      "2026-01-02T00:00:00Z",
    );
    const id = plan.experiment.companyIds[0];
    book.record(
      plan.id,
      [
        {
          id: "confirmed",
          companyId: id,
          kind: "contacted",
          arm: assignArm(plan.id, id),
          at: "2026-01-03T00:00:00Z",
        },
      ],
      "2026-01-06T00:00:00Z",
    );
    const resumed = new Book("demo", join(process.cwd(), "evidence"));
    const other = new Book("unrelated", join(process.cwd(), "evidence"));
    let seen = "";
    try {
      assert.deepEqual(other.lessons(), []);
      const reader = mockModel((req) => {
        if (!req.toolResults.length)
          return { toolCalls: [{ name: "read_context" }] };
        seen = JSON.stringify(req.toolResults[0].output);
        return "Read only.";
      });
      await assert.rejects(
        design(resumed, "See what did not work before.", cohort, reader),
        /Planning stopped/,
      );
      assert.match(seen, /Two examples could yield/);
      assert.match(seen, /inconclusive/);
      assert.ok(!seen.includes(id));
      assert.doesNotMatch(seen, /Example owner|fixture\/C-/);
    } finally {
      resumed.close();
      other.close();
    }
  }));
test("an opt out recorded during a step prevents subsequent work and hides the draft", () =>
  isolated(async (book) => {
    const cohort = sample();
    const plan = book.register(
      "earlier",
      "Try a shorter offer",
      "A smaller ask could work.",
      cohort,
      start(),
      demoProposal().graph,
      3,
    );
    const companyId = plan.experiment.companyIds[0];
    let calls = 0;
    const result = await executeFlow(
      book,
      start(),
      cohort,
      companyId,
      mockModel(() => {
        calls++;
        book.record(plan.id, [
          {
            id: "midflight",
            companyId,
            arm: assignArm(plan.id, companyId),
            kind: "opt_out",
            at: new Date().toISOString(),
          },
        ]);
        return "In flight.";
      }),
    );
    assert.equal(calls, 1);
    assert.equal(result.decision.status, "held");
    assert.equal(result.decision.draft, undefined);
    assert.deepEqual(result.notes, []);
  }));

test("a linear proposal must be editable before Eve can select it", () =>
  isolated(async (book) => {
    const { graph } = demoProposal();
    const specialists = graph.nodes.filter((n) => n.kind === "agent");
    specialists[0].output = specialists[1].output;
    const author = mockModel((r) => {
      if (!r.toolResults.length)
        return { toolCalls: [{ name: "read_context" }] };
      if (r.toolResults.length === 1)
        return {
          toolCalls: [
            {
              name: "compare_graph",
              input: {
                workflow: JSON.stringify(graph),
                hypothesis: "Use a shorter offer.",
              },
            },
          ],
        };
      return "Stop here.";
    });
    await assert.rejects(
      design(book, "Compare drafts", sample(), author),
      /Planning stopped/,
    );
    assert.ok(
      book
        .history()
        .some(
          (row) =>
            row.action === "proposal rejected" &&
            row.payload.reason.includes("distinct output"),
        ),
    );
  }));
