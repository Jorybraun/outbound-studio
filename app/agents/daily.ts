import { z } from "zod";
const n = z.int().min(0).max(1_000_000);
const when = z.iso.datetime();
const order = z.enum(["balanced", "assigned", "wait"]);
const reason = z.enum([
  "coverage",
  "backlog",
  "quality",
  "risk",
  "unavailable",
]);
export const choiceSchema = z
  .strictObject({ target: n, order, reason })
  .refine((v) =>
    v.order === "wait"
      ? v.target === 0 && v.reason === "risk"
      : v.target > 0 &&
        (v.reason === "quality" ||
          (v.order === "balanced"
            ? v.reason === "coverage"
            : v.reason === "backlog")),
  );
export type Choice = z.infer<typeof choiceSchema>;
const event = z.strictObject({
  at: when,
  action: z.enum([
    "opened",
    "planned",
    "blocked",
    "deferred",
    "started",
    "completed",
    "failed",
    "interrupted",
    "reached",
    "suspended",
    "resumed",
    "limited",
    "closed",
  ]),
  count: n,
});
export const daySchema = z
  .strictObject({
    day: z.iso.date(),
    round: n.min(1).max(100),
    firstAt: when,
    lastAt: when,
    checks: n.min(1).max(24),
    capacity: n,
    waiting: n,
    target: n,
    order,
    reason,
    state: z.enum([
      "planning",
      "blocked",
      "working",
      "reached",
      "deferred",
      "suspended",
      "limited",
      "closed",
    ]),
    a: n,
    b: n,
    completed: n,
    failed: n,
    interrupted: n,
    running: n.max(1),
    issue: z
      .enum([
        "permission",
        "assessment",
        "planning allowance",
        "research capacity",
        "empty queue",
        "route",
        "recheck",
      ])
      .optional(),
    lesson: z.enum(["A", "B", "none", "retained"]),
    events: z.array(event).min(1).max(24),
  })
  .refine((d) => {
    const attempts = d.a + d.b;
    if (
      d.firstAt.slice(0, 10) !== d.day ||
      d.lastAt.slice(0, 10) !== d.day ||
      d.lastAt < d.firstAt ||
      d.checks >
        1 + Number(d.lastAt.slice(11, 13)) - Number(d.firstAt.slice(11, 13)) ||
      attempts !== d.completed + d.failed + d.interrupted + d.running ||
      attempts > d.target ||
      d.target > d.capacity ||
      d.capacity > d.waiting
    )
      return false;
    if (d.reason === "unavailable") {
      if (
        d.target ||
        d.order !== "wait" ||
        !["planning", "blocked", "limited", "closed", "suspended"].includes(
          d.state,
        )
      )
        return false;
    } else if (
      !choiceSchema.safeParse({
        target: d.target,
        order: d.order,
        reason: d.reason,
      }).success
    )
      return false;
    if (
      d.issue &&
      !["closed", "suspended", "limited", "blocked"].includes(d.state)
    )
      return false;
    if (d.state === "deferred" && d.reason !== "risk") return false;
    if (
      d.state === "working" &&
      (!(d.target > 0) || (attempts === d.target && !d.running))
    )
      return false;
    if (
      d.state === "reached" &&
      (!d.target || attempts !== d.target || d.running)
    )
      return false;
    return d.events.every(
      (e, i) =>
        e.at >= d.firstAt &&
        (!i || e.at <= d.events[i - 1].at) &&
        (e.action !== "planned" || e.count === d.target) &&
        (e.action !== "reached" || e.count === d.target),
    );
  });
export type Day = z.infer<typeof daySchema>;
export const dailySchema = z
  .strictObject({
    daily: n.min(1),
    total: n.min(1),
    used: n,
    usedToday: n,
    nextAt: when,
    days: z.array(daySchema).min(1).max(7),
  })
  .refine(
    (v) =>
      v.daily <= v.total &&
      v.used <= v.total &&
      v.usedToday <= v.used &&
      v.usedToday <= v.daily &&
      v.days.filter((d) => d.reason !== "unavailable").length <= v.used &&
      v.days.every(
        (d, i) =>
          i === 0 ||
          (d.state === "closed" &&
            (d.day < v.days[i - 1].day ||
              (d.day === v.days[i - 1].day && d.round < v.days[i - 1].round))),
      ),
  );
export type Daily = z.infer<typeof dailySchema>;
