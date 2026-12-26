import {
  roleDecisionsSchema,
  roleSheetSchema,
  type RoleSheet,
} from "../../app/agents/people";
import type { Book } from "./book";
import { compileSource } from "./discovery-host";
import { digest } from "./graph";
import { stateSchema } from "./mission";
import { checkpoint } from "./supervise";

export class ReviewError extends Error {}

// Require a completed controller check. An unprocessed opt-out in an input
// file must stop private export and acceptance before either sees stale rows.
function currentReview(book: Book, file: string, now?: Date) {
  const { source, context } = checkpoint(book, file, { now });
  const saved = stateSchema.safeParse(book.standing()).data;
  const { config } = context;
  const mission = digest(config);
  if (
    !config.discovery?.people ||
    book.workspace !== config.workspace ||
    !saved?.discovery?.people ||
    saved.config !== mission ||
    saved.paused ||
    !saved.lastCheck ||
    Date.parse(saved.lastCheck) > context.clock().getTime() ||
    ![
      "observing",
      "inconclusive",
      "needs companies",
      "ready",
      "budget reached",
      "planning failed",
      "retry scheduled",
      "planning blocked",
      "model blocked",
    ].includes(saved.phase)
  )
    throw new ReviewError(
      "Run a successful check of this directory mission before reviewing roles.",
    );
  const load = () => {
    if (saved.inputs !== context.inputs)
      throw new ReviewError("Inputs changed. Run another mission check first.");
    const stamp = context.clock();
    const result = compileSource(book, config, source.feed, stamp);
    if (!context.current())
      throw new ReviewError("Refresh the changed source before reviewing.");
    return { stamp, offers: result.requests };
  };
  return { mission, context, load };
}

export function reviewRoles(
  book: Book,
  file: string,
  now?: Date,
  mode: RoleSheet["mode"] = "local",
) {
  const { mission, load } = currentReview(book, file, now);
  const { stamp, offers } = load();
  if (!offers.length)
    throw new ReviewError(
      "No role matches are ready. Inspect the latest directory checks.",
    );
  // Up to 100 rows per review file. Keep space under the browser's file cap.
  const items: RoleSheet["items"] = [];
  let bytes = 0;
  for (const r of offers) {
    bytes += Buffer.byteLength(JSON.stringify(r.item, null, 2));
    if (bytes > 18 * 1024 * 1024 || items.length === 100) break;
    items.push(r.item);
  }
  return roleSheetSchema.parse({
    format: "studio.role-sheet/v1",
    mode,
    mission,
    asOf: stamp.toISOString(),
    items,
  });
}

export function applyRoles(
  book: Book,
  file: string,
  raw: unknown,
  now?: Date,
  mode: RoleSheet["mode"] = "local",
) {
  const form = roleDecisionsSchema.parse(raw);
  if (form.mode !== mode)
    throw new ReviewError(
      "Example decisions cannot be applied to a local mission.",
    );
  const lease = book.acquire();
  if (!lease)
    throw new ReviewError(
      "The operator is checking the mission. Try again after the check.",
    );
  try {
    const { mission, load, context } = currentReview(book, file, now);
    if (form.mission !== mission)
      throw new ReviewError("The decisions belong to another mission.");
    const already = book.people.decisions(mission);
    const duplicate = form.items.every((item) => already.has(item.seal));
    const offers = duplicate ? [] : load().offers;
    const at = context.clock().toISOString();
    const result = book.people.accept(lease, at, form, offers, context.current);

    return {
      ...result,
      next: "The supervisor will recheck these roles. Without supervision run cycle again. Every draft needs separate review.",
    };
  } finally {
    book.release(lease);
  }
}
