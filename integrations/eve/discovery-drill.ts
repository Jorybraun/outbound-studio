import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Book } from "./book";
import { demoAuthor, demoSpecialist } from "./demo";
import { type Board, parseBoard } from "./board";
import { identity, type Discovery, type Evidence } from "./discovery";
import { missionSchema } from "./mission";
import { drillConfig } from "./mission-drill";
import { report } from "./mission-report";
import { readPackets, runFiles } from "./supervise";

export const sampleTime = "2026-01-02T00:00:00.000Z";
export const roleQuote =
  "Build and deploy production software alongside customers in their own environments.";
export function posting(
  board: Board,
  key: number,
  title = "Forward deployed engineer",
  location = "London, UK",
) {
  const url =
    "https://careers.example.invalid/" + board.board + "/roles/" + key;
  return board.provider === "greenhouse"
    ? {
        id: key,
        internal_job_id: key + 10,
        title,
        absolute_url: url,
        location: { name: location },
        content: "<p>" + roleQuote + "</p>",
        departments: [{ name: "Deployment" }],
      }
    : {
        isListed: true,
        title,
        location,
        jobUrl: url,
        descriptionPlain: roleQuote,
        team: "Deployment",
      };
}

// Entirely fictional source material. The test join uses exact posting
// fingerprints as an operator would when completing the evidence register.
export function boardFixture(n: number, vary = false) {
  const targets: Discovery["targets"] = [];
  const evidence: Evidence = {
    format: "studio.hiring-evidence/v1",
    accounts: [],
  };
  const boards: Array<Board & { at: string; data: { jobs: unknown[] } }> = [];
  const at = sampleTime;
  for (let i = 0; i < n; i++) {
    const id = "firm-" + i;
    const board: Board = {
      provider: i % 2 ? "ashby" : "greenhouse",
      board: "fictional-" + i,
    };
    const group = vary ? i % 16 : 0;
    const job = posting(
      board,
      101,
      group === 3 ? "Office manager" : "Forward deployed engineer",
      group === 7 ? "Berlin, Germany" : "London, UK",
    );
    targets.push({
      id,
      company: "Sample Systems " + i,
      segment: "Early team",
      boards: [board],
    });
    const listed =
      group === 2 ? [] : [job, posting(board, 202, "Product designer")];
    if (group === 0) listed.push(job);
    const jobs: unknown[] = listed;
    if (vary && group === 15)
      jobs.push(posting(board, 303, "Senior deployment engineer"));
    if (vary && group === 5)
      jobs.push(
        board.provider === "greenhouse"
          ? { internal_job_id: null }
          : { isListed: false },
      );
    boards.push({
      ...board,
      at,
      data: { jobs: group === 1 ? [{ missing: true }] : jobs },
    });
    const version = identity(
      id,
      board,
      parseBoard(board, { jobs: [job] }).jobs[0],
    );
    const owner = "Example Manager " + i;
    const proof = [
      {
        at,
        publisher: "employer",
        source: "https://team.example.invalid/" + i,
      },
    ];
    if (group !== 11)
      proof.push({
        at,
        publisher: "association",
        source: "https://profiles.example.invalid/" + i,
      });
    evidence.accounts.push({
      id,
      suppression: {
        status: group === 4 ? "blocked" : "clear",
        at,
        source: "https://holds.example.invalid/" + i,
      },
      supplier: {
        status: group === 5 ? "blocked" : "clear",
        at,
        source: "https://policy.example.invalid/" + i,
      },
      reviews: [
        {
          posting: version,
          checkedAt: at,
          uk: group === 7 ? "no" : "yes",
          ...(group === 8 ? {} : { customerCodeQuote: roleQuote }),
          ...(group === 9 ? {} : { team: "Deployment" }),
          ...(group === 10 ? {} : { owner, proof }),
          route: {
            kind: "linkedin",
            recipient: owner,
            permitted: group !== 12,
            direct: group !== 13,
            source: "https://directory.example.invalid/" + i,
            at,
          },
          conflict: group === 14 ? "unresolved" : "cleared",
        },
      ],
    });
  }
  const config = missionSchema.parse({
    ...drillConfig,
    workspace: "board-drill",
    specialistSessions: { daily: 9, total: 18 },
    discovery: {
      input: { mode: "snapshots" },
      targets,
      titles: ["forward deployed engineer", "deployment engineer"],
    },
  });
  return {
    config,
    evidence,
    snapshots: { format: "studio.boards/v1", boards },
  };
}
export function saveExample(
  dir: string,
  fixture: ReturnType<typeof boardFixture>,
) {
  writeFileSync(join(dir, "mission.json"), JSON.stringify(fixture.config));
  writeFileSync(
    join(dir, "board-snapshots.json"),
    JSON.stringify(fixture.snapshots),
  );
  writeFileSync(
    join(dir, "hiring-evidence.json"),
    JSON.stringify(fixture.evidence),
  );
}
export async function discoveryDrill() {
  const dir = mkdtempSync(join(tmpdir(), "studio-sources-"));
  const file = join(dir, "mission.json");
  const example = boardFixture(1200, true);
  saveExample(dir, example);
  writeFileSync(join(dir, "observations.json"), "[]");
  const book = new Book(example.config.workspace, dir);
  try {
    const now = new Date(sampleTime);
    const result = await runFiles(book, file, {
      now,
      model: demoAuthor(),
      specialists: { scope: "mission", model: demoSpecialist() },
    });
    const packet = readPackets(book, file, "firm-0", now);
    if (result.phase !== "observing" || packet.state !== "manual review")
      throw Error("Fictional board acquisition did not reach review.");
    return report(book, "example");
  } finally {
    book.close();
  }
}
