import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { cohortSchema, evidenceKeys, leadSchema, type Cohort } from "./graph";

const reserved = new Set(
  [
    ...Object.keys(leadSchema.shape),
    ...Object.keys(cohortSchema.shape),
    ...evidenceKeys.map((rule) => rule.id),
    ...Object.getOwnPropertyNames(Object.prototype),
    "prototype",
    "toJSON",
    "then",
    "status",
    "source",
    "observedAt",
    "approval",
    "permissions",
    "suppression",
  ].map((key) => key.toLowerCase()),
);

const aliasKey = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/)
  .refine((key) => !reserved.has(key.toLowerCase()), "Reserved opening alias");

export const feedSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/),
  openingAliases: z
    .array(aliasKey)
    .max(12)
    .refine(
      (keys) =>
        new Set(keys.map((key) => key.toLowerCase())).size === keys.length,
      "Opening aliases must be unique",
    ),
});

const envelope = z.strictObject({
  format: cohortSchema.shape.format,
  asOf: cohortSchema.shape.asOf,
  rows: z.array(z.unknown()).min(1).max(10000),
});

export function readFeed(input: unknown, source: z.infer<typeof feedSchema>) {
  const { openingAliases } = feedSchema.parse(source);
  const batch = envelope.parse(input);
  const keys = ["opening", ...openingAliases];
  const unique = new Map<string, Cohort["rows"][number]>();
  let column: string | undefined;
  for (const raw of batch.rows) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      throw Error("Expected a company record.");
    const matches = keys.filter((key) => Object.hasOwn(raw, key));
    if (matches.length !== 1)
      throw Error("Expected exactly one approved opening column.");
    if (column !== undefined && column !== matches[0])
      throw Error("Mixed opening columns in the same feed.");
    column = matches[0];
    const { [column]: opening, ...fields } = raw as Record<string, unknown>;
    const row = leadSchema.parse({ ...fields, opening });
    if (evidenceKeys.some(({ id }) => !Object.hasOwn(row.evidence, id)))
      throw Error("Incomplete evidence. Supply every required check.");
    if (row.evidence.owner.status === "verified" && !row.owner)
      throw Error("A verified owner needs a name.");
    const prior = unique.get(row.id);
    if (prior && !isDeepStrictEqual(row, prior))
      throw Error("Conflicting records for the same company ID.");
    if (!prior) unique.set(row.id, row);
  }
  const cohort: Cohort = cohortSchema.parse({
    ...batch,
    rows: [...unique.values()],
  });
  return {
    cohort,
    droppedDuplicates: batch.rows.length - unique.size,
    alias: column === "opening" ? null : (column ?? null),
  };
}

// The review artifact is text only. No source record or operator prompt enters it.
export function adapterSource(alias: string): string {
  const key = JSON.stringify(aliasKey.parse(alias));
  return `export function normalizeOpening(row: Record<string, unknown>) {
  const key = ${key};
  if (!row || typeof row !== "object" || Array.isArray(row) ||
      !Object.hasOwn(row, key) || Object.hasOwn(row, "opening"))
    throw Error("Missing or conflicting opening column.");
  const { [key]: opening, ...fields } = row;
  if (typeof opening !== "string" || !opening.trim() || opening.trim().length > 180)
    throw Error("Invalid opening.");
  return { ...fields, opening };
}
`;
}
