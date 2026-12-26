import {
  type Split,
  evaluateSplit,
  type Evaluated,
  freezeSplit,
} from "./audience";
import { PeopleStore } from "./people-store";
import { DailyStore } from "./daily-store";
import { FactoryStore } from "./factory-store";
import { RecoveryStore } from "./recovery-store";
import { rowKey } from "./discovery";
import { BoardStore } from "./board-store";
import { ResearchStore } from "./queue-store";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  cohortSchema,
  compare,
  assess,
  digest,
  type Graph,
  type Cohort,
  type Decision,
} from "./graph";
import {
  assignArm,
  evaluateOutcomes,
  receiptSchema,
  type Receipt,
  type Experiment,
} from "./outcomes";

export const workspace = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,51}$/);
export type Campaign = {
  audienceTest?: { split: Split; focusIds: string[] };
  id: string;
  workspace: string;
  briefHash: string;
  hypothesis: string;
  baseline: Graph;
  candidate: Graph;
  snapshot: string;
  experiment: Omit<Experiment, "receipts">;
};
const time = () => new Date().toISOString();

// All model-visible tools are scoped to a single work request. Only operator
// commands can record observations, inspect individual drafts or choose a scope.
export class ThinArm extends Error {}
export class Book {
  private db: DatabaseSync;
  readonly people: PeopleStore;
  readonly daily: DailyStore;
  readonly factory: FactoryStore;
  readonly recovery: RecoveryStore;
  readonly research: ResearchStore;
  readonly boards: BoardStore;
  readonly workspace: string;
  // Only explicit rehearsal hosts pass null to avoid creating a workspace.
  constructor(
    scope: string,
    directory: string | null = join(__dirname, "evidence"),
  ) {
    this.workspace = workspace.parse(scope);
    if (directory !== null)
      mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(
      directory === null
        ? ":memory:"
        : join(directory, "studio-operator.sqlite3"),
    );
    this.db.exec(`
   PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS standing(workspace TEXT PRIMARY KEY,state TEXT,lease TEXT,expires INTEGER);
   CREATE TABLE IF NOT EXISTS mission_inputs(workspace TEXT,campaign TEXT,cohort TEXT,PRIMARY KEY(workspace,campaign));
   CREATE TABLE IF NOT EXISTS campaigns(workspace TEXT,id TEXT,plan TEXT,PRIMARY KEY(workspace,id));
   CREATE TABLE IF NOT EXISTS observations(workspace TEXT,campaign TEXT,id TEXT,payload TEXT,PRIMARY KEY(workspace,id));
   CREATE TABLE IF NOT EXISTS blocks(workspace TEXT,company TEXT,reason TEXT,PRIMARY KEY(workspace,company));
   CREATE TABLE IF NOT EXISTS log(seq INTEGER PRIMARY KEY,workspace TEXT,at TEXT,job TEXT,action TEXT,payload TEXT);
   CREATE TABLE IF NOT EXISTS lessons(workspace TEXT,campaign TEXT,result TEXT,PRIMARY KEY(workspace,campaign));
  `);
    this.people = new PeopleStore(
      this.db,
      this.workspace,
      (run) => this.transaction(run),
      (details) => this.note("mission", "roles reviewed", details),
    );
    this.factory = new FactoryStore(this.db, this.workspace, (run) =>
      this.transaction(run),
    );
    this.recovery = new RecoveryStore(this.db, this.workspace, (run) =>
      this.transaction(run),
    );
    this.boards = new BoardStore(this.db, this.workspace, (run) =>
      this.transaction(run),
    );
    this.research = new ResearchStore(this.db, this.workspace, (run) =>
      this.transaction(run),
    );
    this.daily = new DailyStore(this.db, this.workspace, this.research, (run) =>
      this.transaction(run),
    );
  }
  close() {
    this.db.close();
  }
  // One controller per workspace. A crashed controller loses its fencing token
  // after ten minutes, including any result that arrives after takeover.
  acquire() {
    const token = randomUUID(),
      now = Date.now();
    const result = this.db
      .prepare(
        `INSERT INTO standing VALUES(?,NULL,?,?)
      ON CONFLICT(workspace) DO UPDATE SET lease=excluded.lease,expires=excluded.expires
      WHERE standing.expires<=?`,
      )
      .run(this.workspace, token, now + 600000, now);
    return result.changes ? token : null;
  }
  release(token: string) {
    this.db
      .prepare(
        "UPDATE standing SET lease=NULL, expires=0 WHERE workspace=? AND lease=?",
      )
      .run(this.workspace, token);
  }
  standing(): unknown {
    const row = this.db
      .prepare("SELECT state FROM standing WHERE workspace=?")
      .get(this.workspace);
    return row?.state ? JSON.parse(String(row.state)) : null;
  }
  suspendWork(token: string, state: object) {
    this.transaction(() => {
      this.saveStanding(token, state);
      this.research.interrupt();
      this.recovery.interrupt(time());
      this.factory.interrupt(time());
      this.daily.interrupt();
    });
  }
  saveStanding(token: string, state: object) {
    const result = this.db
      .prepare(
        "UPDATE standing SET state=? WHERE workspace=? AND lease=? AND expires>?",
      )
      .run(JSON.stringify(state), this.workspace, token, Date.now());
    if (!result.changes) throw Error("Controller lease expired.");
  }
  assigned() {
    const plans = this.db
      .prepare("SELECT plan FROM campaigns WHERE workspace=?")
      .all(this.workspace);
    return new Set<string>(
      plans.flatMap(
        (r) => (JSON.parse(String(r.plan)) as Campaign).experiment.companyIds,
      ),
    );
  }
  blockCompanies(ids: string[]) {
    this.transaction(() => {
      const stop = this.db.prepare(
        "INSERT OR IGNORE INTO blocks VALUES (?,?,?)",
      );
      for (const id of ids) stop.run(this.workspace, id, "source hold");
    });
  }
  honorHolds(cohort: Cohort, discovery = false) {
    this.transaction(() => {
      const stop = this.db.prepare(
        "INSERT OR IGNORE INTO blocks VALUES (?,?,?)",
      );
      const enrolled = this.assigned();
      for (const row of cohort.rows) {
        if (row.evidence.hold?.status === "blocked")
          stop.run(this.workspace, row.id, "source hold");
        else if (
          !discovery &&
          enrolled.has(row.id) &&
          Object.values(row.evidence).some((e) => e.status !== "verified")
        )
          stop.run(this.workspace, row.id, "updated evidence requires review");
      }
    });
  }
  snapshot(id: string): Cohort {
    const row = this.db
      .prepare(
        "SELECT cohort FROM mission_inputs WHERE workspace=? AND campaign=?",
      )
      .get(this.workspace, id);
    if (!row) throw Error("No mission snapshot for this experiment.");
    const saved = cohortSchema.parse(JSON.parse(String(row.cohort)));
    if (digest(saved) !== this.get(id).snapshot)
      throw Error("Mission snapshot has changed.");
    return saved;
  }
  private outcomeGuard(
    plan: Campaign,
    receipts: Receipt[],
    at: string,
  ): Evaluated {
    const id = plan.id;
    const r = plan.audienceTest
      ? evaluateSplit(plan, receipts, at)
      : evaluateOutcomes({ ...plan.experiment, receipts }, at);
    if (r.decision !== "pending" && this.recovery.affected(id))
      return {
        ...r,
        decision: "inconclusive" as const,
        reason:
          "A specialist incident affected this round. Require a clean comparison.",
      };
    return r;
  }
  outcome(id: string, at: string) {
    return this.outcomeGuard(this.get(id), this.evidence(id), at);
  }
  // Export a consistent snapshot even when another process is reserving work.
  readSnapshot<T>(run: () => T) {
    this.db.exec("BEGIN");
    try {
      return run();
    } finally {
      this.db.exec("ROLLBACK");
    }
  }
  private transaction<T>(run: () => T) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const r = run();
      this.db.exec("COMMIT");
      return r;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  note(job: string, action: string, details: object) {
    this.db
      .prepare(
        "INSERT INTO log(workspace,at,job,action,payload) VALUES(?,?,?,?,?)",
      )
      .run(this.workspace, time(), job, action, JSON.stringify(details));
  }
  history(limit = 40) {
    return this.db
      .prepare(
        "SELECT seq,at,job,action,payload FROM log WHERE workspace=? ORDER BY seq DESC LIMIT ?",
      )
      .all(this.workspace, limit)
      .map((r) => ({
        seq: Number(r.seq),
        at: String(r.at),
        job: String(r.job),
        action: String(r.action),
        payload: JSON.parse(String(r.payload)),
      }));
  }
  missionLog() {
    return this.db
      .prepare(
        `SELECT seq, at, action, payload FROM log
          WHERE workspace=? AND (job='mission' OR job LIKE 'day/%'
            OR (action='experiment registered' AND json_extract(payload,'$.id')
              IN (SELECT campaign FROM mission_inputs WHERE workspace=?)))
          UNION ALL
          SELECT max(seq), max(at), action, json_object(
            'count',count(*),'at',max(coalesce(json_extract(payload,'$.at'),at)))
          FROM log WHERE workspace=? AND action IN
            ('research completed','research interrupted','research failed')
          GROUP BY action, json_extract(payload,'$.campaign'),
            substr(coalesce(json_extract(payload,'$.at'),at),1,10)
          ORDER BY seq DESC LIMIT 100`,
      )
      .all(this.workspace, this.workspace, this.workspace)
      .map((r) => ({
        at: String(r.at),
        action: String(r.action),
        payload: JSON.parse(String(r.payload)),
      }));
  }
  intake(id: string) {
    const row = this.db
      .prepare(
        "SELECT payload FROM log WHERE workspace=? AND action='experiment registered' AND json_extract(payload,'$.id')=? LIMIT 1",
      )
      .get(this.workspace, id);
    if (!row) throw Error("Missing original counts.");
    return JSON.parse(String(row.payload)).baseline;
  }
  get(id: string): Campaign {
    const row = this.db
      .prepare("SELECT plan FROM campaigns WHERE workspace=? AND id=?")
      .get(this.workspace, id);
    if (!row) throw Error("Unknown experiment in this workspace.");
    return JSON.parse(String(row.plan));
  }
  lessons() {
    return this.db
      .prepare(
        `SELECT result FROM lessons WHERE workspace=?
         AND (json_extract(result,'$.arms.A.contacted') > 0 OR json_extract(result,'$.arms.B.contacted') > 0)
         ORDER BY rowid DESC LIMIT 12`,
      )
      .all(this.workspace)
      .map((r) => JSON.parse(String(r.result)));
  }
  private evidence(id: string): Receipt[] {
    return this.db
      .prepare(
        "SELECT payload FROM observations WHERE workspace=? AND campaign=? ORDER BY rowid",
      )
      .all(this.workspace, id)
      .map((r) => JSON.parse(String(r.payload)));
  }
  guard(input: Cohort): Cohort {
    return this.applyHolds(input);
  }
  private applyHolds(
    input: Cohort,
    contactedHere?: ReadonlySet<string>,
  ): Cohort {
    // Read historical receipts too. A contact blocks other campaigns even
    // when it fell outside the experiment's measurement window.
    const holds = new Map<string, string>();
    const contacts = this.db
      .prepare(
        `SELECT DISTINCT json_extract(payload,'$.companyId') AS company
         FROM observations WHERE workspace=? AND json_extract(payload,'$.kind')='contacted'`,
      )
      .all(this.workspace);
    for (const { company } of contacts) {
      const id = String(company);
      if (!contactedHere?.has(id)) holds.set(id, "prior contact");
    }
    // Explicit suppressions supersede the same-campaign contact status.
    for (const row of this.db
      .prepare("SELECT company,reason FROM blocks WHERE workspace=?")
      .all(this.workspace)) {
      holds.set(String(row.company), String(row.reason));
    }
    return {
      ...input,
      rows: input.rows.map((r) =>
        holds.has(r.id)
          ? {
              ...r,
              evidence: {
                ...r.evidence,
                hold: {
                  status: "blocked" as const,
                  source: "Local hold · " + holds.get(r.id),
                  observedAt: input.asOf,
                },
              },
            }
          : r,
      ),
    };
  }
  register(
    job: string,
    brief: string,
    hypothesis: string,
    cohort: Cohort,
    baseline: Graph,
    candidate: Graph,
    days: number,
    startedAt = time(),
    mission?: {
      token: string;
      audience?: { split: Split };
      commit: (plan: Campaign) => object;
    },
  ) {
    z.iso.datetime().parse(startedAt);
    z.int().min(1).max(365).parse(days);
    z.string().trim().min(5).max(350).parse(hypothesis);
    const normalized = cohortSchema.parse(cohort);
    const snapshot = digest(normalized);
    const briefHash = digest(brief);
    return this.transaction(() => {
      const { a, b, matched, changed } = compare(
        baseline,
        candidate,
        this.guard(normalized),
      );
      const id = digest([
        this.workspace,
        snapshot,
        a.revision,
        b.revision,
        briefHash,
        days,
      ]);
      const saved = this.db
        .prepare("SELECT plan FROM campaigns WHERE workspace=? AND id=?")
        .get(this.workspace, id);
      // Replaying a registration returns the frozen assignment, even if
      // subsequent receipts have made every participant ineligible.
      if (saved) {
        if (mission) throw Error("Assignment already exists.");
        return this.get(id);
      }
      if (mission) {
        const assigned = this.assigned();
        if (changed.some((id) => assigned.has(id)))
          throw Error("This cohort already has an experiment.");
      }
      if (!changed.length)
        throw Error(
          "No eligible company has different copy in both arms. Change the proposal.",
        );
      if (mission) {
        const aCount = changed.filter(
          (company) => assignArm(id, company) === "A",
        ).length;
        if (Math.min(aCount, changed.length - aCount) < 30)
          throw new ThinArm("Each arm requires at least 30 assignments.");
      }
      const experiment = {
        format: "studio.outcomes/v1" as const,
        experimentId: id,
        revisionA: a.revision,
        revisionB: b.revision,
        startedAt,
        windowDays: days,
        companyIds: changed,
      };
      const audienceTest = mission?.audience
        ? freezeSplit(normalized, changed, id, mission.audience.split)
        : undefined;
      if (audienceTest === null)
        throw new ThinArm("Each audience must have 30 companies in both arms.");
      const plan: Campaign = {
        ...(audienceTest ? { audienceTest } : {}),
        id,
        workspace: this.workspace,
        briefHash,
        hypothesis,
        baseline: a.graph,
        candidate: b.graph,
        snapshot,
        experiment,
      };
      this.db
        .prepare("INSERT INTO campaigns VALUES (?,?,?)")
        .run(this.workspace, id, JSON.stringify(plan));
      if (mission) {
        this.db
          .prepare("INSERT INTO mission_inputs VALUES(?,?,?)")
          .run(this.workspace, id, JSON.stringify(normalized));
        this.saveStanding(mission.token, mission.commit(plan));
      }
      this.note(job, "experiment registered", {
        id,
        startedAt,
        days,
        eligibleInBoth: matched.length,
        assigned: changed.length,
        baseline: a.summary,
        candidate: b.summary,
        next: "Inspect the paired drafts. Nothing has been contacted.",
      });
      return plan;
    });
  }
  managed(id: string) {
    return !!this.db
      .prepare("SELECT 1 FROM mission_inputs WHERE workspace=? AND campaign=?")
      .get(this.workspace, id);
  }
  record(id: string, input: unknown, asOf = time(), token?: string) {
    const fresh = z.array(receiptSchema).max(50000).parse(input);
    return this.transaction(() => {
      const plan = this.get(id);
      if (
        fresh.length &&
        this.managed(id) &&
        (!token ||
          !this.db
            .prepare(
              "SELECT 1 FROM standing WHERE workspace=? AND lease=? AND expires>?",
            )
            .get(this.workspace, token, Date.now()))
      )
        throw Error("Mission outcomes require the active controller.");
      const observed = this.evidence(id);
      const result = this.outcomeGuard(plan, [...observed, ...fresh], asOf);
      if (fresh.some((r) => Date.parse(r.at) > Date.parse(asOf)))
        throw Error("Cannot record a future observation.");
      let added = 0;
      for (const receipt of fresh) {
        const old = this.db
          .prepare(
            "SELECT campaign,payload FROM observations WHERE workspace=? AND id=?",
          )
          .get(this.workspace, receipt.id);
        if (
          old &&
          (old.campaign !== id || old.payload !== JSON.stringify(receipt))
        )
          throw Error("Conflicting receipt ID.");
        if (old) continue;
        this.db
          .prepare("INSERT INTO observations VALUES(?,?,?,?)")
          .run(this.workspace, id, receipt.id, JSON.stringify(receipt));
        if (["opt_out", "wrong_team", "hard_bounce"].includes(receipt.kind))
          this.db
            .prepare(
              `INSERT INTO blocks VALUES(?,?,?)
               ON CONFLICT(workspace,company) DO UPDATE SET reason=excluded.reason
               WHERE excluded.reason='opt_out'`,
            )
            .run(this.workspace, receipt.companyId, receipt.kind);
        added++;
      }
      const { decision, arms, closesAt } = result;
      const hasContacts = arms.A.contacted + arms.B.contacted > 0;
      if (
        decision === "inconclusive" &&
        !hasContacts &&
        !result.unmatched &&
        !arms.A.contaminated &&
        !arms.B.contaminated
      )
        result.reason =
          "No contact was recorded inside the observation window.";
      const { reason } = result;
      const lesson = {
        ...(result.audiences ? { audiences: result.audiences } : {}),
        id,
        hypothesis: plan.hypothesis,
        decision,
        reason,
        arms,
        closesAt,
        revisionA: plan.experiment.revisionA,
        revisionB: plan.experiment.revisionB,
      };
      const previous = this.db
        .prepare("SELECT result FROM lessons WHERE workspace=? AND campaign=?")
        .get(this.workspace, id);
      const changed =
        decision !== "pending" &&
        // Never learn from an empty trial. A late correction can still
        // invalidate a previously stored result.
        (hasContacts || !!previous) &&
        previous?.result !== JSON.stringify(lesson);
      if (changed)
        this.db
          .prepare(
            "INSERT INTO lessons VALUES(?,?,?) ON CONFLICT(workspace,campaign) DO UPDATE SET result=excluded.result",
          )
          .run(this.workspace, id, JSON.stringify(lesson));
      if (added || changed)
        this.note(id, "evidence evaluated", {
          added,
          decision,
          reason,
          closesAt,
          next:
            decision === "pending"
              ? "Recheck at the end of the fixed window."
              : decision === "inconclusive"
                ? "Review missing evidence and uncertainty. Do not pick a winner."
                : "Use the observed result in the next design. Preserve all holds.",
        });
      return { ...result, added };
    });
  }
  sweep(asOf = time()) {
    const plans = this.db
      .prepare("SELECT id FROM campaigns WHERE workspace=? ORDER BY rowid")
      .all(this.workspace);
    return plans.map((r) => this.record(String(r.id), [], asOf));
  }
  // A tick can be retried after interruption. The underlying evaluations are
  // idempotent and only a finished tick gets a receipt in the work log.
  tick(now = new Date()) {
    const at = now.toISOString();
    const day = "day/" + at.slice(0, 10),
      hour = "hour/" + at.slice(0, 13);
    const logged = (key: string) =>
      this.db
        .prepare(
          "SELECT payload FROM log WHERE workspace=? AND job=? AND action=? LIMIT 1",
        )
        .get(this.workspace, key, "work plan");
    const previous = logged(hour);
    if (previous)
      return { replayed: true, report: JSON.parse(String(previous.payload)) };
    this.transaction(() => {
      if (!logged(day))
        this.note(day, "work plan", {
          at,
          priorities: [
            "Recheck holds and recorded outcomes.",
            "Investigate conflicting assignments and missing evidence.",
            "Keep untested revisions in review.",
          ],
        });
    });
    const results = this.sweep(at);
    const report = {
      at,
      open: results.filter((r) => r.decision === "pending").length,
      investigate: results
        .filter(
          (r) =>
            r.unmatched ||
            r.arms.A.contaminated ||
            r.arms.B.contaminated ||
            r.decision === "inconclusive",
        )
        .map((r) => r.experimentId),
      nextClose:
        results
          .filter((r) => r.decision === "pending")
          .map((r) => r.closesAt)
          .sort()[0] ?? null,
      lessons: this.lessons().length,
      next: "Review evidence gaps, then recheck next UTC hour. No campaign is activated.",
    };
    return this.transaction(() => {
      const prior = logged(hour);
      if (prior)
        return { replayed: true, report: JSON.parse(String(prior.payload)) };
      this.note(hour, "work plan", report);
      return { replayed: false, report };
    });
  }
  // Reload the original snapshot by digest. A later opt-out always takes priority.
  inspect(id: string, cohort: Cohort, asOf?: Date) {
    const plan = this.get(id);
    const normalized = cohortSchema.parse(cohort);
    if (digest(normalized) !== plan.snapshot)
      throw Error(
        "Snapshot differs from this experiment. Use its original input.",
      );
    const assigned = new Set(plan.experiment.companyIds);
    const contacted = new Set(
      this.evidence(id)
        .filter((r) => r.kind === "contacted")
        .map((r) => r.companyId),
    );
    const current = this.standing() as {
      phase: string;
      present?: string[];
      discovery?: unknown;
      maxAgeHours?: number;
      lastCheck?: string;
      trials: { id: string }[];
    } | null;
    const paused =
      current?.trials.some((t) => t.id === id) &&
      (current.phase !== "observing" || current.trials.at(-1)?.id !== id);
    const present =
      current?.present && current.trials.some((t) => t.id === id)
        ? new Set(current.present)
        : undefined;
    const time = asOf?.getTime();
    const currentBoard =
      current?.discovery && present && !paused ? this.boards.rows() : null;
    const retired = this.recovery.withdrawn(id);
    const renewed = normalized.rows.map((row) => {
      if (!present?.has(row.id)) return row;
      const updated = currentBoard?.get(row.id) ?? row;
      if (
        currentBoard &&
        (!currentBoard.has(row.id) ||
          rowKey(updated, true) !== rowKey(row, true))
      ) {
        retired.add(row.id);
        return row;
      }
      if (
        time !== undefined &&
        current?.lastCheck &&
        current.maxAgeHours &&
        (time - Date.parse(current.lastCheck) > 7200000 ||
          time >=
            Date.parse(plan.experiment.startedAt) +
              plan.experiment.windowDays * 86400000 ||
          Object.values(updated.evidence).some(
            (e) =>
              time - Date.parse(e.observedAt) >= current.maxAgeHours! * 3600000,
          ))
      )
        retired.add(row.id);
      return updated;
    });
    const safe = this.applyHolds({ ...normalized, rows: renewed }, contacted);
    const a = assess(plan.baseline, safe),
      b = assess(plan.candidate, safe);
    return safe.rows.map((row, i) => {
      const arm = assigned.has(row.id) ? assignArm(id, row.id) : null;
      const d: Decision = arm === "A" ? a.decisions[i] : b.decisions[i];
      const suspended =
        paused || retired.has(row.id) || (present && !present.has(row.id));
      const visible =
        d.status === "review" && arm && !contacted.has(row.id) && !suspended;
      const status =
        contacted.has(row.id) && d.status === "review"
          ? "contacted"
          : suspended && arm && d.status === "review"
            ? "suspended"
            : !arm && d.status === "review"
              ? "outside experiment"
              : d.status;
      return {
        companyId: row.id,
        company: row.company,
        opening: row.opening,
        owner: row.owner,
        arm,
        status,
        reason:
          status === "contacted"
            ? "prior contact"
            : status === "suspended"
              ? "mission suspended"
              : status === "outside experiment"
                ? "not assigned"
                : d.reason,
        next:
          status === "contacted"
            ? "Wait for a recorded outcome."
            : status === "suspended"
              ? "Inspect the latest mission check before review."
              : status === "outside experiment"
                ? "No action in this experiment."
                : d.next,
        path: d.path,
        evidence: row.evidence,
        ...(visible ? { draft: d.draft } : {}),
      };
    });
  }
  start() {
    const id = randomUUID();
    this.note(id, "planning", {
      next: "Compare a proposed revision with the same companies.",
    });
    return id;
  }
}
