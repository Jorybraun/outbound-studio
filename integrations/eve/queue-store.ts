import { assignArm } from "./outcomes";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";

const cap = z.int().min(1).max(1000000);
export const limits = z
  .strictObject({
    total: cap,
    daily: cap,
  })
  .refine((v) => v.daily <= v.total, "Daily limit exceeds the mission limit.");
export type Limits = z.infer<typeof limits>;
export type Work = {
  company: string;
  campaign: string;
  revision: string;
  sessions: number;
};
export type Claim = Work & { token: string; day: string };
type Outcome = "completed" | "failed" | "interrupted";
type State = Outcome | "running";
type Refused =
  "busy" | "daily limit" | "mission limit" | "investigate" | "changed";

// The private results live separately from the aggregate work log. One row is
// both the durable reservation and the terminal receipt for an assigned company.
export class ResearchStore {
  constructor(
    private db: DatabaseSync,
    private scope: string,
    private atomic: <T>(run: () => T) => T,
  ) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS research (
        workspace TEXT NOT NULL, campaign TEXT NOT NULL, company TEXT NOT NULL,
        revision TEXT NOT NULL, sessions INTEGER NOT NULL, day TEXT NOT NULL,
        claim TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL, state TEXT NOT NULL,
        result TEXT, PRIMARY KEY(workspace,campaign,company)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS one_research_worker
        ON research(workspace) WHERE state='running';`);
  }

  usage(day: string) {
    const r = this.db
      .prepare(
        `
      SELECT sum(sessions) total,
         sum(CASE WHEN day=? THEN sessions ELSE 0 END) today,
         sum(CASE WHEN day=? AND state IN ('failed','interrupted') THEN 1 ELSE 0 END) errors
      FROM research WHERE workspace=?`,
      )
      .get(day, day, this.scope)!;
    return {
      used: Number(r.total),
      usedToday: Number(r.today),
      errors: Number(r.errors),
    };
  }

  // Count actual claims, never inferred successes. Expired work keeps its slot.
  dayProgress(campaign: string, day: string) {
    const rows = this.db
      .prepare(
        "SELECT company,state,expires FROM research WHERE workspace=? AND campaign=? AND day=?",
      )
      .all(this.scope, campaign, day);
    const result = {
      a: 0,
      b: 0,
      completed: 0,
      failed: 0,
      interrupted: 0,
      running: 0,
    };
    for (const row of rows) {
      const arm = assignArm(campaign, String(row.company));
      if (arm === "A") result.a++;
      else result.b++;
      const state =
        row.state === "running" && Number(row.expires) <= Date.now()
          ? "interrupted"
          : (row.state as State);
      result[state]++;
    }
    return result;
  }

  progress(campaign: string) {
    const rows = this.db
      .prepare(
        `
      SELECT company,sessions,state,expires FROM research
      WHERE workspace=? AND campaign=?`,
      )
      .all(this.scope, campaign);
    return new Map(
      rows.map((r) => [
        String(r.company),
        {
          sessions: Number(r.sessions),
          state: (r.state === "running" && Number(r.expires) <= Date.now()
            ? "interrupted"
            : r.state) as State,
        },
      ]),
    );
  }

  reserve(
    work: Work,
    day: string,
    budget: Limits,
    current: () => boolean,
    bind?: (claim: Claim) => void,
  ): Claim | Refused {
    return this.atomic(() => {
      this.db
        .prepare(
          `UPDATE research SET state='interrupted'
        WHERE workspace=? AND state='running' AND expires<=?`,
        )
        .run(this.scope, Date.now());
      const taken = this.db
        .prepare(
          `SELECT 1 FROM research WHERE workspace=?
        AND (state='running' OR (campaign=? AND company=?))`,
        )
        .get(this.scope, work.campaign, work.company);
      if (taken) return "busy";
      const count = this.usage(day);
      if (count.errors >= 3) return "investigate";
      if (count.used + work.sessions > budget.total) return "mission limit";
      if (count.usedToday + work.sessions > budget.daily) return "daily limit";
      if (!current()) return "changed";
      const token = randomUUID();
      this.db
        .prepare(`INSERT INTO research VALUES (?,?,?,?,?,?,?,?,'running',NULL)`)
        .run(
          this.scope,
          work.campaign,
          work.company,
          work.revision,
          work.sessions,
          day,
          token,
          Date.now() + 600000,
        );
      const claim = { ...work, day, token };
      bind?.(claim);
      return claim;
    });
  }

  active(claim: Claim) {
    return !!this.db
      .prepare(
        `SELECT 1 FROM research WHERE workspace=? AND
      claim=? AND state='running' AND expires>?`,
      )
      .get(this.scope, claim.token, Date.now());
  }

  interrupt() {
    this.db
      .prepare(
        `UPDATE research SET state='interrupted' WHERE workspace=?
      AND state='running'`,
      )
      .run(this.scope);
  }

  // A lost lease, pause, changed feed or late receipt can only discard work.
  // An ambiguous provider call is never retried just because a clock expired.
  settle(
    claim: Claim,
    result: object | null,
    current: () => boolean,
    after?: (state: Outcome) => void,
  ): Outcome {
    return this.atomic(() => {
      const state =
        !this.active(claim) || !current()
          ? "interrupted"
          : result
            ? "completed"
            : "failed";
      const saved = this.db
        .prepare(
          `UPDATE research SET state=?,result=?
        WHERE workspace=? AND claim=? AND state='running' AND expires>?`,
        )
        .run(
          state,
          state === "completed" ? JSON.stringify(result) : null,
          this.scope,
          claim.token,
          Date.now(),
        );
      const outcome = saved.changes ? state : "interrupted";
      after?.(outcome);
      return outcome;
    });
  }

  read(campaign: string, company: string, revision: string): unknown {
    const row = this.db
      .prepare(
        `SELECT result FROM research WHERE workspace=?
      AND campaign=? AND company=? AND revision=? AND state='completed'`,
      )
      .get(this.scope, campaign, company, revision);
    return row?.result ? JSON.parse(String(row.result)) : null;
  }
}
