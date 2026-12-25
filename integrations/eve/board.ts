import { isDeepStrictEqual } from "node:util";
import { z } from "zod";

const token = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/);
export const boardSchema = z.strictObject({
  provider: z.enum(["greenhouse", "ashby"]),
  board: token,
});
export type Board = z.infer<typeof boardSchema>;
export type Posting = {
  key: string;
  title: string;
  url: string;
  location: string;
  description: string;
  team?: string;
};
export type BoardRead = {
  jobs: Posting[];
  duplicates: number;
  ignored: number;
};

class BoardError extends Error {}
const total = z.int().nonnegative();
const envelope = z.object({
  jobs: z.array(z.unknown()).max(10000),
  meta: z.object({ total }).optional(),
  total: total.optional(),
  error: z.never().optional(),
  errors: z.never().optional(),
  success: z.literal(true).optional(),
  hasMore: z.literal(false).optional(),
  nextCursor: z.null().optional(),
});

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  bull: "•",
};

// Greenhouse can supply escaped HTML. Treat tags only as text boundaries,
// never load linked resources, and omit script/style contents from evidence.
function plain(html: string) {
  for (let pass = 0; pass < 2; pass++) {
    html = html.replace(
      /&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{1,12});/gi,
      (original, key: string) => {
        if (!key.startsWith("#"))
          return Object.hasOwn(entities, key.toLowerCase())
            ? entities[key.toLowerCase()]
            : original;
        const hex = key[1].toLowerCase() === "x";
        const code = parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10);
        return code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
          ? String.fromCodePoint(code)
          : " ";
      },
    );
  }
  let hidden = "";
  return html.replace(/<[^<>]*>|[^<]+|</g, (part) => {
    if (!part.startsWith("<") || part === "<") return hidden ? "" : part;
    const tag = /^<(\/?)(script|style)\b/i.exec(part);
    if (tag) {
      const name = tag[2].toLowerCase();
      if (!tag[1]) hidden = name;
      else if (hidden === name) hidden = "";
    }
    return " ";
  });
}

function text(value: unknown, max: number, html = false) {
  if (typeof value !== "string" || value.length > max * 10)
    throw new BoardError("Invalid posting field.");
  const result = (html ? plain(value) : value)
    .replace(/[\s\x00-\x1f\x7f]+/gu, " ")
    .trim();
  if (!result || result.length > max)
    throw new BoardError("Invalid posting field.");
  return result;
}

function link(value: unknown) {
  const raw = z
    .string()
    .max(420)
    .regex(/^https:\/\/[^\s\\\x00-\x1f\x7f]+$/i)
    .parse(value);
  const url = new URL(raw);
  if (url.username || url.password || url.href.length > 420)
    throw new BoardError("Invalid posting link.");
  return url;
}

const greenhouse = z.object({
  id: z.int().positive(),
  internal_job_id: z.int().positive(),
  title: z.string(),
  absolute_url: z.string(),
  location: z.object({ name: z.string() }),
  content: z.string(),
  departments: z
    .array(z.object({ name: z.string() }))
    .max(50)
    .optional(),
});
const ashby = z.object({
  isListed: z.literal(true),
  title: z.string(),
  jobUrl: z.string(),
  location: z.string(),
  descriptionPlain: z.string().nullish(),
  descriptionHtml: z.string().nullish(),
  team: z.string().nullish(),
  department: z.string().nullish(),
});
const prospect = z.object({ internal_job_id: z.null() });
const unlisted = z.object({ isListed: z.literal(false) });

function posting(provider: Board["provider"], value: unknown): Posting | null {
  if (provider === "greenhouse") {
    if (prospect.safeParse(value).success) return null;
    const job = greenhouse.parse(value);
    const team = job.departments
      ?.map((d) => text(d.name, 180))
      .sort()
      .join(" / ");
    return {
      key: String(job.id),
      title: text(job.title, 180),
      url: link(job.absolute_url).href,
      location: text(job.location.name, 300),
      description: text(job.content, 50000, true),
      ...(team && { team: text(team, 180) }),
    };
  }
  if (unlisted.safeParse(value).success) return null;
  const job = ashby.parse(value);
  const url = link(job.jobUrl);
  const team = job.team || job.department;
  return {
    key: token.parse(url.pathname.split("/").filter(Boolean).at(-1)),
    title: text(job.title, 180),
    url: url.href,
    location: text(job.location, 300),
    description: job.descriptionPlain
      ? text(job.descriptionPlain, 50000)
      : text(job.descriptionHtml, 50000, true),
    ...(team && { team: text(team, 180) }),
  };
}

export function parseBoard(board: Board, value: unknown): BoardRead {
  try {
    const { provider } = boardSchema.parse(board);
    const reply = envelope.parse(value);
    if (
      [reply.meta?.total, reply.total].some(
        (n) => n !== undefined && n !== reply.jobs.length,
      )
    )
      throw new BoardError("Incomplete board response.");
    const unique = new Map<string, Posting>();
    const hidden = new Set<string>();
    let ignored = 0,
      duplicates = 0;
    for (const raw of reply.jobs) {
      const job = posting(provider, raw);
      if (!job) {
        // A prospect or unlisted copy must never be promoted by another
        // entry with the same public key, regardless of response order.
        const entry = raw as Record<string, unknown>;
        let key: string | undefined;
        if (provider === "greenhouse" && entry.id != null)
          key = String(greenhouse.shape.id.parse(entry.id));
        if (provider === "ashby" && entry.jobUrl != null)
          key = token.parse(
            link(entry.jobUrl).pathname.split("/").filter(Boolean).at(-1),
          );
        if (key && unique.has(key))
          throw new BoardError("Conflicting posting visibility.");
        if (key) hidden.add(key);
        ignored++;
        continue;
      }
      if (hidden.has(job.key))
        throw new BoardError("Conflicting posting visibility.");
      const previous = unique.get(job.key);
      if (previous && !isDeepStrictEqual(previous, job))
        throw new BoardError("Conflicting duplicate postings.");
      if (previous) duplicates++;
      else unique.set(job.key, job);
    }
    return { jobs: [...unique.values()], ignored, duplicates };
  } catch (error) {
    if (error instanceof BoardError) throw error;
    throw new BoardError("Invalid board response.");
  }
}

const maxBytes = 8 * 1024 * 1024;
async function readJson(response: Response, signal: AbortSignal) {
  const reader = response.body?.getReader();
  if (!reader) throw new BoardError("Missing board response body.");
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0,
      data = "";
    while (true) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      signal.throwIfAborted();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) throw new BoardError("Board response too large.");
      data += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(data + decoder.decode()) as unknown;
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

// The caller owns operator consent and durable request accounting. Only
// provider registry tokens can enter these endpoints. Posting URLs are data.
export async function fetchBoard(
  board: Board,
  signal?: AbortSignal,
  request: typeof fetch = fetch,
): Promise<BoardRead> {
  const parsed = boardSchema.safeParse(board);
  if (!parsed.success) throw new BoardError("Invalid board configuration.");
  const { provider, board: name } = parsed.data;
  const endpoint =
    provider === "greenhouse"
      ? "https://boards-api.greenhouse.io/v1/boards/" +
        name +
        "/jobs?content=true"
      : "https://api.ashbyhq.com/posting-api/job-board/" + name;
  const timeout = AbortSignal.timeout(12000);
  const stop = signal ? AbortSignal.any([timeout, signal]) : timeout;
  try {
    stop.throwIfAborted();
    const response = await request(endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "omit",
      redirect: "error",
      signal: stop,
    });
    if (
      response.status !== 200 ||
      response.redirected ||
      (response.url && response.url !== endpoint) ||
      response.headers
        .get("content-type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() !== "application/json" ||
      Number(response.headers.get("content-length")) > maxBytes
    ) {
      void response.body?.cancel().catch(() => {});
      throw new BoardError("Unexpected board response.");
    }
    return parseBoard(parsed.data, await readJson(response, stop));
  } catch (error) {
    if (stop.aborted)
      throw new BoardError(
        timeout.aborted
          ? "Board request timed out."
          : "Board request cancelled.",
      );
    if (error instanceof BoardError) throw error;
    throw new BoardError("Board request failed.");
  }
}
