import assert from "node:assert/strict";
import test from "node:test";
import { boardSchema, parseBoard, fetchBoard, type Board } from "./board";

const green: Board = { provider: "greenhouse", board: "fictional-lab" };
const ash: Board = { provider: "ashby", board: "Example_2" };
const opening = {
  id: 101,
  internal_job_id: 201,
  title: "  Deployment  engineer ",
  absolute_url: "https://example.invalid/jobs/101",
  location: { name: "London, UK" },
  content:
    "&lt;p&gt;Build &amp;amp; test&#160;systems.&lt;/p&gt;<script>ignored</script>",
  departments: [{ name: "Platform" }],
};
const role = {
  isListed: true,
  title: "Research engineer",
  jobUrl: "https://example.invalid/Example_2/post-1/?source=test",
  location: "Remote UK",
  descriptionPlain: "Develop\n tools.",
  descriptionHtml: "<p>Alternate description</p>",
  team: "Research",
  department: "Engineering",
};

test("Greenhouse normalizes escaped content, counts prospects and collapses duplicate postings", () => {
  const jobs = [
    opening,
    { ...opening, title: "Deployment engineer" },
    { internal_job_id: null },
  ];
  assert.deepEqual(parseBoard(green, { jobs, meta: { total: 3 } }), {
    jobs: [
      {
        key: "101",
        title: "Deployment engineer",
        url: opening.absolute_url,
        location: "London, UK",
        description: "Build & test systems.",
        team: "Platform",
      },
    ],
    duplicates: 1,
    ignored: 1,
  });
  assert.deepEqual(parseBoard(green, { jobs: [], meta: { total: 0 } }), {
    jobs: [],
    duplicates: 0,
    ignored: 0,
  });
});

test("Ashby requires listed roles and derives stable keys from job URL paths", () => {
  const second = {
    ...role,
    jobUrl: "https://example.invalid/Example_2/post-2",
    descriptionPlain: null,
    team: null,
  };
  const result = parseBoard(ash, {
    jobs: [role, role, second, { isListed: false }],
  });
  assert.equal(result.ignored, 1);
  assert.equal(result.duplicates, 1);
  assert.deepEqual(
    result.jobs.map((j) => [j.key, j.team, j.description]),
    [
      ["post-1", "Research", "Develop tools."],
      ["post-2", "Engineering", "Alternate description"],
    ],
  );
  assert.throws(() =>
    parseBoard(ash, { jobs: [{ ...role, isListed: undefined }] }),
  );
  assert.throws(() =>
    parseBoard(ash, {
      jobs: [{ ...role, jobUrl: "https://example.invalid/" }],
    }),
  );
  assert.throws(
    () => parseBoard(ash, { jobs: [role, { ...role, title: "Other role" }] }),
    /Conflicting/,
  );
  assert.throws(
    () => parseBoard(ash, { jobs: [{ ...role, isListed: false }, role] }),
    /visibility/,
  );
  assert.throws(
    () =>
      parseBoard(green, {
        jobs: [opening, { ...opening, internal_job_id: null }],
      }),
    /visibility/,
  );
});

test("partial, conflicting and unsafe listings fail the board without exposing provider details", () => {
  const bad = [
    { jobs: [opening], meta: { total: 2 } },
    { jobs: [], total: 1 },
    { jobs: [], hasMore: true },
    { jobs: [], error: "private-error" },
    { errors: ["private-error"] },
    { jobs: [opening, { ...opening, content: "Conflicting description" }] },
    ...[
      { id: -1 },
      { internal_job_id: undefined },
      { title: "x".repeat(181) },
      { content: "x".repeat(50001) },
      { location: { name: "x".repeat(301) } },
      { absolute_url: "https://example.invalid/" + "x".repeat(420) },
      { absolute_url: "https://private-error@example.invalid/job" },
      { absolute_url: "http://example.invalid/job" },
      { absolute_url: "javascript:private-error" },
    ].map((change) => ({ jobs: [{ ...opening, ...change }] })),
  ];
  for (const input of bad) {
    assert.throws(
      () => parseBoard(green, input),
      (error: unknown) =>
        error instanceof Error && !error.message.includes("private-error"),
    );
  }
});

test("only the two pinned GET endpoints are used and no posting URL is fetched", async () => {
  const called: Array<{ url: string; init?: RequestInit }> = [];
  const request: typeof fetch = async (url, init) => {
    called.push({ url: String(url), init });
    return Response.json({ jobs: [called.length === 1 ? opening : role] });
  };
  for (const board of [
    "",
    ".",
    "..",
    "a/b",
    "a%2fb",
    "a?b",
    "a#b",
    "x\\y",
    "x".repeat(101),
  ])
    await assert.rejects(fetchBoard({ ...green, board }, undefined, request));
  assert.throws(() =>
    boardSchema.parse({ ...green, endpoint: "https://example.invalid" }),
  );
  assert.equal(called.length, 0);
  assert.equal(
    (await fetchBoard(green, undefined, request)).jobs[0].key,
    "101",
  );
  assert.equal(
    (await fetchBoard(ash, undefined, request)).jobs[0].key,
    "post-1",
  );
  assert.deepEqual(
    called.map((c) => c.url),
    [
      "https://boards-api.greenhouse.io/v1/boards/fictional-lab/jobs?content=true",
      "https://api.ashbyhq.com/posting-api/job-board/Example_2",
    ],
  );
  for (const { init } of called) {
    assert.equal(init?.method, "GET");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.body, undefined);
    assert.ok(init?.signal instanceof AbortSignal);
    assert.deepEqual(init?.headers, { Accept: "application/json" });
  }
});

test("redirects, error pages, invalid JSON and oversized streams are rejected without leaking raw failures", async () => {
  const headers = { "content-type": "application/json; charset=utf-8" };
  for (const response of [
    new Response(null, {
      status: 302,
      headers: { location: "https://example.invalid" },
    }),
    new Response("private-error", { status: 429 }),
    new Response('{"jobs":[]}', { status: 206, headers }),
    new Response('{"jobs":[]}'),
    new Response("private-error", { headers }),
    new Response('{"jobs":[]}', {
      headers: { ...headers, "content-length": "9000000" },
    }),
  ])
    await assert.rejects(
      fetchBoard(ash, undefined, async () => response),
      (error: unknown) =>
        error instanceof Error && !error.message.includes("private-error"),
    );
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(8 * 1024 * 1024));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
  });
  await assert.rejects(
    fetchBoard(ash, undefined, async () => new Response(stream, { headers })),
    /too large/,
  );
  await assert.rejects(
    fetchBoard(green, undefined, async () => {
      throw Error("private-error");
    }),
    /^Error: Board request failed\.$/,
  );
});

test(
  "cancellation before dispatch and during body streaming stops the reader",
  { timeout: 3000 },
  async () => {
    const stop = new AbortController();
    stop.abort("private-error");
    let calls = 0;
    await assert.rejects(
      fetchBoard(green, stop.signal, async () => {
        calls++;
        return Response.json({ jobs: [] });
      }),
      /cancelled/,
    );
    assert.equal(calls, 0);

    const active = new AbortController();
    let cancelled = false;
    const pending = fetchBoard(ash, active.signal, async () => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"jobs":['));
        },
        cancel() {
          cancelled = true;
        },
      });
      return new Response(body, {
        headers: { "content-type": "application/json" },
      });
    });
    setImmediate(() => active.abort("private-error"));
    await assert.rejects(pending, /cancelled/);
    assert.equal(cancelled, true);
  },
);
