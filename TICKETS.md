# Outbound Studio tickets

Every change starts with a ticket. A proposal records an idea and its acceptance checks. It stays out of implementation until the owner selects it. A GitHub issue can replace a file entry by linking its ID here.

## OS-000 · Publish the baseline

**Scope** Preserve the working local version and publish a source-only snapshot. Keep all private input, runtime files, personal commit metadata and unfinished work out of the public history.

**Check** Compare the source tree with the saved version. Verify a clean root commit, the exclusions, the remote branch and public visibility. No run or deployment is required.

## OS-001 · Find saved results after leaving the canvas

**Proposed.** An operator can open a company, see its people, inspect evidence and retrieve a draft without replaying a run.

- Create workspace-scoped company, person and evidence records with stable identifiers. Label imported facts, new observations and operator edits separately. Keep the original source read-only.
- Link each fact to its source, observation time, run and step. Resolve conflicts explicitly. Never merge people just because their names match.
- Show a drafts inbox with the exact approved copy, destination, channel and decision. Recheck current holds before offering a handoff. Never mark a draft as sent.
- Verify a restart, duplicate event, changed owner and new hold with fictional data. Replaying a trace must have no write effects.

## OS-002 · Make each step explain its job

**Proposed.** The operator can answer what a step reads, what it does, what it saves and where to find the result.

- Show a plain-language summary and current data source on every step. Distinguish a saved contact lookup from independent discovery.
- Label local tools, show example input and output, and link to the resulting record. Keep raw schemas, internal identifiers and retry settings in advanced controls.
- Explain why a step is blocked, what action can resolve it and whether a model call could cost money. Show template use explicitly.
- Verify both the draft and stop paths without changing the existing visual language.

## OS-003 · Select an audience before running

**Proposed.** The operator can choose one record for inspection or prepare a bounded group of companies for a workflow.

- Preview membership, exclusions, duplicate records, limits and estimated spend before committing any work. Saving an audience starts nothing.
- Pin membership and workflow version when explicitly launched. Keep a distinct trace and approval per company. Begin with the existing single worker.
- Test restart, cancellation and a mix of held and eligible fixtures. One failure must not discard other results. A group approval must never bypass a per-draft review.

## OS-004 · Open a nested workflow from a node

**Proposed.** The operator can reuse one research workflow inside a parent and inspect each child step in context.

- Support one level first. Define typed inputs, outputs and named exits. Pin a child revision. Reject cycles, missing routes, incompatible fields and any review bypass.
- Provide breadcrumbs, parent and child trace links and an expandable summary. Propagate stop, pause, approval, budget and failure states.
- Test a skipped branch, a blocked child, a restart at review and replay of an old revision. Do not repeat completed child work.

## OS-005 · Register MCP servers and inspect their tools

**Proposed.** The operator can distinguish built-in tools from tools offered by a Model Context Protocol server.

- Register a workspace-scoped server, show its connection status and discover tool names, descriptions, schemas and permissions. Store credential references only.
- Begin disabled. Require deliberate connection and explicit per-node grants. Revoke grants on incompatible tool changes. Do not import executable commands from a workflow.
- Start with a read-only test server. Deny unapproved actions, including send operations. Verify disconnect, revoked access, timeouts and redacted trace output.

## OS-006 · Bound the first paid model call

**Proposed.** Let the operator select one paid model for drafting while the worker stays local.

- Require explicit authorization, an input preview, field filtering and a maximum charge per step, run and workspace. Keep secrets and contact destinations out of requests and traces.
- Reserve cost before dispatch. Save a stable call ID and settle actual usage once. Pause on uncertain results after restart. Keep template mode available explicitly.
- Test refusals, duplicate delivery, malformed output, missing budget and interruption with synthetic responses. Any real trial needs separate authorization and a reconciled receipt. No cloud worker is included.

## OS-007 · Make the architecture visible in Studio

**Selected for the isolated preview.** Explain the path from a source through the workflow to a saved result in the app itself.

- Use one source for the design and documentation. Show module ownership, current capabilities, planned changes, record destinations and recovery from errors.
- Link from the editor. Preserve unsaved work when returning. Opening the reference directly must require no account reads or workflow actions.
- Check keyboard navigation, mobile layout and both themes. Keep private configuration out of the reference.

## OS-008 · Make a fresh clone usable with fictional data

**Proposed.** A new contributor can explore Studio without access to an operator’s data or local scripts.

- Supply an explicit demo setup with fictional records and an isolated temporary database. Package a reviewed linter with the app. Reject executable files in imported source folders.
- Verify installation, read-only exploration, review and replay on a clean checkout. Demo mode must never open a live data source, transmit messages or spend provider credits.

## OS-009 · Design a loop with independent step files

**Selected for an isolated preview.** Owner — Studio prototype. Keep the existing editor available. Use fictional data to test whether a person can see what a step reads, what it saves and which loop wakes up next.

- Define a versioned JSON step file with checked input, output and settings. Show the fields, example values and purpose before the file. Support editing, export and validated import. Reject incompatible wiring and executable content.
- Preview eligible, uncertain and held accounts. Insert a save step, find a saved person and trace one downstream review. Repeating an event or opening the preview again must not duplicate results.
- Connect the in-app reference from OS-007. Make proposals and simulated results unmistakable. No live sources, contact actions, model calls or backend changes.
- Check the isolated demo in a browser, including file errors, persistence, keyboard navigation, dark mode and mobile. Verify the original commit and server are unchanged.

**Write paths** TICKETS.md, README.md, package.json, package-lock.json, app/page.tsx, app/preview/, docs/architecture.md, browser/preview.spec.ts, preview.config.ts and preview_server.py. Generated local output and evidence stay ignored.
