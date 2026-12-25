// The runtime only sees fields, published checks and synthetic, distinct records.
// Check order is policy. Authors may group the checks into stages and add optional ones.
export type Verdict = "Hold" | "Research" | "Outside scope" | "Waiting";
export type Row = {
  id: string;
  name: string;
  segment: string;
  values: Record<string, string>;
  failed: string[];
};
export type Rule = {
  id: string;
  reason: string;
  verdict: Verdict;
  next: string;
  optional?: boolean;
};
export type Source = {
  id: string;
  label: string;
  unit: string;
  singular: string;
  audience: string;
  segments: string[];
  bindingCheck: string;
  field: string;
  renamed: string;
  fieldLabel: string;
  overview: string;
  checks: Rule[];
  initial: { name: string; rules: string[] }[];
  rows: Row[];
};
const rule = (
  id: string,
  reason: string,
  verdict: Verdict,
  next: string,
  optional = false,
): Rule => ({ id, reason, verdict, next, optional });
const gate = (name: string, ...rules: string[]) => ({ name, rules });

// A stable fixture distribution makes before/after comparisons use the same cohort.
function chance(i: number, field: number, percent: number) {
  const n = Math.sin(i * 764.3 + field * 31.7) * 10000;
  return (n - Math.floor(n)) * 100 < percent;
}
const tracks = [
  "T1 · Early, live role",
  "T2 · Early, no role",
  "T3 · Scale-up",
  "T4 · Adjacent role",
  "T5 · LinkedIn first",
];
const checks: Rule[] = [
  rule(
    "hold",
    "Opt-out or active hold",
    "Hold",
    "Keep the account suppressed. Never try another colleague.",
  ),
  rule(
    "policy",
    "Supplier policy unresolved",
    "Hold",
    "Confirm agency eligibility from a current employer source.",
  ),
  rule(
    "signal",
    "No active hiring signal",
    "Research",
    "Watch for a new opening. Sponsorship alone shows hiring capacity.",
  ),
  rule(
    "fresh",
    "Source needs refreshing",
    "Research",
    "Retry the employer board. An unavailable listing does not mean the job closed.",
  ),
  rule(
    "live",
    "No live employer posting",
    "Outside scope",
    "Reopen on a verified new posting.",
  ),
  rule(
    "uk",
    "Outside the UK",
    "Outside scope",
    "Wait for a UK or remote UK opening.",
  ),
  rule(
    "code",
    "Customer coding unconfirmed",
    "Research",
    "Read the responsibilities. Confirm production work in a customer environment.",
  ),
  rule(
    "team",
    "Team not identified",
    "Research",
    "Match the role to a named team and reporting line.",
  ),
  rule(
    "owner",
    "No named hiring owner",
    "Research",
    "Find the functional lead or assigned recruiter on a current employer page.",
  ),
  rule(
    "proof",
    "One source for the owner",
    "Research",
    "Look for a second independent and current source.",
  ),
  rule(
    "route",
    "Unverified channel",
    "Research",
    "Verify a direct email or permitted LinkedIn route.",
  ),
  rule(
    "generic",
    "Generic inbox only",
    "Research",
    "Find a named route. Leave generic addresses alone.",
  ),
  rule(
    "url",
    "Missing evidence link",
    "Research",
    "Record the original source URL.",
  ),
  rule(
    "conflict",
    "Conflicting evidence",
    "Hold",
    "Resolve the mismatch before preparing copy.",
  ),
  rule(
    "copy",
    "Draft needs revision",
    "Waiting",
    "Review the wording and remove unsupported claims.",
  ),
  rule(
    "approval",
    "Awaiting human review",
    "Waiting",
    "A person must review the exact draft and recheck the channel. Nothing sends.",
  ),
  rule(
    "direct",
    "LinkedIn only",
    "Outside scope",
    "Keep this contact in the LinkedIn-first track.",
    true,
  ),
];
const firms = [
  "Elm",
  "Brook",
  "Forest",
  "Lake",
  "Marble",
  "Beacon",
  "Peak",
  "Harbor",
  "Maple",
  "North",
];
const hiringRows: Row[] = Array.from({ length: 2400 }, (_, index) => {
  const i = index + 1,
    yes = (k: number, p: number) => chance(i, k, p);
  const track = yes(1, 15)
    ? 1
    : yes(2, 19)
      ? 4
      : yes(3, 30)
        ? 3
        : yes(4, 26)
          ? 0
          : 2;
  const fail: Record<string, boolean> = {
    hold: yes(5, 5),
    policy: yes(6, 6),
    signal: track === 1 || yes(7, 9),
    fresh: yes(8, 8),
    live: track === 1 || yes(9, 10),
    uk: yes(10, 14),
    code: yes(11, track === 3 ? 55 : 8),
    team: yes(12, 12),
    owner: yes(13, 15),
    proof: yes(14, 21),
    route: yes(15, 16),
    generic: yes(16, 6),
    url: yes(17, 5),
    conflict: yes(18, 7),
    copy: yes(19, 12),
    approval: yes(20, 52),
    direct: track === 4,
  };
  const role =
    track === 1
      ? "No opening"
      : track === 3
        ? "Customer engineer"
        : yes(21, 40)
          ? "Deployment engineer"
          : "Forward deployed engineer";
  return {
    id: "C-" + String(i).padStart(4, "0"),
    name: firms[i % 10] + " Systems " + String(i).padStart(4, "0"),
    segment: tracks[track],
    values: {
      Source:
        track === 1
          ? "Sponsor register"
          : yes(22, 50)
            ? "Employer board"
            : "Hiring alert",
      Opening: role,
      Location: fail.uk ? "Outside UK" : "UK",
      Team: fail.team ? "Unknown" : "Deployment",
      Owner: fail.owner ? "Missing" : fail.proof ? "One source" : "Two sources",
      Channel: fail.route
        ? "Unverified"
        : fail.generic
          ? "Generic"
          : track === 4
            ? "LinkedIn"
            : "Direct email",
    },
    failed: Object.keys(fail).filter((k) => fail[k]),
  };
});
export const hiring: Source = {
  id: "hiring",
  label: "UK hiring",
  unit: "companies",
  singular: "Company",
  audience: "Companies discovered",
  segments: tracks,
  bindingCheck: "fresh",
  field: "open_role",
  renamed: "active_role",
  fieldLabel: "Employer board",
  overview:
    "Employer boards, hiring alerts and sponsor signals. Each company enters once. Tracks are alternative routes.",
  checks,
  rows: hiringRows,
  initial: [
    gate("Eligible accounts", "hold", "policy"),
    gate("Hiring signal", "signal"),
    gate("Verified UK role", "fresh", "live", "uk", "code"),
    gate("Team & owner", "team", "owner", "proof"),
    gate("All nine gates", "route", "generic", "url", "conflict"),
    gate("Draft for review", "copy"),
    gate("Approved handoff", "approval"),
  ],
};
const categories = ["Setup", "Billing", "Access"];
const support: Source = {
  id: "support",
  label: "Support triage",
  unit: "tickets",
  singular: "Ticket",
  audience: "Requests received",
  segments: categories,
  bindingCheck: "queue",
  field: "inbox_id",
  renamed: "queue_id",
  fieldLabel: "Help desk",
  overview:
    "Fictional incoming support requests. Each ticket enters once, even if it has multiple replies.",
  checks: [
    rule(
      "unique",
      "Repeat request",
      "Outside scope",
      "Link the existing ticket.",
    ),
    rule(
      "context",
      "Missing context",
      "Research",
      "Ask for the missing details.",
    ),
    rule(
      "queue",
      "Queue unavailable",
      "Waiting",
      "Check the team's routing rules.",
    ),
    rule(
      "answer",
      "Specialist review",
      "Waiting",
      "Wait for a specialist to check the answer.",
    ),
    rule(
      "priority",
      "Standard priority",
      "Outside scope",
      "Return to the normal queue.",
      true,
    ),
  ],
  initial: [
    gate("Unique tickets", "unique"),
    gate("Enough context", "context"),
    gate("Assigned to a team", "queue"),
    gate("Answer reviewed", "answer"),
  ],
  rows: Array.from({ length: 800 }, (_, index) => {
    const i = index + 1;
    const flags = [
      ["unique", 13],
      ["context", 31],
      ["queue", 22],
      ["answer", 42],
      ["priority", 60],
    ] as const;
    return {
      id: "R-" + i,
      name: "Request " + i,
      segment: categories[i % 3],
      values: {
        Source: i % 2 ? "Portal" : "Email",
        Priority: chance(i, 4, 60) ? "Standard" : "Urgent",
      },
      failed: flags.filter(([, p], k) => chance(i, k, p)).map(([key]) => key),
    };
  }),
};
export const sources = [hiring, support];
