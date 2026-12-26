import type { DatabaseSync } from "node:sqlite";
import { validQuote, type RoleDecisions } from "../../app/agents/people";
import type { Request } from "./people";

export type SavedChoice = {
  at: string;
  seal: string;
  decision: "approve" | "decline";
  quote?: string;
};
// A refresh does not erase a human decline for the same role and person.
export const declinedPair = (
  company: string,
  posting: string,
  person: string,
) => JSON.stringify([company, posting, person]);
export class PeopleStore {
  constructor(
    private db: DatabaseSync,
    private workspace: string,
    private transaction: <T>(run: () => T) => T,
    private log: (details: object) => void,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS role_decisions (
    seq INTEGER PRIMARY KEY,workspace TEXT NOT NULL,mission TEXT NOT NULL,
    company TEXT NOT NULL,posting TEXT NOT NULL,person TEXT NOT NULL,seal TEXT NOT NULL,
    at TEXT NOT NULL,decision TEXT NOT NULL,quote TEXT,
    UNIQUE(workspace,mission,seal)
  )`);
  }
  revision() {
    return Number(
      this.db
        .prepare(
          "SELECT coalesce(max(seq),0) seq FROM role_decisions WHERE workspace=?",
        )
        .get(this.workspace)!.seq,
    );
  }
  decisions(mission: string) {
    const decisions = new Map<string, SavedChoice>();
    for (const row of this.db
      .prepare(
        "SELECT company,posting,person,seal,at,decision,quote FROM role_decisions WHERE workspace=? AND mission=?",
      )
      .iterate(this.workspace, mission)) {
      const choice: SavedChoice = {
        seal: String(row.seal),
        at: String(row.at),
        decision: row.decision === "approve" ? "approve" : "decline",
        ...(row.quote ? { quote: String(row.quote) } : {}),
      };
      decisions.set(choice.seal, choice);
      if (choice.decision === "decline")
        decisions.set(
          declinedPair(
            String(row.company),
            String(row.posting),
            String(row.person),
          ),
          choice,
        );
    }
    return decisions;
  }
  // A local reviewer must see an exact matching current offer. Commit a
  // batch atomically, rechecking the mission lease and all input versions.
  accept(
    token: string,
    at: string,
    form: RoleDecisions,
    offers: Request[],
    current: () => boolean,
  ) {
    return this.transaction(() => {
      const seen = this.decisions(form.mission);
      const bySeal = new Map(offers.map((r) => [r.item.seal, r]));
      const fresh = form.items.filter((choice) => {
        const old = seen.get(choice.seal);
        if (old) {
          if (choice.decision !== old.decision || choice.quote !== old.quote)
            throw Error("A saved role decision cannot be overwritten.");
          return false;
        }
        const row = bySeal.get(choice.seal);
        if (
          !row ||
          Date.parse(row.item.expires) <= Date.parse(at) ||
          (choice.decision === "approve" &&
            !validQuote(row.item.description, choice.quote!))
        )
          throw Error("Role or evidence changed. Review the current sheet.");
        return true;
      });
      if (
        !current() ||
        !this.db
          .prepare(
            "SELECT 1 FROM standing WHERE workspace=? AND lease=? AND expires>?",
          )
          .get(this.workspace, token, Date.now())
      )
        throw Error("Stale role review.");
      const save = this.db.prepare(
        "INSERT INTO role_decisions(workspace,mission,company,posting,person,seal,at,decision,quote) VALUES(?,?,?,?,?,?,?,?,?)",
      );
      for (const choice of fresh) {
        const r = bySeal.get(choice.seal)!;
        save.run(
          this.workspace,
          form.mission,
          r.company,
          r.posting,
          r.person,
          choice.seal,
          at,
          choice.decision,
          choice.quote ?? null,
        );
      }
      const approved = fresh.filter((c) => c.decision === "approve").length;
      const result = {
        approved,
        declined: fresh.length - approved,
        duplicates: form.items.length - fresh.length,
      };
      if (fresh.length) this.log({ ...result, at });
      return result;
    });
  }
}
