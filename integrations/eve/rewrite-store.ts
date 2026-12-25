import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { rewrite, rewrites, type Rewrite } from "../../app/agents/rewrite";
import { editSchema, editId, type Edit } from "./rewrite-program";
import { digest } from "./graph";
import type { Claim, Limits } from "./queue-store";
import type { Target } from "./recovery-store";

export type Revision = {
  target: Target;
  day: string;
  lease: string;
  expires: number;
  original: string;
  view: Rewrite;
  edit?: Edit;
  version?: string;
};
export type Evaluation = { edit?: Edit; reproduced: number; passed: number };
const slots = 5;
const deployment = (c: Revision) =>
  c.view.state === "trial" || c.view.state === "active";
const closed = (v: Rewrite) =>
  ["blocked", "rolled back", "stopped"].includes(v.state);

// Keep every new edit separate from the previous repair. Reactivating a
// specialist must never bring a packet from the failed experiment back.
export class RewriteStore {
  constructor(
    private db: DatabaseSync,
    private workspace: string,
    private atomic: <T>(run: () => T) => T,
  ) {
    db.exec(`
    CREATE TABLE IF NOT EXISTS specialist_edits(
      workspace TEXT, key TEXT, scope TEXT, state TEXT, day TEXT, body TEXT, seal TEXT,
      PRIMARY KEY(workspace,key));
    CREATE TABLE IF NOT EXISTS edit_use(
      workspace TEXT,key TEXT, campaign TEXT, company TEXT,claim TEXT,
      PRIMARY KEY(workspace,key,claim));
  `);
  }
  private decode(row: Record<string, unknown>) {
    const c = JSON.parse(String(row.body)) as Revision;
    const { target: t, view: v } = c;
    rewrite.parse(v);
    if (
      digest(c) !== row.seal ||
      row.key !== t.key ||
      row.scope !== t.scope ||
      row.day !== c.day ||
      v.state !== row.state ||
      t.key !== digest([t.campaign, t.scope]) ||
      v.id !== t.key.slice(0, 10) ||
      !!c.edit !== !!v.revision ||
      c.version?.slice(0, 10) !== v.revision ||
      (c.edit &&
        (editId(t.scope, c.edit) !== c.version || c.edit.tool !== v.tool))
    )
      throw Error("Specialist edit integrity check failed.");
    return c;
  }
  get(key: string) {
    const row = this.db
      .prepare("SELECT * FROM specialist_edits WHERE workspace=? AND key=?")
      .get(this.workspace, key);
    return row ? this.decode(row) : undefined;
  }
  inspect(id: string) {
    const rows = this.db
      .prepare(
        "SELECT * FROM specialist_edits WHERE workspace=? AND substr(key,1,10)=?",
      )
      .all(this.workspace, id);
    if (rows.length !== 1) throw Error("Choose an unambiguous edited case.");
    return this.decode(rows[0]);
  }
  private save(c: Revision, at: string, patch: Partial<Rewrite>) {
    const view = rewrite.parse({ ...c.view, ...patch, at });
    const next = { ...c, view };
    const { key, scope } = c.target;
    this.db
      .prepare(
        `INSERT INTO specialist_edits VALUES (?,?,?,?,?,?,?) ON CONFLICT(workspace,key)
     DO UPDATE SET state=excluded.state,body=excluded.body,seal=excluded.seal`,
      )
      .run(
        this.workspace,
        key,
        scope,
        view.state,
        c.day,
        JSON.stringify(next),
        digest(next),
      );
    this.db
      .prepare(
        "INSERT INTO log(workspace,at,job,action,payload) VALUES(?,?,?,?,?)",
      )
      .run(
        this.workspace,
        at,
        "mission",
        "specialist edit " + view.state,
        JSON.stringify(view),
      );
    return view.state;
  }
  private usage(day: string) {
    const r = this.db
      .prepare(
        "SELECT count(*) total,count(*) FILTER(WHERE day=?) today FROM specialist_edits WHERE workspace=?",
      )
      .get(day, this.workspace)!;
    return {
      used: slots * Number(r.total),
      usedToday: slots * Number(r.today),
    };
  }
  summary(budget: Limits, at: string, keys: string[]) {
    const cases = keys.flatMap((k) => this.get(k)?.view ?? []);
    return rewrites.parse({ ...budget, ...this.usage(at.slice(0, 10)), cases });
  }
  prior(target: Target) {
    return this.db
      .prepare(
        "SELECT * FROM specialist_edits WHERE workspace=? AND scope=? AND key<>? ORDER BY rowid DESC",
      )
      .all(this.workspace, target.scope, target.key)
      .map((r) => this.decode(r));
  }
  reserve(
    target: Target,
    original: string,
    budget: Limits,
    at: string,
    current: () => boolean,
  ) {
    return this.atomic(() => {
      const { key } = target,
        day = at.slice(0, 10);
      const u = this.usage(day);
      if (
        this.get(key) ||
        u.used + slots > budget.total ||
        u.usedToday + slots > budget.daily ||
        !current()
      )
        return;
      if (
        this.db
          .prepare(
            "SELECT 1 FROM specialist_edits WHERE workspace=? AND state='testing'",
          )
          .get(this.workspace)
      )
        return;
      const lease = randomUUID();
      const { scope, campaign, round, step, agent } = target;
      this.save(
        {
          target: { key, scope, campaign, round, step, agent },
          day,
          lease,
          expires: Date.now() + 300000,
          original,
          view: {
            id: key.slice(0, 10),
            state: "testing",
            reason: "testing",
            at,
            successes: 0,
            reproduced: 0,
            passed: 0,
          },
        },
        at,
        {},
      );
      return lease;
    });
  }
  owns(key: string, lease: string, at: string) {
    const c = this.get(key);
    return (
      !!c &&
      c.lease === lease &&
      c.view.state === "testing" &&
      c.day === at.slice(0, 10) &&
      c.expires > Date.now()
    );
  }
  settle(
    key: string,
    lease: string,
    at: string,
    current: () => boolean,
    result?: Evaluation,
  ) {
    return this.atomic(() => {
      const c = this.get(key);
      if (!c || c.lease !== lease || c.view.state !== "testing")
        return "interrupted";
      if (!this.owns(key, lease, at) || !current() || !result)
        return this.save(c, at, { state: "blocked", reason: "interrupted" });
      if (!result.edit)
        return this.save(c, at, { state: "blocked", reason: "inconclusive" });
      const edit = editSchema.parse(result.edit);
      const version = editId(c.target.scope, edit);
      if (
        this.prior(c.target).some(
          (prev) => prev.version === version && closed(prev.view),
        )
      )
        return this.save(c, at, { state: "blocked", reason: "inconclusive" });
      const { reproduced, passed } = result;
      const ok = passed === 2 && reproduced === 2;
      return this.save({ ...c, edit, version }, at, {
        state: ok ? "trial" : "blocked",
        reason: ok ? "verified" : "inconclusive",
        revision: version.slice(0, 10),
        tool: edit.tool,
        reproduced,
        passed,
      });
    });
  }
  // Called inside the same transaction as the parent recovery state.
  stop(key: string, at: string) {
    const c = this.get(key);
    if (c && c.view.state !== "stopped")
      this.save(c, at, { state: "stopped", reason: "operator" });
  }
  reconcile(at: string, suspended = false) {
    const rows = this.db
      .prepare(
        "SELECT * FROM specialist_edits WHERE workspace=? AND state IN ('testing','trial')",
      )
      .all(this.workspace);
    for (const row of rows) {
      const c = this.decode(row);
      if (
        c.view.state === "testing" &&
        (suspended || !this.owns(c.target.key, c.lease, at))
      )
        this.save(c, at, { state: "blocked", reason: "interrupted" });
      if (
        c.view.state === "trial" &&
        this.db
          .prepare(
            `SELECT 1 FROM edit_use u LEFT JOIN research r ON r.workspace=u.workspace AND r.claim=u.claim
       WHERE u.workspace=? AND u.key=? AND (r.state IS NULL OR r.state!='running' OR r.expires<=?) LIMIT 1`,
          )
          .get(this.workspace, c.target.key, Date.now())
      )
        this.save(c, at, { state: "rolled back", reason: "interrupted" });
    }
  }
  withdrawn(campaign: string) {
    return this.db
      .prepare(
        `SELECT u.company FROM edit_use u LEFT JOIN specialist_edits e ON u.workspace=e.workspace AND u.key=e.key
     WHERE u.workspace=? AND u.campaign=? AND (e.state IS NULL OR e.state!='active')`,
      )
      .all(this.workspace, campaign)
      .map((r) => String(r.company));
  }
  applied(c: Revision | undefined) {
    return c && deployment(c) ? c : undefined;
  }
  bound(campaign: string, company: string) {
    const rows = this.db
      .prepare(
        "SELECT key FROM edit_use WHERE workspace=? AND campaign=? AND company=?",
      )
      .all(this.workspace, campaign, company);
    return rows.map((row) => {
      const c = this.get(String(row.key));
      if (!c || c.view.state !== "active" || c.target.campaign !== campaign)
        throw Error("Specialist edit withdrawn.");
      return c;
    });
  }
  bind(c: Revision, claim: Claim) {
    if (!deployment(c) || claim.campaign !== c.target.campaign)
      throw Error("Invalid specialist revision.");
    this.db
      .prepare("INSERT INTO edit_use VALUES(?,?,?,?,?)")
      .run(
        this.workspace,
        c.target.key,
        c.target.campaign,
        claim.company,
        claim.token,
      );
  }
  finish(
    c: Revision,
    outcome: "completed" | "failed" | "interrupted",
    at: string,
    step?: string,
  ) {
    if (outcome === "completed")
      this.save(c, at, {
        state: "active",
        reason: "verified",
        successes: c.view.successes + 1,
      });
    else if (
      c.view.state === "trial" ||
      (step === c.target.agent && outcome === "failed")
    )
      this.save(c, at, {
        state: "rolled back",
        reason:
          outcome === "failed" && step === c.target.agent
            ? "regression"
            : "interrupted",
      });
  }
}
