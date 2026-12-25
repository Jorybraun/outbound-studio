import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Book, type Campaign } from "./book";
import { control, evidenceKeys, type Cohort } from "./graph";
import { assignArm, type Receipt } from "./outcomes";

const start = "2026-01-01T00:00:00Z";
const during = "2026-01-02T12:00:00Z";
const closed = "2026-01-08T00:00:00Z";

function isolated(run: () => void) {
  const original = process.cwd();
  process.chdir(mkdtempSync(join(tmpdir(), "studio-book-test-")));
  try {
    run();
  } finally {
    process.chdir(original);
  }
}

// Every call reopens the file. No state is shared through a Book instance.
function open<T>(scope: string, run: (book: Book) => T): T {
  const book = new Book(scope, join(process.cwd(), "evidence"));
  try {
    return run(book);
  } finally {
    book.close();
  }
}

function fixture(size = 1): Cohort {
  return {
    format: "studio.cohort/v1",
    asOf: start,
    rows: Array.from({ length: size }, (_, i) => ({
      id: "C-" + i,
      company: "Fictional workshop " + i,
      owner: "Example owner " + i,
      opening: "Engineer",
      segment: "Example",
      evidence: Object.fromEntries(
        evidenceKeys.map(({ id }) => [
          id,
          {
            status: "verified" as const,
            source: "fixture/" + id,
            observedAt: start,
          },
        ]),
      ),
    })),
  };
}

function register(book: Book, cohort: Cohort, brief = "Trial", at = start) {
  const candidate = structuredClone(control);
  for (const node of candidate.nodes) {
    if (node.kind === "draft") node.subject = "Hiring for {{opening}}?";
  }
  return book.register(
    "job",
    brief,
    "Test a question in the subject",
    cohort,
    control,
    candidate,
    7,
    at,
  );
}

function receipt(
  plan: Campaign,
  companyId: string,
  kind: Receipt["kind"],
  at = during,
): Receipt {
  return {
    id: companyId + "-" + kind,
    companyId,
    arm: assignArm(plan.id, companyId),
    kind,
    at,
  };
}

test("registration replay preserves assignment and contact holds across restarts", () => {
  isolated(() => {
    const cohort = fixture();
    const { plan, other } = open("north", (book) => {
      const plan = register(book, cohort);
      const other = register(book, cohort, "Another brief");
      assert.ok(book.inspect(plan.id, cohort)[0].draft);
      book.record(plan.id, [receipt(plan, "C-0", "contacted")], during);
      return { plan, other };
    });
    open("north", (book) => {
      const original = book.inspect(plan.id, cohort)[0];
      assert.equal(original.status, "contacted");
      assert.equal(original.draft, undefined);
      const elsewhere = book.inspect(other.id, cohort)[0];
      assert.equal(elsewhere.status, "held");
      assert.equal(elsewhere.draft, undefined);
      assert.equal(book.guard(cohort).rows[0].evidence.hold.status, "blocked");
      assert.throws(() => register(book, cohort, "New trial"), /No eligible/);
      assert.deepEqual(register(book, cohort, "Trial", during), plan);
      assert.equal(
        book.record(plan.id, [receipt(plan, "C-0", "contacted")], during).added,
        0,
      );
      assert.equal(book.history().length, 3);
      book.record(plan.id, [receipt(plan, "C-0", "hard_bounce")], during);
      book.record(plan.id, [receipt(plan, "C-0", "opt_out", closed)], closed);
    });
    open("north", (book) => {
      assert.deepEqual(register(book, cohort, "Trial", closed), plan);
      const row = book.inspect(plan.id, cohort)[0];
      assert.equal(row.status, "held");
      assert.match(row.evidence.hold.source, /opt_out/);
      assert.equal(row.draft, undefined);
      assert.throws(
        () => book.inspect(plan.id, fixture(2)),
        /Snapshot differs/,
      );
    });
    open("south", (book) => {
      assert.throws(() => book.get(plan.id), /Unknown experiment/);
      assert.deepEqual(book.history(), []);
      assert.deepEqual(book.lessons(), []);
      const own = register(book, cohort);
      assert.notEqual(own.id, plan.id);
      assert.ok(book.inspect(own.id, cohort)[0].draft);
      assert.equal(
        book.record(own.id, [receipt(own, "C-0", "contacted")], during).added,
        1,
      );
    });
  });
});

test("a conflicting receipt rolls back the whole batch including holds", () => {
  isolated(() => {
    const cohort = fixture(2);
    const second = open("north", (book) => {
      const first = register(book, cohort);
      const second = register(book, cohort, "Another brief");
      book.record(first.id, [receipt(first, "C-0", "contacted")], during);
      assert.throws(
        () =>
          book.record(
            second.id,
            [
              receipt(second, "C-1", "opt_out"),
              receipt(second, "C-0", "contacted"),
            ],
            during,
          ),
        /Conflicting receipt ID/,
      );
      return second;
    });
    open("north", (book) => {
      assert.ok(book.inspect(second.id, cohort)[1].draft);
      const attempt = receipt(second, "C-1", "contacted");
      assert.throws(() => book.record(second.id, [attempt], start), /future/);
      const next = register(book, cohort, "Next cohort");
      assert.deepEqual(next.experiment.companyIds, ["C-1"]);
      assert.equal(book.record(second.id, [attempt], during).added, 1);
      assert.equal(book.inspect(next.id, cohort)[1].status, "held");
    });
  });
});

test("an empty or wholly out-of-window trial produces no lesson", () => {
  isolated(() => {
    const cohort = fixture();
    const plan = open("north", (book) => register(book, cohort));
    open("north", (book) => {
      const result = book.sweep(closed)[0];
      assert.equal(result.decision, "inconclusive");
      assert.match(result.reason, /No contact/);
      assert.deepEqual(book.lessons(), []);
      const late = book.record(
        plan.id,
        [receipt(plan, "C-0", "contacted", closed)],
        closed,
      );
      assert.equal(late.outsideWindow, 1);
    });
    open("north", (book) => {
      assert.deepEqual(book.lessons(), []);
      assert.equal(book.guard(cohort).rows[0].evidence.hold.status, "blocked");
    });
  });
});

test("a mature result survives a restart, repeated sweeps and a late correction", () => {
  isolated(() => {
    const plan = open("north", (book) => {
      const plan = register(book, fixture(200));
      const rows: Receipt[] = [];
      for (const id of plan.experiment.companyIds) {
        const contact = receipt(plan, id, "contacted");
        rows.push(contact);
        if (contact.arm === "A") rows.push(receipt(plan, id, "qualified"));
      }
      assert.equal(book.record(plan.id, rows, during).decision, "pending");
      assert.deepEqual(book.lessons(), []);
      return plan;
    });
    open("north", (book) => {
      assert.equal(book.sweep(closed)[0].decision, "A");
      assert.equal(book.lessons()[0].decision, "A");
    });
    open("north", (book) => {
      const before = book.history().length;
      book.sweep(closed);
      assert.equal(book.history().length, before);
      const id = plan.experiment.companyIds.find(
        (id) => assignArm(plan.id, id) === "A",
      )!;
      book.record(plan.id, [receipt(plan, id, "opt_out")], closed);
    });
    open("north", (book) => {
      assert.deepEqual(
        book.lessons().map((lesson) => lesson.decision),
        ["inconclusive"],
      );
    });
  });
});
