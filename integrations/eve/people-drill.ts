import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { z } from "zod";
import type { RoleSheet, RoleDecisions } from "../../app/agents/people";
import { Book } from "./book";
import { boardFixture, saveExample, sampleTime } from "./discovery-drill";
import type { directorySchema } from "./people";
import { applyRoles, reviewRoles } from "./people-review";
import { report } from "./mission-report";
import { demoAuthor, demoSpecialist } from "./demo";
import { runFiles } from "./supervise";

export const atHour = (h = 0) => new Date(Date.parse(sampleTime) + h * 3600000);
export function peopleFixture(count = 8) {
  const dir = mkdtempSync(join(tmpdir(), "studio-people-"));
  const file = join(dir, "mission.json");
  const f = boardFixture(count);
  f.config.discovery!.people = "directory";
  f.config.workspace = "fictional-people";
  const data: z.infer<typeof directorySchema> = {
    format: "studio.people/v1",
    people: f.evidence.accounts.map((account, i) => {
      const review = account.reviews![0];
      const name =
        ["Morgan Vale", "Sam Rowan", "Cameron Holt", "Jordan Ellis"][i] ??
        "Example Manager " + i;
      delete account.reviews;
      return {
        id: "owner-" + i,
        companyId: account.id,
        name,
        team: "Deployment",
        responsibility: "confirmed",
        checkedAt: sampleTime,
        proof: review.proof!,
        route: { ...review.route!, recipient: name },
      };
    }),
  };
  const save = (name: string, value: unknown) =>
    writeFileSync(join(dir, name + ".json"), JSON.stringify(value), {
      mode: 0o600,
    });
  const sync = () => {
    saveExample(dir, f);
    save("people", data);
  };
  save("observations", []);
  sync();
  return {
    dir,
    file,
    f,
    data,
    save,
    sync,
    open: () => new Book(f.config.workspace, dir),
  };
}

export function examplePeople() {
  const s = peopleFixture(12);
  // Four clear pairs, five stop reasons, a hold, a supplier restriction and a closed board.
  s.data.people[4].team = "Design";
  s.data.people.push({
    ...s.data.people[5],
    id: "competing-owner",
    name: "Another manager",
  });
  s.data.people[6].proof.pop();
  s.data.people[7].route!.direct = false;
  s.data.people[8].checkedAt = atHour(-80).toISOString();
  s.f.evidence.accounts[9].suppression!.status = "blocked";
  s.f.evidence.accounts[10].supplier!.status = "blocked";
  s.f.snapshots.boards[11].data.jobs = [];
  s.sync();
  return s;
}

export const exampleChoices = (sheet: RoleSheet): RoleDecisions => ({
  format: "studio.role-decisions/v1",
  mode: sheet.mode,
  mission: sheet.mission,
  items: [
    {
      seal: sheet.items[0].seal,
      decision: "approve",
      quote: sheet.items[0].suggestion!,
    },
    { seal: sheet.items[1].seal, decision: "decline" },
  ],
});
export async function peopleDrill(input?: unknown) {
  const s = examplePeople(),
    book = s.open(),
    now = atHour();
  try {
    await runFiles(book, s.file, { now });
    const sheet = reviewRoles(book, s.file, now, "example");
    const saved = applyRoles(
      book,
      s.file,
      input ?? exampleChoices(sheet),
      now,
      "example",
    );
    await runFiles(book, s.file, { now });
    return { sheet, saved, activity: report(book, "example") };
  } finally {
    book.close();
  }
}

// Scripted human choices are confined to the disposable fixture store.
export async function openedExperiment() {
  const s = peopleFixture(100);
  const now = atHour(),
    book = s.open();
  try {
    await runFiles(book, s.file, { now });
    const sheet = reviewRoles(book, s.file, now);
    const form: RoleDecisions = {
      format: "studio.role-decisions/v1",
      mode: sheet.mode,
      mission: sheet.mission,
      items: sheet.items.map((item) => ({
        seal: item.seal,
        decision: "approve",
        quote: item.suggestion!,
      })),
    };
    applyRoles(book, s.file, form, now);
    const r = await runFiles(book, s.file, {
      now,
      model: demoAuthor(),
      specialists: { scope: "mission", model: demoSpecialist() },
    });
    if (r.research?.state !== "completed")
      throw Error("No packet after fictional reviews.");
    return s;
  } finally {
    book.close();
  }
}
