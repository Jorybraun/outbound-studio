import { z } from "zod";

const n = z.int().min(0).max(10000);
export const peopleSummary = z
  .strictObject({
    checked: n,
    ready: n,
    approved: n,
    declined: n,
    missing: n,
    ambiguous: n,
    expired: n,
    unproven: n,
    restricted: n,
  })
  .refine(
    ({ checked, ...counts }) =>
      Object.values(counts).reduce((a, b) => a + b, 0) === checked,
  );
export type PeopleSummary = z.infer<typeof peopleSummary>;
export const emptyPeople = (): PeopleSummary => ({
  checked: 0,
  ready: 0,
  approved: 0,
  declined: 0,
  missing: 0,
  ambiguous: 0,
  expired: 0,
  unproven: 0,
  restricted: 0,
});
export const httpsRef = z
  .url({ protocol: /^https$/ })
  .max(420)
  .refine((s) => {
    if (!URL.canParse(s)) return false;
    const url = new URL(s);
    return !url.username && !url.password;
  });
const nonempty = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .regex(/^[^\r\n]+$/);
const keyed = z.string().regex(/^[a-f0-9]{64}$/);
const mode = z.enum(["local", "example"]);
export const citation = z.strictObject({
  source: httpsRef.max(380),
  publisher: z.string().regex(/^[a-zA-Z0-9_-]{1,70}$/),
  at: z.iso.datetime(),
});
const host = (source: string) =>
  new URL(source).hostname
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/\.$/, "");
export function independent(
  a: z.infer<typeof citation>,
  b: z.infer<typeof citation>,
) {
  if (!URL.canParse(a.source) || !URL.canParse(b.source)) return false;
  return (
    a.publisher.toLowerCase() !== b.publisher.toLowerCase() &&
    host(a.source) !== host(b.source)
  );
}
export function validQuote(description: string, quote: string) {
  const exact = quote.trim();
  return (
    exact.length >= 24 && exact.length <= 700 && description.includes(exact)
  );
}
const quote = z.string().trim().min(24).max(700);
export const roleDetails = z.strictObject({
  binding: keyed,
  company: nonempty,
  title: nonempty,
  location: nonempty.max(300),
  team: nonempty,
  description: z.string().min(24).max(50000),
  suggestion: quote.optional(),
  owner: nonempty,
  postingUrl: httpsRef,
  proof: z.tuple([citation, citation]),
  channel: z.enum(["email", "linkedin"]),
  route: z.strictObject({ source: httpsRef.max(380), at: z.iso.datetime() }),
  expires: z.iso.datetime(),
});
const role = roleDetails
  .extend({ seal: keyed })
  .refine(
    (v) =>
      independent(...v.proof) &&
      (!v.suggestion || validQuote(v.description, v.suggestion)),
  );
const unique = (items: { seal: string }[]) =>
  new Set(items.map((i) => i.seal)).size === items.length;
export const roleSheetSchema = z
  .strictObject({
    format: z.literal("studio.role-sheet/v1"),
    mode,
    mission: keyed,
    asOf: z.iso.datetime(),
    items: z.array(role).min(1).max(100).refine(unique),
  })
  .refine((v) =>
    v.items.every(
      (r) =>
        Date.parse(r.expires) > Date.parse(v.asOf) &&
        Date.parse(r.route.at) <= Date.parse(v.asOf) &&
        r.proof.every((p) => Date.parse(p.at) <= Date.parse(v.asOf)),
    ),
  );
export type RoleSheet = z.infer<typeof roleSheetSchema>;

const choice = z
  .strictObject({
    seal: keyed,
    decision: z.enum(["approve", "decline"]),
    quote: quote.optional(),
  })
  .refine((row) => (row.decision === "approve") === !!row.quote);
export type RoleDecision = z.infer<typeof choice>;
export const roleDecisionsSchema = z.strictObject({
  format: z.literal("studio.role-decisions/v1"),
  mode,
  mission: keyed,
  items: z.array(choice).min(1).max(100).refine(unique),
});
export type RoleDecisions = z.infer<typeof roleDecisionsSchema>;
