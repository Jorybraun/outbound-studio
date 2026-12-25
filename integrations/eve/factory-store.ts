import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { factorySchema, type Factory } from "../../app/agents/factory";
import { baseline, checks, requirements } from "./factory-compiler";
import type { Review } from "./factory-git";
import { digest } from "./graph";
import type { Limits } from "./queue-store";

type RecordState = {
  key: string;
  requirements: typeof requirements;
  view: Factory;
  lastCheck: string;
  lastAttempt?: string;
  grant?: { lease: string; expires: number; day: string };
  artifact?: Review;
};
const hour = 3600000;
const day = (at: string) => at.slice(0, 10);

export class FactoryStore {
  constructor(
    private db: DatabaseSync,
    private workspace: string,
    private atomic: <T>(run: () => T) => T,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS code_cases(
    workspace TEXT, key TEXT, body TEXT, PRIMARY KEY(workspace,key));
    CREATE TABLE IF NOT EXISTS code_active(workspace TEXT PRIMARY KEY, key TEXT);
    CREATE TABLE IF NOT EXISTS code_attempts(
    workspace TEXT, key TEXT, lease TEXT, day TEXT, PRIMARY KEY(workspace,lease));`);
  }
  private get(id?: string) {
    const rows = id
      ? this.db
          .prepare(
            "SELECT key,body FROM code_cases WHERE workspace=? AND substr(key,1,10)=?",
          )
          .all(this.workspace, id)
      : this.db
          .prepare(
            "SELECT key,body FROM code_cases WHERE workspace=? AND key=(SELECT key FROM code_active WHERE workspace=?)",
          )
          .all(this.workspace, this.workspace);
    if (!rows.length) return;
    if (rows.length !== 1) throw Error("Ambiguous maintenance case.");
    const c = JSON.parse(String(rows[0].body)) as RecordState;
    c.view = factorySchema.parse(c.view);
    if (c.key !== rows[0].key || c.view.id !== c.key.slice(0, 10))
      throw Error("Code case identity mismatch.");
    return c;
  }
  private usage(at: string) {
    const row = this.db
      .prepare(
        "SELECT count(*) used,count(*) FILTER(WHERE day=?) today FROM code_attempts WHERE workspace=?",
      )
      .get(day(at), this.workspace)!;
    return { used: Number(row.used), usedToday: Number(row.today) };
  }
  private save(c: RecordState, at: string, change: Partial<Factory>) {
    const old = this.get(c.view.id);
    c.view = factorySchema.parse({ ...c.view, ...change, ...this.usage(at) });
    this.db
      .prepare(
        "INSERT INTO code_cases VALUES(?,?,?) ON CONFLICT(workspace,key) DO UPDATE SET body=excluded.body",
      )
      .run(this.workspace, c.key, JSON.stringify(c));
    if (
      !old ||
      old.view.state !== c.view.state ||
      (c.view.state === "watching" &&
        old.view.observations !== c.view.observations)
    )
      this.db
        .prepare(
          "INSERT INTO log(workspace,at,job,action,payload) VALUES(?,?,?,?,?)",
        )
        .run(
          this.workspace,
          at,
          "mission",
          "software " + c.view.state,
          JSON.stringify({
            at,
            id: c.view.id,
            affected: c.view.affected,
            attempt: c.view.attempts,
            patch: c.view.patch?.revision,
          }),
        );
    return c.view;
  }
  summary(at: string) {
    const c = this.get();
    if (c) return factorySchema.parse({ ...c.view, ...this.usage(at) });
  }
  artifact(id: string) {
    const c = this.get(id);
    if (
      !c?.artifact ||
      this.get()?.key !== c.key ||
      c.view.state !== "review" ||
      c.view.patch?.revision !== c.artifact.revision ||
      c.view.patch.ticket !== c.artifact.ticket
    )
      throw Error("No active review.");
    return c.artifact;
  }
  // Record at most one recurrence per elapsed hour. Repeated dispatches and
  // wake-ups on one input do not turn a single bad sample into many incidents.
  observe(config: string, affected: number, budget: Limits, at: string) {
    const policy = baseline();
    const key = digest([requirements, config, policy.source]);
    return this.atomic(() => {
      const id = key.slice(0, 10);
      const previous = this.get();
      if (previous && previous.lastCheck > at)
        throw Error("Stale software check.");
      if (
        previous &&
        previous.key !== key &&
        previous.view.state !== "stopped"
      ) {
        delete previous.grant;
        previous.lastCheck = at;
        this.save(previous, at, { state: "resolved", affected: 0 });
      }
      const old = this.get(id);
      if (!old && !affected) return;
      this.db
        .prepare(
          "INSERT INTO code_active VALUES(?,?) ON CONFLICT(workspace) DO UPDATE SET key=excluded.key",
        )
        .run(this.workspace, key);
      if (!old) {
        return this.save(
          {
            key,
            requirements,
            lastCheck: at,
            view: {
              id,
              ...budget,
              used: 0,
              usedToday: 0,
              firstAt: at,
              lastAt: at,
              observations: 1,
              affected,
              state: "watching",
              attempts: 0,
              before: policy.before,
              checks: checks.length,
              failed: policy.failed,
              proposals: [],
            },
          },
          at,
          {},
        );
      }
      if (old.key !== key || old.lastCheck > at)
        throw Error("Stale maintenance check.");
      old.lastCheck = at;
      if (old.view.state === "stopped") return this.save(old, at, {});
      if (!affected) {
        delete old.grant;
        return this.save(old, at, { state: "resolved", affected: 0 });
      }
      if (old.grant && !this.owns(id, old.grant.lease, at)) {
        delete old.grant;
        return this.save(old, at, { state: "blocked", affected });
      }
      const seen = old.view;
      if (seen.state === "resolved" && !seen.patch)
        return this.save(old, at, {
          firstAt: at,
          lastAt: at,
          observations: 1,
          affected,
          state: "watching",
        });
      const increment = Date.parse(at) - Date.parse(seen.lastAt) >= hour;
      const state = seen.patch
        ? "review"
        : seen.state === "watching" && increment
          ? "isolated"
          : seen.state;
      return this.save(old, at, {
        state,
        affected,
        ...(increment
          ? { lastAt: at, observations: seen.observations + 1 }
          : {}),
      });
    });
  }
  reserve(id: string, at: string, current: () => boolean) {
    return this.atomic(() => {
      const c = this.get(id);
      if (
        !c ||
        this.get()?.key !== c.key ||
        c.grant ||
        c.lastCheck !== at ||
        !["isolated", "blocked"].includes(c.view.state) ||
        !c.view.failed ||
        c.view.observations < 2 ||
        c.view.attempts >= 3 ||
        (c.lastAttempt && Date.parse(at) - Date.parse(c.lastAttempt) < hour) ||
        !current()
      )
        return;
      const u = this.usage(at);
      if (u.used >= c.view.total || u.usedToday >= c.view.daily) return;
      const lease = randomUUID();
      c.grant = { lease, expires: Date.now() + 300000, day: day(at) };
      c.lastAttempt = at;
      this.db
        .prepare("INSERT INTO code_attempts VALUES(?,?,?,?)")
        .run(this.workspace, c.key, lease, day(at));
      this.save(c, at, { state: "testing", attempts: c.view.attempts + 1 });
      return lease;
    });
  }
  owns(id: string, lease: string, at: string) {
    const c = this.get(id);
    return (
      !!c?.grant &&
      this.get()?.key === c.key &&
      c.grant.lease === lease &&
      c.grant.day === day(at) &&
      c.grant.expires > Date.now() &&
      c.view.state === "testing"
    );
  }
  settle(
    id: string,
    lease: string,
    at: string,
    current: () => boolean,
    proposals: Factory["proposals"],
    artifact?: Review,
  ) {
    return this.atomic(() => {
      const c = this.get(id);
      if (!c?.grant || c.grant.lease !== lease) return "interrupted";
      const verified = this.owns(id, lease, at) && current();
      delete c.grant;
      if (!verified) return this.save(c, at, { state: "blocked" }).state;
      const all = [...c.view.proposals, ...proposals];
      if (!artifact)
        return this.save(c, at, { state: "blocked", proposals: all }).state;
      const { ticket, revision, verified: passed, reversible } = artifact;
      c.artifact = artifact;
      return this.save(c, at, {
        state: "review",
        proposals: all,
        patch: { ticket, revision, verified: passed, reversible },
      }).state;
    });
  }
  // Included in the same transaction as a paused or failed supervisor.
  interrupt(at: string) {
    const c = this.get();
    if (c?.grant) {
      delete c.grant;
      this.save(c, at, { state: "blocked" });
    }
  }
  stop(id: string, at: string) {
    return this.atomic(() => {
      const c = this.get(id);
      if (!c) throw Error("Unknown software case.");
      delete c.grant;
      return this.save(c, at, { state: "stopped" });
    });
  }
}
