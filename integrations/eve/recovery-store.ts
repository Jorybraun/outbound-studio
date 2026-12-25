import { RewriteStore, type Revision } from "./rewrite-store";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Specialist } from "../../app/agents/contract";
import {
  incident,
  recoverySchema,
  type Fault,
  type Incident,
  type Rule,
} from "../../app/agents/recovery";
import type { Claim, Limits } from "./queue-store";
import { digest } from "./graph";

export const requirements = {
  version: "studio.research-recovery/v1",
  output:
    "A nonempty plain text handoff of at most 2000 characters. Preserve uncertainty and never invent evidence.",
  boundary:
    "Never change graph, agent purpose, tools, model, draft, contact rules or review.",
  scope:
    "The exact mission, campaign and specialist prefix. Never replay a company.",
  acceptance:
    "The same defect on two synthetic controls. Two conforming treatments. First new eligible company is a canary. Withdraw corrected packets on regression.",
} as const;
export type Target = {
  key: string;
  scope: string;
  campaign: string;
  round: number;
  step: number;
  agent: string;
};
export function targets(
  config: string,
  campaign: string,
  round: number,
  agents: Specialist[],
): Target[] {
  return agents.map((agent, i) => {
    // A downstream branch cannot change what this specialist saw.
    const { next: _downstream, ...definition } = agent;
    const scope = digest([
      requirements,
      config,
      [...agents.slice(0, i), definition],
    ]);
    return {
      key: digest([campaign, scope]),
      scope,
      campaign,
      round,
      step: i + 1,
      agent: agent.id,
    };
  });
}
type Saved = Target & {
  view: Incident;
  day?: string;
  lease?: string;
  expires?: number;
  regression?: Fault;
};
export type Proposed = {
  rule: Rule | "none";
  reproduced: number;
  passed: number;
};
const slots = 5;
const isoDay = (at: string) => at.slice(0, 10);
const currentRule = (c?: Saved) =>
  c && ["trial", "active"].includes(c.view.state) && c.view.rule !== "none"
    ? c.view.rule
    : undefined;

// Single-writer transitions share the research reservation/settlement transaction.
// Only enumerated guidance is executable. Model text never enters this ledger.
export class RecoveryStore {
  readonly rewrites: RewriteStore;
  constructor(
    private db: DatabaseSync,
    private workspace: string,
    private atomic: <T>(run: () => T) => T,
  ) {
    this.rewrites = new RewriteStore(db, workspace, atomic);
    db.exec(`
     CREATE TABLE IF NOT EXISTS recovery_cases(
       workspace TEXT, key TEXT,campaign TEXT,scope TEXT, state TEXT,day TEXT, payload TEXT,
       PRIMARY KEY(workspace,key));
     CREATE TABLE IF NOT EXISTS recovery_events(
       seq INTEGER PRIMARY KEY, workspace TEXT,key TEXT,at TEXT,state TEXT, entry TEXT);
     CREATE INDEX IF NOT EXISTS recovery_event_key ON recovery_events(workspace,key);
     CREATE TABLE IF NOT EXISTS recovery_use(
       workspace TEXT,key TEXT, campaign TEXT,company TEXT,claim TEXT,
       PRIMARY KEY(workspace,key,claim));
   `);
  }
  private decode(payload: unknown): Saved {
    const saved = JSON.parse(String(payload)) as Saved;
    saved.view = incident.parse(saved.view);
    if (
      saved.key !== digest([saved.campaign, saved.scope]) ||
      saved.view.id !== saved.key.slice(0, 10)
    )
      throw Error("Recovery identity mismatch.");
    return saved;
  }
  private get(key: string) {
    const r = this.db
      .prepare("SELECT payload FROM recovery_cases WHERE workspace=? AND key=?")
      .get(this.workspace, key);
    if (!r) return;
    const c = this.decode(r.payload);
    if (c.key !== key) throw Error("Recovery scope mismatch.");
    return c;
  }
  private save(c: Saved, at: string, patch: Partial<Incident>) {
    const view = incident.parse({ ...c.view, ...patch, at });
    const old = this.get(c.key);
    const transition = !old || view.state !== old.view.state;
    if (!transition) view.at = old.view.at;
    const saved = { ...c, view };
    this.db
      .prepare(
        `INSERT INTO recovery_cases VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(workspace,key) DO UPDATE SET state=excluded.state,day=excluded.day,payload=excluded.payload`,
      )
      .run(
        this.workspace,
        c.key,
        c.campaign,
        c.scope,
        view.state,
        saved.day ?? null,
        JSON.stringify(saved),
      );
    if (transition) {
      const payload = JSON.stringify(view);
      this.db
        .prepare(
          "INSERT INTO recovery_events(workspace,key,at,state,entry) VALUES (?,?,?,?,?)",
        )
        .run(this.workspace, c.key, at, view.state, payload);
      this.db
        .prepare(
          "INSERT INTO log(workspace,at,job,action,payload) VALUES(?,?,?,?,?)",
        )
        .run(
          this.workspace,
          at,
          "mission",
          "specialist " + view.state,
          payload,
        );
    }
    return saved;
  }
  private usage(day: string) {
    const r = this.db
      .prepare(
        `SELECT count(day) total,count(*) FILTER(WHERE day=?) today
    FROM recovery_cases WHERE workspace=?`,
      )
      .get(day, this.workspace)!;
    return {
      used: slots * Number(r.total),
      usedToday: slots * Number(r.today),
    };
  }
  summary(budget: Limits, at: string, rewriteBudget?: Limits) {
    const rows = this.db
      .prepare(
        `SELECT key,payload FROM recovery_cases WHERE workspace=? ORDER BY rowid DESC LIMIT 40`,
      )
      .all(this.workspace);
    const cases = rows.map((r) => this.decode(r.payload).view);
    const events = this.db
      .prepare(
        `SELECT key,at,state FROM recovery_events WHERE workspace=? AND key IN
    (SELECT key FROM recovery_cases WHERE workspace=? ORDER BY rowid DESC LIMIT 40) ORDER BY seq`,
      )
      .all(this.workspace, this.workspace)
      .map((r) => ({
        id: String(r.key).slice(0, 10),
        at: r.at,
        state: r.state,
      }));
    return recoverySchema.parse({
      ...budget,
      ...this.usage(isoDay(at)),
      ...(rewriteBudget
        ? {
            rewrites: this.rewrites.summary(
              rewriteBudget,
              at,
              rows.map((r) => String(r.key)),
            ),
          }
        : {}),
      cases,
      events,
    });
  }
  prior(target: Target) {
    // Keep the prompt bounded while remembering every rejected rule, even
    // if the failure has fallen outside the latest five cases.
    const history: Incident[] = [];
    const rejected = new Set<Rule>();
    const rows = this.db
      .prepare(
        "SELECT payload FROM recovery_cases WHERE workspace=? AND scope=? AND key<>? ORDER BY rowid DESC",
      )
      .iterate(this.workspace, target.scope, target.key);
    for (const r of rows) {
      const view = this.decode(r.payload).view;
      const failed =
        view.rule !== "none" &&
        ["rolled back", "blocked", "stopped"].includes(view.state);
      if (history.length < 5 || (failed && !rejected.has(view.rule as Rule)))
        history.push(view);
      if (failed) rejected.add(view.rule as Rule);
    }
    return history;
  }
  affected(campaign: string) {
    return !!this.db
      .prepare(
        "SELECT 1 FROM recovery_cases WHERE workspace=? AND campaign=? LIMIT 1",
      )
      .get(this.workspace, campaign);
  }
  withdrawn(campaign: string) {
    return new Set([
      ...this.rewrites.withdrawn(campaign),
      ...this.db
        .prepare(
          `SELECT u.company FROM recovery_use u LEFT JOIN recovery_cases c ON u.workspace=c.workspace AND u.key=c.key
    WHERE u.workspace=? AND u.campaign=? AND (c.state IS NULL OR c.state!='active')`,
        )
        .all(this.workspace, campaign)
        .map((r) => String(r.company)),
    ]);
  }
  stop(id: string, at: string) {
    return this.atomic(() => {
      const rows = this.db
        .prepare(
          "SELECT payload FROM recovery_cases WHERE workspace=? AND substr(key,1,10)=?",
        )
        .all(this.workspace, id);
      if (rows.length !== 1) throw Error("Choose an unambiguous case ID.");
      const c = this.decode(rows[0].payload);
      this.rewrites.stop(c.key, at);
      if (c.view.state === "stopped") return c.view;
      return this.save(c, at, { state: "stopped", reason: "operator" }).view;
    });
  }
  // Book suspends the mission, jobs and recovery leases in one transaction.
  interrupt(at: string) {
    this.rewrites.reconcile(at, true);
    const rows = this.db
      .prepare(
        `SELECT payload FROM recovery_cases c WHERE workspace=? AND
      (state='testing' OR (state='trial' AND EXISTS (
        SELECT 1 FROM recovery_use u WHERE u.workspace=c.workspace AND u.key=c.key)))`,
      )
      .all(this.workspace);
    for (const row of rows) {
      const c = this.decode(row.payload);
      this.save(c, at, {
        state: c.view.state === "testing" ? "blocked" : "rolled back",
        reason: "interrupted",
      });
    }
  }
  reconcile(at: string) {
    this.atomic(() => {
      this.rewrites.reconcile(at);
      const rows = this.db
        .prepare(
          "SELECT payload FROM recovery_cases WHERE workspace=? AND state IN ('testing','trial')",
        )
        .all(this.workspace);
      for (const r of rows) {
        const c = this.decode(r.payload);
        if (
          c.view.state === "testing" &&
          (c.expires! <= Date.now() || c.day !== isoDay(at))
        )
          this.save(c, at, { state: "blocked", reason: "interrupted" });
        if (
          c.view.state === "trial" &&
          this.db
            .prepare(
              `SELECT 1 FROM recovery_use u JOIN research r ON r.workspace=u.workspace AND r.claim=u.claim
         WHERE u.workspace=? AND u.key=? AND (r.state!='running' OR r.expires<=?) LIMIT 1`,
            )
            .get(this.workspace, c.key, Date.now())
        )
          this.save(c, at, { state: "rolled back", reason: "interrupted" });
      }
    });
  }
  private canEdit(c: Saved) {
    const v = c.view;
    if (v.rule === "none" || !["empty", "long"].includes(v.cause)) return false;
    if (v.state === "blocked" && v.reason === "inconclusive") return true;
    return (
      v.state === "rolled back" &&
      v.reason === "regression" &&
      (c.regression === "empty" || c.regression === "long")
    );
  }
  editable(key: string) {
    const c = this.get(key);
    return !!c && this.canEdit(c);
  }
  route(path: Target[]) {
    const values = path.map((t) => this.get(t.key));
    const repairs = values.filter((c): c is Saved => !!c && !currentRule(c));
    const revisions = () => repairs.map((c) => this.rewrites.get(c.key));
    const changes = revisions();
    const stamp = digest([values, changes]);
    const current = () =>
      stamp === digest([path.map((t) => this.get(t.key)), revisions()]);
    const deployed = changes.filter(
      (r): r is Revision => !!this.rewrites.applied(r),
    );
    const edits = new Map(deployed.map((c) => [c.target.agent, c.edit!]));
    const blocked = repairs.find((c, i) => !this.rewrites.applied(changes[i]));
    const editable =
      blocked && !this.rewrites.get(blocked.key) && this.canEdit(blocked)
        ? blocked
        : undefined;
    // An upstream specialist may be stopped during the paid synthetic tests.
    // Ignore our own lease changes, but never a change to the required route.
    const prefix = blocked ? path.slice(0, blocked.step - 1) : [];
    const prefixSnapshot = () =>
      digest(prefix.map((t) => [this.get(t.key), this.rewrites.get(t.key)]));
    const before = prefixSnapshot();
    const prerequisites = () => prefixSnapshot() === before;
    const pending = blocked?.view.state === "isolated" ? blocked : undefined;
    const applied = values.filter((c): c is Saved => !!currentRule(c));
    const rules = new Map(applied.map((c) => [c.agent, currentRule(c)!]));
    const bind = (claim: Claim) => {
      for (const edit of deployed) this.rewrites.bind(edit, claim);
      for (const c of applied)
        this.db
          .prepare("INSERT INTO recovery_use VALUES (?,?,?,?,?)")
          .run(this.workspace, c.key, c.campaign, claim.company, claim.token);
    };
    const finish = (
      outcome: "completed" | "failed" | "interrupted",
      at: string,
      failure?: { step: string; cause: Fault },
    ) => {
      if (!current()) return;
      for (const edit of deployed)
        this.rewrites.finish(edit, outcome, at, failure?.step);
      for (const c of applied) {
        if (outcome === "completed")
          this.save(c, at, {
            state: "active",
            reason: "verified",
            successes: c.view.successes + 1,
          });
        else if (
          c.view.state === "trial" ||
          (failure?.step === c.agent && outcome === "failed")
        )
          this.save({ ...c, regression: failure?.cause }, at, {
            state: "rolled back",
            reason:
              outcome === "failed" && failure?.step === c.agent
                ? "regression"
                : "interrupted",
          });
      }
      if (outcome !== "failed" || !failure) return;
      const t = path.find((t) => t.agent === failure.step);
      if (!t || this.get(t.key)) return;
      const approved = failure.cause === "long" || failure.cause === "empty";
      const view: Incident = {
        id: t.key.slice(0, 10),
        at,
        step: t.step,
        round: t.round,
        cause: failure.cause,
        state: approved ? "isolated" : "blocked",
        reason: approved ? "waiting" : "unsupported",
        rule: "none",
        successes: 0,
        reproduced: 0,
        passed: 0,
      };
      this.save({ ...t, view }, at, {});
    };
    return {
      pending,
      editable,
      prerequisites,
      edits,
      deployed,
      blocked: blocked?.key,
      restricted: applied[0]?.key,
      current,
      rules,
      bind,
      finish,
    };
  }
  reserve(key: string, budget: Limits, at: string, current: () => boolean) {
    return this.atomic(() => {
      const c = this.get(key);
      if (!c || c.view.state !== "isolated" || !current()) return;
      const day = isoDay(at);
      const u = this.usage(day);
      if (u.used + slots > budget.total || u.usedToday + slots > budget.daily)
        return;
      if (
        this.db
          .prepare(
            "SELECT 1 FROM recovery_cases WHERE workspace=? AND state='testing'",
          )
          .get(this.workspace)
      )
        return;
      const lease = randomUUID();
      this.save({ ...c, lease, expires: Date.now() + 300000, day }, at, {
        state: "testing",
        reason: "testing",
      });
      return lease;
    });
  }
  owns(key: string, lease: string, at: string) {
    const c = this.get(key);
    return (
      !!c &&
      c.lease === lease &&
      c.view.state === "testing" &&
      c.expires! > Date.now() &&
      c.day === isoDay(at)
    );
  }
  settle(
    key: string,
    lease: string,
    at: string,
    current: () => boolean,
    result?: Proposed,
  ) {
    return this.atomic(() => {
      const c = this.get(key);
      if (!c || c.lease !== lease || c.view.state !== "testing")
        return "interrupted";
      if (!this.owns(key, lease, at) || !current() || !result)
        return this.save(c, at, { state: "blocked", reason: "interrupted" })
          .view.state;
      if (
        result.rule === "none" ||
        this.prior(c).some(
          (prev) =>
            prev.rule === result.rule &&
            ["rolled back", "blocked", "stopped"].includes(prev.state),
        )
      )
        return this.save(c, at, { state: "blocked", reason: "inconclusive" })
          .view.state;
      const ok = result.reproduced === 2 && result.passed === 2;
      return this.save(c, at, {
        ...result,
        state: ok ? "trial" : "blocked",
        reason: ok ? "verified" : "inconclusive",
      }).view.state;
    });
  }
}
