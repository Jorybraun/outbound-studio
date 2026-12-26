import type { DatabaseSync } from "node:sqlite";
import { digest, type Cohort } from "./graph";
import type { BoardRead } from "./board";
import type { DiscoveryResult, Samples } from "./discovery";

// The durable reservation is made before the HTTP request. The cache only
// retains the latest result per board. A failed refresh removes old evidence.
export class BoardStore {
  constructor(
    private db: DatabaseSync,
    private scope: string,
    private atomic: <T>(run: () => T) => T,
  ) {
    db.exec(`
    CREATE TABLE IF NOT EXISTS board_requests(
      seq INTEGER PRIMARY KEY,workspace TEXT,registry TEXT,board TEXT,
      at TEXT,state TEXT);
    CREATE INDEX IF NOT EXISTS board_history ON board_requests(workspace,board,seq);
    CREATE TABLE IF NOT EXISTS board_cache(
      workspace TEXT,board TEXT,request INTEGER,read TEXT,
      PRIMARY KEY(workspace,board));
    CREATE TABLE IF NOT EXISTS discovery_rows(
      workspace TEXT,company TEXT,signature TEXT,record TEXT,PRIMARY KEY(workspace,company));
    CREATE TABLE IF NOT EXISTS discovery_events(
      seq INTEGER PRIMARY KEY,workspace TEXT,company TEXT,at TEXT,change TEXT);
  `);
  }
  pending(at: string) {
    return !!this.db
      .prepare(
        `SELECT 1 FROM board_requests r JOIN board_cache c ON r.seq=c.request AND r.workspace=c.workspace
     WHERE r.workspace=? AND r.state='reserved' AND r.at>? LIMIT 1`,
      )
      .get(this.scope, new Date(Date.parse(at) - 60000).toISOString());
  }
  rows() {
    return new Map(
      this.db
        .prepare(
          "SELECT company,json_extract(record,'$.row') row FROM discovery_rows WHERE workspace=?",
        )
        .all(this.scope)
        .map((v) => [
          String(v.company),
          JSON.parse(String(v.row)) as Cohort["rows"][number],
        ]),
    );
  }
  revision() {
    const r = this.db
      .prepare(
        "SELECT max(seq) seq, count(*) FILTER(WHERE state='reserved') pending FROM board_requests WHERE workspace=?",
      )
      .get(this.scope)!;
    return [Number(r.seq), Number(r.pending)];
  }
  usage(at: string) {
    const v = this.db
      .prepare(
        "SELECT count(*) used, count(*) FILTER(WHERE substr(at,1,10)=?) today FROM board_requests WHERE workspace=?",
      )
      .get(at.slice(0, 10), this.scope)!;
    return { used: Number(v.used), today: Number(v.today) };
  }
  times() {
    return new Map(
      this.db
        .prepare(
          "SELECT board,max(at) latest FROM board_requests WHERE workspace=? GROUP BY board",
        )
        .all(this.scope)
        .map((v) => [String(v.board), String(v.latest)]),
    );
  }
  reserve(
    registry: string,
    key: string,
    at: string,
    policy: { daily: number; total: number; refreshHours: number },
  ) {
    return this.atomic(() => {
      const state = this.db
        .prepare("SELECT state FROM standing WHERE workspace=?")
        .get(this.scope);
      const pinned = state?.state ? JSON.parse(String(state.state)) : null;
      const prior = this.db
        .prepare(
          "SELECT registry FROM board_requests WHERE workspace=? LIMIT 1",
        )
        .get(this.scope);
      if (
        (prior && prior.registry !== registry) ||
        (pinned && (pinned.config !== registry || pinned.paused))
      )
        return null;
      const last = this.db
        .prepare(
          "SELECT at FROM board_requests WHERE workspace=? AND board=? ORDER BY seq DESC LIMIT 1",
        )
        .get(this.scope, key);
      const used = this.usage(at);
      if (
        used.today >= policy.daily ||
        used.used >= policy.total ||
        (last &&
          Date.parse(at) - Date.parse(String(last.at)) <
            policy.refreshHours * 3600000)
      )
        return null;
      const entry = this.db
        .prepare(
          "INSERT INTO board_requests(workspace,registry,board,at,state) VALUES (?,?,?,?,'reserved')",
        )
        .run(this.scope, registry, key, at);
      const token = Number(entry.lastInsertRowid);
      this.db
        .prepare(
          `INSERT INTO board_cache VALUES(?,?,?,NULL)
      ON CONFLICT(workspace,board) DO UPDATE SET request=excluded.request,read=NULL`,
        )
        .run(this.scope, key, token);
      return token;
    });
  }
  settle(
    key: string,
    token: number,
    read: { read: BoardRead; postings: number } | null,
  ) {
    return this.atomic(() => {
      const claimed = this.db
        .prepare(
          "UPDATE board_requests SET state=? WHERE workspace=? AND board=? AND seq=? AND state='reserved'",
        )
        .run(read ? "ok" : "failed", this.scope, key, token);
      if (!claimed.changes) return false;
      return !!this.db
        .prepare(
          "UPDATE board_cache SET read=? WHERE workspace=? AND board=? AND request=?",
        )
        .run(read ? JSON.stringify(read) : null, this.scope, key, token)
        .changes;
    });
  }
  samples(registry: string): Samples {
    const result: Samples = new Map();
    let bytes = 0;
    const rows = this.db
      .prepare(
        `SELECT r.board,r.at,c.read FROM board_requests r JOIN board_cache c ON r.seq=c.request AND r.workspace=c.workspace
    WHERE r.workspace=? AND r.registry=? ORDER BY r.board`,
      )
      .iterate(this.scope, registry);
    for (const row of rows) {
      bytes += Buffer.byteLength(String(row.read));
      if (bytes > 96 * 1024 * 1024)
        throw Error("Board cache exceeds the local input limit.");
      result.set(
        String(row.board),
        row.read
          ? { at: String(row.at), ...JSON.parse(String(row.read)) }
          : { error: "failed" },
      );
    }
    return result;
  }
  save(token: string, records: DiscoveryResult["records"], at: string) {
    this.atomic(() => {
      if (
        !this.db
          .prepare(
            "SELECT 1 FROM standing WHERE workspace=? AND lease=? AND expires>?",
          )
          .get(this.scope, token, Date.now())
      )
        throw Error("Discovery lease expired.");
      const write = this.db.prepare(`INSERT INTO discovery_rows VALUES(?,?,?,?)
      ON CONFLICT(workspace,company) DO UPDATE SET signature=excluded.signature,record=excluded.record`);
      const log = this.db.prepare(
        "INSERT INTO discovery_events(workspace,company,at,change) VALUES(?,?,?,?)",
      );
      const previous = this.db.prepare(
        "SELECT signature FROM discovery_rows WHERE workspace=? AND company=?",
      );
      for (const { roles, row, ...entry } of records) {
        const versions = roles.map((r) => r.posting).sort();
        const change = {
          stage: entry.stage,
          ...(entry.directory ? { directory: entry.directory } : {}),
          selected: entry.selected,
          status: entry.status,
          reason: entry.reason,
          versions,
          boards: entry.boards.map((b) => b.status),
        };
        const signature = digest(change);
        if (previous.get(this.scope, entry.id)?.signature !== signature)
          log.run(this.scope, entry.id, at, JSON.stringify(change));
        write.run(
          this.scope,
          entry.id,
          signature,
          JSON.stringify({ ...entry, roles, row, at }),
        );
      }
    });
  }
  history(company: string) {
    return this.db
      .prepare(
        "SELECT at,change FROM discovery_events WHERE workspace=? AND company=? ORDER BY seq DESC LIMIT 20",
      )
      .all(this.scope, company)
      .map((r) => ({ at: r.at, ...JSON.parse(String(r.change)) }));
  }
}
