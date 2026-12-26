import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  choiceSchema,
  daySchema,
  dailySchema,
  type Choice,
  type Day,
} from "../../app/agents/daily";
import type { ResearchStore, Limits } from "./queue-store";
type Action = Day["events"][number]["action"];
export type Load = Pick<Day, "round" | "waiting" | "capacity" | "lesson"> & {
  campaign: string;
};
type RecordData = {
  campaign: string;
  view: Day;
  lastAttempt?: string;
  lease?: { id: string; expires: number };
  decision?: string;
};
export type Ticket = {
  campaign: string;
  day: string;
  revision: string;
  order: Choice["order"];
  started: number;
};
const hour = 3600000;
const attempts = (d: Day) => d.a + d.b;
const today = (at: string) => at.slice(0, 10);
const key = (c: RecordData) => [c.campaign, c.view.day] as const;

// Daily choices are scoped to a pinned experiment, a UTC day and the operator
// workspace. The research table remains the authority for attempts and results.
export class DailyStore {
  constructor(
    private db: DatabaseSync,
    private workspace: string,
    private research: ResearchStore,
    private atomic: <T>(run: () => T) => T,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS daily_plans(
    workspace TEXT,campaign TEXT,day TEXT,body TEXT,
    PRIMARY KEY(workspace,campaign,day));
    CREATE TABLE IF NOT EXISTS daily_sessions(
    workspace TEXT, day TEXT, run TEXT, PRIMARY KEY(workspace,run));`);
  }
  private read(row: Record<string, unknown>) {
    const c = JSON.parse(String(row.body)) as RecordData;
    c.view = daySchema.parse(c.view);
    if (row.campaign !== c.campaign || row.day !== c.view.day)
      throw Error("Daily record changed.");
    return c;
  }
  private latest() {
    const row = this.db
      .prepare(
        "SELECT * FROM daily_plans WHERE workspace=? ORDER BY rowid DESC LIMIT 1",
      )
      .get(this.workspace);
    if (row) return this.read(row);
  }
  private save(c: RecordData) {
    daySchema.parse(c.view);
    this.db
      .prepare(
        "INSERT INTO daily_plans VALUES(?,?,?,?) ON CONFLICT(workspace,campaign,day) DO UPDATE SET body=excluded.body",
      )
      .run(this.workspace, ...key(c), JSON.stringify(c));
  }
  private log(c: RecordData, action: Action, at: string, count = 0) {
    const d = c.view;
    d.events.unshift({ action, at, count });
    d.events.length = Math.min(24, d.events.length);
    this.db
      .prepare(
        "INSERT INTO log(workspace,at,job,action,payload) VALUES(?,?,?,?,?)",
      )
      .run(
        this.workspace,
        at,
        "mission",
        "daily " + action,
        JSON.stringify({ at, round: d.round, count, day: d.day }),
      );
  }
  private progress(c: RecordData, at: string) {
    const d = c.view,
      now = this.research.dayProgress(...key(c));
    const added = now.a + now.b - attempts(d);
    if (added > 0) this.log(c, "started", at, added);
    for (const k of ["completed", "interrupted", "failed"] as const) {
      if (now[k] > d[k]) this.log(c, k, at, now[k] - d[k]);
    }
    Object.assign(d, now);
    if (d.state === "working" && attempts(d) === d.target && !d.running) {
      d.state = "reached";
      this.log(c, "reached", at, d.target);
    }
  }
  private change(
    c: RecordData,
    action: "closed" | "limited" | "blocked" | "suspended",
    at: string,
    issue?: Day["issue"],
  ) {
    if (action !== "closed")
      c.view.issue =
        issue ??
        (action === "blocked"
          ? "assessment"
          : action === "limited"
            ? "route"
            : "recheck");
    if (c.view.state !== action) {
      delete c.lease;
      c.view.state = action;
      this.log(c, action, at);
    }
  }
  usage(at: string) {
    const r = this.db
      .prepare(
        "SELECT count(*) used, count(*) FILTER(WHERE day=?) usedToday FROM daily_sessions WHERE workspace=?",
      )
      .get(today(at), this.workspace)!;
    return { used: Number(r.used), usedToday: Number(r.usedToday) };
  }
  history() {
    return this.db
      .prepare(
        "SELECT * FROM daily_plans WHERE workspace=? ORDER BY rowid DESC LIMIT 7",
      )
      .all(this.workspace)
      .map((row) => {
        const c = this.read(row);
        const v = { ...c.view, ...this.research.dayProgress(...key(c)) };
        // A reservation can finish just before the supervisor refreshes this view.
        if (v.state === "working" && attempts(v) === v.target && !v.running)
          v.state = "reached";
        return daySchema.parse(v);
      });
  }
  retryTime(at: string, budget: Limits) {
    const c = this.latest();
    if (
      !c?.lastAttempt ||
      c.view.day !== today(at) ||
      c.decision ||
      c.view.state !== "blocked"
    )
      return;
    const u = this.usage(at);
    if (u.used < budget.total && u.usedToday < budget.daily)
      return Date.parse(c.lastAttempt) + hour;
  }
  summary(
    at: string,
    nextAt: string,
    budget: Limits,
    asOf: string,
    round: number,
  ) {
    const days = this.history();
    // A snapshot taken between the mission checkpoint and daily planning
    // must never present yesterday's plan as today's authority.
    if (days.length && (days[0].day < today(asOf) || days[0].round < round))
      days[0].state = "closed";
    if (days.length)
      return dailySchema.parse({ ...budget, ...this.usage(at), nextAt, days });
  }
  interrupt() {
    const c = this.latest();
    if (!c || c.view.state === "closed") return;
    this.progress(c, c.view.lastAt);
    this.change(c, "suspended", c.view.lastAt);
    this.save(c);
  }
  unavailable(at: string, close: boolean) {
    this.atomic(() => {
      const c = this.latest();
      if (!c || c.view.state === "closed" || at < c.view.lastAt) return;
      this.progress(c, at);
      this.change(
        c,
        close || today(at) !== c.view.day ? "closed" : "suspended",
        at,
      );
      this.save(c);
    });
  }
  begin(
    load: Load,
    at: string,
    budget: Limits,
    granted: boolean,
    current: () => boolean,
  ) {
    return this.atomic(() => {
      if (!current()) return;
      const { campaign, ...facts } = load,
        day = today(at);
      let c = this.latest();
      if (c && at < c.view.lastAt) return;
      if (c && (c.view.day !== day || c.campaign !== campaign)) {
        this.progress(c, at);
        this.change(c, "closed", at);
        this.save(c);
        c = undefined;
      }
      if (!c) {
        c = {
          campaign,
          view: {
            ...facts,
            day,
            firstAt: at,
            lastAt: at,
            checks: 1,
            target: 0,
            order: "wait",
            reason: "unavailable",
            state: "planning",
            a: 0,
            b: 0,
            completed: 0,
            running: 0,
            failed: 0,
            interrupted: 0,
            events: [],
          },
        };
        this.log(c, "opened", at, facts.waiting);
      }
      const d = c.view;
      if (d.state === "closed") return;
      if (at.slice(0, 13) !== d.lastAt.slice(0, 13)) d.checks++;
      d.lastAt = at;
      this.progress(c, at);
      if (c.lease && c.lease.expires <= Date.now())
        this.change(c, "blocked", at);
      if (c.lease) {
        this.save(c);
        return;
      }
      if (!granted) {
        this.change(c, c.decision ? "suspended" : "blocked", at, "permission");
      } else if (c.decision) {
        const state = !d.target
          ? "deferred"
          : attempts(d) === d.target && !d.running
            ? "reached"
            : !load.capacity && !d.running
              ? "limited"
              : "working";
        if (state !== d.state) {
          if (state === "limited")
            d.issue = load.waiting ? "research capacity" : "empty queue";
          else delete d.issue;
          d.state = state;
          this.log(c, state === "working" ? "resumed" : state, at, d.target);
        }
      } else {
        Object.assign(d, facts);
        const usage = this.usage(at);
        if (
          !load.capacity ||
          usage.used >= budget.total ||
          usage.usedToday >= budget.daily
        )
          this.change(
            c,
            "limited",
            at,
            !load.waiting
              ? "empty queue"
              : !load.capacity
                ? "research capacity"
                : "planning allowance",
          );
        else if (
          !c.lastAttempt ||
          Date.parse(at) - Date.parse(c.lastAttempt) >= hour
        ) {
          const lease = randomUUID();
          c.lease = { id: lease, expires: Date.now() + 300000 };
          c.lastAttempt = at;
          delete d.issue;
          d.state = "planning";
          this.db
            .prepare("INSERT INTO daily_sessions VALUES(?,?,?)")
            .run(this.workspace, day, lease);
          this.save(c);
          return lease;
        } else this.change(c, "blocked", at);
      }
      this.save(c);
    });
  }
  owns(lease: string, at: string) {
    const c = this.latest();
    return (
      !!c?.lease &&
      c.lease.id === lease &&
      c.lease.expires > Date.now() &&
      c.view.day === today(at)
    );
  }
  settle(lease: string, at: string, current: () => boolean, choice?: Choice) {
    return this.atomic(() => {
      const c = this.latest();
      if (c?.lease?.id !== lease) return "interrupted";
      const d = c.view;
      const accepted =
        choice &&
        this.owns(lease, at) &&
        current() &&
        choiceSchema.safeParse(choice).success &&
        choice.target <= d.capacity;
      delete c.lease;
      if (!accepted) this.change(c, "blocked", d.lastAt);
      else {
        Object.assign(d, choice);
        c.decision = lease;
        d.state = d.target ? "working" : "deferred";
        this.log(c, d.target ? "planned" : "deferred", d.lastAt, d.target);
      }
      this.save(c);
      return d.state;
    });
  }
  ticket(campaign: string, at: string): Ticket | undefined {
    const c = this.latest();
    if (
      !c?.decision ||
      c.campaign !== campaign ||
      c.view.state !== "working" ||
      c.view.day !== today(at)
    )
      return;
    const p = this.research.dayProgress(...key(c));
    if (p.a + p.b >= c.view.target) return;
    return {
      campaign,
      day: c.view.day,
      revision: c.decision,
      order: c.view.order,
      started: p.a + p.b,
    };
  }
  // The claim check runs inside the same SQLite write transaction as reserve.
  valid(ticket: Ticket, at: string, claim = false) {
    const c = this.latest();
    if (
      !c?.decision ||
      c.decision !== ticket.revision ||
      c.view.state !== "working" ||
      ticket.campaign !== c.campaign ||
      ticket.order !== c.view.order ||
      ticket.day !== c.view.day ||
      ticket.day !== today(at)
    )
      return false;
    if (!claim) return true;
    const p = this.research.dayProgress(...key(c));
    return ticket.started === p.a + p.b && p.a + p.b < c.view.target;
  }
  finish(campaign: string, at: string, limited = false) {
    return this.atomic(() => {
      const c = this.latest();
      if (
        !c ||
        c.campaign !== campaign ||
        c.view.day !== today(at) ||
        c.view.state === "closed"
      )
        return;
      this.progress(c, c.view.lastAt);
      if (limited && c.view.state === "working" && !c.view.running)
        this.change(c, "limited", c.view.lastAt);
      this.save(c);
      return c.view.state;
    });
  }
}
