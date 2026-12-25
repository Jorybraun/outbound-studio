import assert from "node:assert/strict";
import test from "node:test";
import { adapterSource, feedSchema, readFeed } from "./feed";
import { evidenceKeys, type Cohort } from "./graph";

const source = {
  id: "example-board",
  openingAliases: ["job_title", "roleTitle"],
};
const asOf = "2026-01-01T00:00:00Z";
const batch = (...rows: unknown[]) => ({
  format: "studio.cohort/v1",
  asOf,
  rows,
});
function company(id = "C-1"): Cohort["rows"][number] {
  return {
    id,
    company: "Fictional Workshop",
    opening: "Engineer",
    segment: "Example",
    owner: "Ada Example",
    evidence: Object.fromEntries(
      evidenceKeys.map(({ id }) => [
        id,
        {
          status: "verified" as const,
          source: "fixture/" + id,
          observedAt: asOf,
        },
      ]),
    ),
  };
}
function rename(row: ReturnType<typeof company>, column = "job_title") {
  const { opening, ...fields } = row;
  return { ...fields, [column]: opening };
}

test("canonical and uniformly renamed feeds preserve every field including active holds", () => {
  const held = company("C-2");
  held.evidence.hold.status = "blocked";
  const original = [company(), held];
  const direct = readFeed(batch(...original), source);
  assert.equal(direct.alias, null);
  assert.equal(direct.droppedDuplicates, 0);
  assert.deepEqual(direct.cohort.rows, original);
  for (const alias of source.openingAliases) {
    const raw = original.map((row) => rename(row, alias));
    const restored = readFeed(batch(...raw), source);
    assert.equal(restored.alias, alias);
    assert.deepEqual(restored.cohort, direct.cohort);
    assert.equal(Object.hasOwn(raw[0], "opening"), false);
  }
});

test("only identical normalized company records collapse, irrespective of evidence key order", () => {
  const row = company();
  const copy = {
    ...row,
    company: "  Fictional Workshop ",
    evidence: Object.fromEntries(Object.entries(row.evidence).reverse()),
  };
  const result = readFeed(batch(rename(row), rename(copy)), source);
  assert.equal(result.droppedDuplicates, 1);
  assert.deepEqual(result.cohort.rows, [row]);
  const conflict = company();
  conflict.evidence.hold.status = "blocked";
  for (const changed of [conflict, { ...row, opening: "Another opening" }])
    assert.throws(() => readFeed(batch(row, changed), source), /Conflicting/);
});

test("missing, ambiguous, unapproved and mixed opening columns reject the entire feed", () => {
  const a = company(),
    b = company("C-2");
  for (const input of [
    batch({ ...a, opening: undefined }),
    batch({ ...a, job_title: a.opening }),
    batch({ ...rename(a), roleTitle: a.opening }),
    batch(rename(a, "unknown")),
    batch(a, rename(b)),
    batch(rename(a), rename(b, "roleTitle")),
    batch({ ...rename(a), job_title: " " }),
  ])
    assert.throws(() => readFeed(input, source));
});

test("repair cannot invent identity, eligibility or missing evidence", () => {
  const incomplete = company();
  delete incomplete.evidence.hold;
  const future = company();
  future.evidence.live.observedAt = "2026-01-02T00:00:00Z";
  for (const input of [
    batch(rename(incomplete)),
    batch(rename(future)),
    batch({ ...rename(company()), owner: undefined }),
    batch({ ...rename(company()), id: "" }),
    batch({ ...rename(company()), approval: true }),
    { ...batch(company()), format: "studio.cohort/v2" },
    batch(),
  ])
    assert.throws(() => readFeed(input, source));

  const unresolved = company();
  unresolved.evidence.owner.status = "unknown";
  delete unresolved.owner;
  assert.deepEqual(readFeed(batch(rename(unresolved)), source).cohort.rows, [
    unresolved,
  ]);
});

test("only validated field names enter a deterministic standalone repair", () => {
  for (const key of [
    "opening",
    "company",
    "Owner",
    "evidence",
    "hold",
    "approval",
    "source",
    "constructor",
    "__proto__",
    "toString",
    "x.y",
    'x";throw Error()',
    "a".repeat(49),
  ]) {
    assert.throws(() => adapterSource(key));
    assert.throws(() =>
      readFeed(batch(company()), { ...source, openingAliases: [key] }),
    );
  }
  for (const openingAliases of [
    ["title", "title"],
    ["Title", "title"],
  ])
    assert.throws(() => feedSchema.parse({ ...source, openingAliases }));
  assert.throws(() => feedSchema.parse({ ...source, id: "../bad" }));
  const patch = adapterSource("job_title");
  assert.match(
    patch,
    /^export function normalizeOpening\(row: Record<string, unknown>\)/,
  );
  assert.equal(patch, adapterSource("job_title"));
  assert.equal(
    patch.replace('"job_title"', '"roleTitle"'),
    adapterSource("roleTitle"),
  );
  assert.doesNotMatch(
    patch,
    /\b(import|require|eval|Function|fetch|process)\b/,
  );
});
