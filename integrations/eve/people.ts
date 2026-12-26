import { z } from "zod";
import {
  citation,
  roleDetails,
  independent,
  httpsRef,
  validQuote,
  type PeopleSummary,
  type RoleSheet,
} from "../../app/agents/people";
import { digest } from "./graph";
import type { Discovery, Evidence, Match } from "./discovery";
import { declinedPair, type SavedChoice } from "./people-store";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,70}$/);
const label = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .regex(/^[^\r\n]+$/);
const stamp = z.iso.datetime();
const person = z.strictObject({
  id,
  companyId: id,
  team: label,
  name: label,
  responsibility: z.enum(["confirmed", "unresolved", "withdrawn"]),
  checkedAt: stamp,
  proof: z.array(citation).max(8),
  route: z
    .strictObject({
      recipient: label,
      source: httpsRef.max(380),
      kind: z.enum(["email", "linkedin"]),
      at: stamp,
      permitted: z.boolean(),
      direct: z.boolean(),
    })
    .optional(),
});
type Person = z.infer<typeof person>;
export const directorySchema = z
  .strictObject({
    format: z.literal("studio.people/v1"),
    people: z.array(person).max(50000),
  })
  .refine(
    (v) =>
      new Set(v.people.map((p) => p.id.toLowerCase())).size === v.people.length,
  );
type Account = Evidence["accounts"][number];
type Review = NonNullable<Account["reviews"]>[number];
export type Request = {
  company: string;
  posting: string;
  person: string;
  item: RoleSheet["items"][number];
};
type Result = {
  state: Exclude<keyof PeopleSummary, "checked">;
  request?: Request;
  review?: Review;
  personId?: string;
  binding?: string;
};

// Deliberately preserve punctuation, accents and staff scope. Never fall
// back to a similarly named team, an alternate colleague or a guessed address.
const scope = (company: string, team: string) =>
  JSON.stringify([company, team.trim().replace(/\s+/g, " ").toLowerCase()]);

// A suggestion is a verbatim passage in the real, parsed posting. It can
// never count as evidence before an explicit role decision.
export function suggest(description: string) {
  return description
    .split(/(?<=[.!?])\s+/u)
    .map((s) => s.trim())
    .find(
      (s) =>
        validQuote(description, s) &&
        /\b(?:customer|client)s?\b/i.test(s) &&
        /\b(?:production|deploy\w*)\b/i.test(s) &&
        /\b(?:code|coding|software|programming|build|develop)\b/i.test(s) &&
        !/\b(?:no|never|without|not|avoid)\b/i.test(s),
    );
}

export class Directory {
  private teams = new Map<string, Person[]>();
  constructor(
    config: Discovery,
    raw: unknown,
    private mission: string,
    private saved: Map<string, SavedChoice>,
    private now: Date,
    private maxAgeHours: number,
  ) {
    const targets = new Set(config.targets.map((t) => t.id));
    const data = directorySchema.parse(raw);
    for (const row of data.people) {
      if (!targets.has(row.companyId))
        throw Error("Unregistered directory company.");
      const key = scope(row.companyId, row.team);
      let team = this.teams.get(key);
      if (!team) this.teams.set(key, (team = []));
      team.push(row);
    }
  }
  lookup(account: Account, company: string, match: Match): Result {
    const { job, version } = match;
    const { team, description } = job;
    const good = (date: string) =>
      Date.parse(date) <= this.now.getTime() &&
      this.now.getTime() - Date.parse(date) < this.maxAgeHours * 3600000;
    if (!team) return { state: "missing" };
    if (description.length < 24) return { state: "unproven" };
    const teamRows = this.teams.get(scope(account.id, team));
    if (!teamRows) return { state: "missing" };
    if (teamRows.length !== 1) return { state: "ambiguous" };
    const p = teamRows[0];
    if (
      p.responsibility !== "confirmed" ||
      !p.route ||
      !p.route.direct ||
      !p.route.permitted ||
      p.route.recipient !== p.name
    )
      return { state: "restricted" };
    if (!good(p.checkedAt) || !good(p.route.at)) return { state: "expired" };
    const proof = p.proof.filter((entry) => good(entry.at));
    if (proof.length < 2)
      return { state: p.proof.length >= 2 ? "expired" : "unproven" };
    const first = proof[0];
    const second = proof.find((v) => independent(first, v));
    if (!second) return { state: "unproven" };
    const dates = [
      account.suppression!.at,
      account.supplier!.at,
      match.stamp,
      p.checkedAt,
      first.at,
      second.at,
      p.route.at,
    ];
    const expires = new Date(
      Math.min(...dates.map((t) => Date.parse(t))) + this.maxAgeHours * 3600000,
    ).toISOString();
    const binding = digest([
      this.mission,
      account.id,
      version,
      account.suppression,
      account.supplier,
      p,
    ]);
    const suggestion = suggest(description);
    const details = roleDetails.parse({
      binding,
      company,
      title: job.title,
      location: job.location,
      team,
      description,
      ...(suggestion ? { suggestion } : {}),
      owner: p.name,
      postingUrl: job.url,
      proof: [first, second],
      channel: p.route.kind,
      route: { source: p.route.source, at: p.route.at },
      expires,
    });
    // The private key binds the full directory and guard records. The outer
    // digest binds the specific evidence displayed, including the selected pair.
    const seal = digest([this.mission, details]);
    if (this.saved.has(declinedPair(account.id, version, p.id)))
      return { state: "declined" };
    const choice = this.saved.get(seal);
    if (choice?.decision === "decline") return { state: "declined" };
    if (choice) {
      if (
        choice.decision !== "approve" ||
        !good(choice.at) ||
        !choice.quote ||
        !validQuote(description, choice.quote)
      )
        return { state: "expired" };
      return {
        state: "approved",
        personId: p.id,
        binding: seal,
        review: {
          posting: version,
          checkedAt: new Date(
            Math.min(Date.parse(p.checkedAt), Date.parse(choice.at)),
          ).toISOString(),
          team,
          owner: p.name,
          proof: [first, second],
          route: p.route,
          customerCodeQuote: choice.quote,
          conflict: "cleared",
        },
      };
    }
    return {
      state: "ready",
      request: {
        company: account.id,
        person: p.id,
        posting: version,
        item: { ...details, seal },
      },
    };
  }
}
