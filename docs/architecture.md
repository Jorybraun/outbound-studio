# Outbound Studio architecture

The local app runs workflows and saves results in SQLite. The loops preview simulates the steps with fictional data. Neither sends messages.

## Module map

Select a module to see what it does, where it saves results and how it connects to the rest of the app.

### A · Workflow editor · React Flow

Design a workflow and inspect each step without giving the canvas authority to execute tools.

**Today** In the local app, the Next.js editor sends configuration changes and operator commands to FastAPI. The preview uses fictional records. Pipeline, Handoffs and Data sheet all read the same simulated cohort. Loops has a separate four-account exercise.

**Owns** Canvas selection, local edits and the replay cursor. The server owns saved revisions. Studio workspaces separate configuration and history, while all read the same local files.

**Contract** Read GET /systems/{id}. Save a SystemSpec with PUT and its expected revision. POST /systems/generate turns a motion into an update. Only an explicit Run or Step can start a new run.

**Find a result** Open Run history in the local editor and choose a run. Inspect the final step to read its draft or the step that stopped to see why. Replay cannot release a draft.

**Next** Preview generated changes as a diff before saving. Draw the same typed routes the compiler validates. Surface which steps will share data or spend money.

**Recovery** On a revision conflict, copy your unsaved changes before reloading the latest version. A running workflow keeps its original revision.

### B · Plan compiler · SystemSpec

Turn a reviewed definition into a bounded set of operations.

**Today** spec.py validates six ordered core operations and up to twelve optional evidence or approval steps after research. engine.py compiles them into LangGraph. The canvas currently derives edges separately.

**Owns** The definition format, allowed operations, locked tools, prompts and revisions. Each session pins its spec. Systems Lab diagrams never change a running plan.

**Contract** Proposed RunPlan v1 takes a workspace, spec revision and policy revision. It emits typed nodes, entry point, allowed exits, conditions, limits and plate references. Keep visual positions separate from control flow.

**Next** Add named forward branches to handle missing evidence, mismatch and holds. Require reachable terminals and review on every path to a draft. Support bounded parallel reads with explicit join rules. Keep arbitrary code and unrestricted cycles out.

**Recovery** Correct an invalid definition and save again. The previous revision remains available. Future routing checks should reject missing destinations and any path that skips review.

### C · Local runtime · FastAPI + LangGraph

Decide which step is allowed to run next. Keep routing and review local if a remote model is added later.

**Today** One worker runs one job at a time. LangGraph pauses between steps and waits for the operator at review.

**Owns** Run status, job leases, attempts and the order of events. The worker records progress. A checkpoint tells it where execution paused.

**Storage** The local runtime.sqlite3 file stores workflow versions, run history and approvals alongside step results. LangGraph saves the current position in runtime.sqlite3.checkpoints.sqlite3.

**Contract** POST /systems/{id}/run pins a revision, company and idempotency key. Step advances one boundary. Pause waits for a boundary. Stop prevents further progress. Waiting for approval requires an operator decision.

**Next** Persist a stable step identity across attempts. Record the chosen edge, condition, evidence version and reason. Reconcile the event journal with the checkpoint before resuming a step.

**Recovery** After a restart, resume an interrupted step to check its checkpoint. Local retries stop at the configured limit of up to three attempts. Inspect the last error in Run history. A future paid step must pause if the charge is uncertain.

### D · Trace & replay · Events over SSE

Explain what happened at each step, including a skip, a pause and a failure.

**Today** The server streams ordered events over GET /systems/{id}/stream with a run ID. Agrex replays stored events against the saved workflow. The drawer shows tool inputs, outputs, chunks and state changes.

**Owns** A read-only view of the event journal. Replay has no permission to call a tool, advance a job or grant approval.

**Contract** A cursor is a run ID and sequence. Resume after the last event ID. Proposed TraceEvent v1 adds visit, attempt, operation ID, source refs, model ID, usage, elapsed time and redaction status.

**Next** Separate the local operator view, outbound model context and exportable trace. Remove credentials and unrelated contact fields. Define retention and deletion across the journal and checkpoints before remote use.

**Recovery** If a connection drops, the stream reconnects from the last received event. Open Run history to inspect saved events. Replay never fills gaps by running tools again.

### E · GTM policy · Deterministic rules

Decide whether a lead may progress, needs more evidence or must stop.

**Today** The local app checks suppression, account state, the named contact and channel restrictions. It checks again before releasing a draft. The full qualification policy in Systems Lab is still a design target. The pipeline preview groups first-stop reasons by company, with separate sources and T1–T5 segments. The optional Eve adapter can propose and simulate a pipeline. Only operator activation changes the local browser definition.

**Owns** Eligibility, reasons, permitted channels and stop conditions. Neither model text nor a generated configuration can lift a hold.

**Contract** Proposed evaluate(signal, evidence, current holds, policy revision) returns allow, research, review or stop with reason codes and supporting references. It performs no I/O.

**Next** Apply cheap stop checks before paid research. Run all nine eligibility checks before drafting. Recheck current suppression, ownership and channel at handoff even on a resumed run.

**Recovery** A confirmed block stops the run. Check the reason in the trace and verify any source correction before starting again. A prior approval cannot overrule a new hold.

### F · Human review · Exact approval

Give the operator the final decision over the exact copy and its intended recipient.

**Today** The review step shows the intended contact, channel and copy. It waits for edits, approval or a stop decision. The backend lints the edited packet again. Optional evidence gates are separate from draft approval.

**Owns** The review decision and its association with a particular paused run. The operator owns any wording changes.

**Contract** Proposed Approval v1 binds the run, node, waiting sequence, revision, evidence snapshot, owner, destination, channel and edited content. Validate and consume it once in the runtime.

**Next** Freeze the evidence actually displayed before interrupting. Require node and sequence for every decision. Reopen review on a later change to any bound value. Never let an evidence check substitute for draft approval.

**Recovery** Reject stale and duplicate approvals. Keep failed edits available for correction. Stop leaves no draft eligible for release.

### G · Source tools · Local snapshots

Supply only the evidence a step needs, with enough provenance to check it.

**Today** sources.py locates a trusted export. operations.py reads account, pilot, suppression, role and optional operator state. Research can read team and board evidence concurrently. The configured folder also supplies a Python linter.

**Owns** Reading account records, role evidence and saved copy. Source files remain read-only. This is a trusted local setup because the linter is executable.

**Contract** Proposed Evidence v1 contains source, URL or local reference, observed time, entity, fact and uncertainty. Tool access is the intersection of operator permission, node allowlist and policy.

**Next** Package a reviewed linter with Studio before importing untrusted folders. Treat imported data as inert. Add one scoped read connector only when fresh evidence is necessary. Composio is a candidate for that connector.

**Recovery** A missing required source can stop a run or exhaust retries. Restore it before starting again. The Firecrawl option pauses when the operator reports fewer than 100 credits or supplies no balance. External scraping remains disabled even above the threshold.

### H · Model adapter · Paid API planned

Let a step ask for a constrained result without giving the model control of the workflow.

**Today** The local app uses templates by default. Apple Intelligence and Ollama are optional local models. Saving a USD limit does not enable spending. The preview makes no model calls.

**Owns** Proposed provider selection, context filtering, output validation and usage receipts. Only the worker can authorize dispatch. Keep keys in a local credential store outside specs, the browser and traces.

**Contract** Proposed infer(request v1) receives a call ID, approved fields, prompt version, model, schema and limits. It returns chunks, a validated result and a usage receipt. No file, tool or mail access is implicit.

**Next** Start with one paid API for draft_copy. Keep research local initially. Apply the same spend and privacy checks to generation and research before enabling either. A remote model can serve a local worker.

**Proposed recovery** Pause on missing permission, rate limit or insufficient funds. Reject malformed output. Keep uncertain charges pending reconciliation. Never switch models or repeat a paid call silently.

### I · Draft handoff · Local artifact only

Release a reviewed draft for manual use. The worker never sends an email or a DM.

**Today** After approval, the handoff step checks the recipient, channel and current holds again. It produces a local draft card. The internal job named “send” records a draft with sent=false.

**Owns** The released draft, allowed channel and evidence of the final check. A mailto link opens a composer only on a user click. LinkedIn text is copied manually.

**Contract** Use the approved ReviewDecision plus fresh policy checks. Return a local OutcomeEvent or a reason to stop. No messaging transport, calendar write or generic action tool belongs here.

**Next** Compare the exact approval record with the latest evidence and route. Keep an externally observed reply or manual send record as a separate input event.

**Recovery** A changed address, owner, channel or hold blocks handoff. A new review is required after correction. Replay is read-only and cannot release another draft.

## GTM blueprint

These references connect the Systems Lab design to Studio. “Today” describes the local app. Targets and scenarios describe proposed behavior.

### 00 · Event routing · Entry

Start from a change that justifies a decision. Loading a snapshot does not start work.

**Today** The operator chooses a company and starts a run. Systems Lab provides the design reference. Its diagrams cannot trigger a workflow.

**Target** Normalize seven event families into RawEvent. Accept a role or location change, social hiring post, funding or UK expansion, status mismatch, sponsor register change, manual action, or conflict and opt-out. Give each source event a stable key.

**Decision** Classify live FDE, adjacent role, expansion, conflict or human review. Read account state and prior decisions only after deduplication. An opt-out stops progress immediately.

### 00S · Tool contracts · Reference

Keep an inventory of tools and their data boundaries.

**Today** Local tools read master accounts, saved pilot copy, suppression, role data and optional operator holds. The trace shows the tools used.

**Target** Record each tool’s input and output type, read or write permission, scope, credential reference, timeout, cost ceiling and recovery rule. Deny unknown tools.

### 00F · Stale role example · Fixture

Use the stale role example to test contradictory evidence without contacting anyone.

**Scenario** A saved lead role is gone from the board. A staff FDE role remains. The saved contact may own a different team.

**Expected** Hold the old route. Verify the new role and owner independently. Reuse neither the old approval nor the old copy. Use fictional records in automated checks.

### 00Q · Core workflow · Six steps

Keep the mandatory backbone stable as new branches appear.

**Today** RawEvent → GateResult → OwnerCandidate → TeamEvidence → DraftPacket → ReviewDecision → OutcomeEvent. Stops can end the run early. Evidence and human checks can be inserted after research.

**Target** Give every conditional exit a name and a reason in the trace. Model longer journeys as linked runs triggered by new events. Never run a diagram just because it was imported.

### 00Q1 · Ingest signal · ingest_gate

RawEvent → GateResult. Reject unsafe work early.

**Today** Check the chosen company against local state and suppression.

**Target** Deduplicate by workspace and source event. Check agency restrictions, opt-outs and active holds before a paid call. Stop on a block, hold on uncertain eligibility.

### 00Q2 · Find owner · enrich_owner

GateResult → OwnerCandidate. Identify who owns the problem.

**Today** Resolve the saved primary contact, title and route. An optional board read can supply more evidence.

**Target** Make this a provisional match. Record the allowed channels. Confirm ownership against independent team evidence in research before drafting.

### 00Q3 · Research team · research_team

OwnerCandidate → TeamEvidence. Build a source-backed case.

**Today** Join local board and account reads. Extra checks can run when roles exist, when missing, on a LinkedIn-only route or always.

**Target** Track source time, conflicts and credit reservations. Join required evidence before proceeding. Recheck owner and all qualification rules here. Missing proof returns a hold.

### 00Q4 · Draft copy · draft_copy

TeamEvidence → DraftPacket. Produce editable copy with the approved evidence.

**Today** Render a versioned template or use an available local model. The packet holds a subject, email and LinkedIn text.

**Target** First paid-model experiment. Supply selected public facts and the writing brief. Validate the result against a strict schema and flag unsupported claims. Keep addresses out of model input.

### 00Q5 · Review draft · lint_and_review

DraftPacket → ReviewDecision. A person decides whether the draft may be prepared.

**Today** The operator can edit, approve or stop. The edited copy must pass lint.

**Target** Show evidence, contact and allowed channel next to the exact text. Record a single-use decision. Any material change after review requires fresh approval.

### 00Q6 · Prepare handoff · execute_or_stop

ReviewDecision → OutcomeEvent. End the run with a local artifact or a stop reason.

**Today** Recheck the current contact, route and suppression. Present a draft card with a manual mailto or copy action when allowed. Nothing is automatically sent.

**Target** Save the decision reference and final checks. Only a separate, explicit record can establish that someone actually sent a message.

### 01 · Reply routing · Later

Handle each outcome as a new event linked to the original run. No inbox polling or reply automation exists today.

**Proposed channel rules** A hard bounce would suppress that address. A 403 would block the affected route. Consider another allowed channel only after a fresh review.

**Wrong owner** For “not my team”, remap ownership. An agency wall or opt-out stops outreach.

**No traction** After zero interest in twenty, review the offer and cohort. With no reply, wait 30–60 days and require a fresh trigger.

**Positive reply** Draft two precise London times for review. Never book automatically.

### 02 · Source health · Policy target

Assess whether the evidence is still usable.

**Preview** A renamed example field stops affected records. The monitor tests a proposed mapping against the same cohort. Work log records browser checks separately from the optional Eve worker’s SQLite journal.

**Target** Record observation time, freshness limit and last successful read per source. Treat an outage as unknown. A failed read cannot establish that a role closed.

### 03 · Role verification · Policy target

Confirm the exact opening before using it as a signal.

**Target** Match the direct employer board, location, UK relevance and production coding scope. A stale title, ambiguous geography or conflicting posting routes to evidence review.

### 04 · Owner verification · Policy target

Verify team responsibility before drafting.

**Target** Require two independent current sources. Prefer engineering or talent acquisition for a scale-up. Use a founder only for an early team lacking an FDE lead. Respect recruiter-owned routes.

### 05 · Eligibility · Policy target

Evaluate nine gates with a reason and a source for each.

**Gates** UK presence, hiring signal, direct board evidence, named owner, verified direct email or LinkedIn, non-generic destination, no hold, source URL and no mismatch.

**Proposed routing** T1 early and live. T2 early without a job description stays research-only. T3 scale-up or enterprise with a live role. T4 adjacent role needs coding confirmation. T5 LinkedIn-first changes the channel only. No tier overrides a hold.

### 06P · Pilot copy · Writing brief

Use a short, specific message the operator can verify.

**Target** Aim for 60–90 words, a lower-case subject and one question. Ground the reason for choosing this team in observed facts. Avoid biography, dates, hype and invented claims. Automated lint is only one check.

## Build plan

Each stage includes a proposed release check. These checks describe what to verify before enabling new capabilities.

### 01 · Preserve the local core · Now

Keep the existing editor, FastAPI server, single worker and SQLite stores. Treat Systems Lab as a read-only reference. Keep all outbound activity manual.

**Boundary** Split responsibilities inside spec.py, engine.py, operations.py and server.py as features touch them. Keep the compiler and policy independent of provider SDKs. Add adapters at their callers. Avoid a second orchestrator or shared database.

**Release check** Navigate between the map and the workflow without losing edits. Open the architecture directly without reading account data. A held fixture must stop before research. A replay must issue zero action requests.

### 02 · Protect paid calls · Proposed

Build the smallest safe path to paying for one draft. No provider, price ceiling or sharing policy has been approved.

**Privacy** Pin the reviewed linter. Allowlist the outbound fields by step. Keep secrets, recipient addresses, private notes and unrelated rows out of provider requests. Redact saved tool output independently. Show the proposed outbound fields before authorization.

**Budget** Require an approved provider, model, rate schedule, token ceiling and nonzero step, run and workspace caps. Reserve the worst-case charge atomically before dispatch. Settle from the receipt. Track USD and tool credits separately.

**Crash recovery** Persist the call ID, input fingerprint, reservation and dispatch intent before the network request. Reuse a confirmed receipt after restart. Hold unknown outcomes for reconciliation. Carry reservations across cancellation until usage is known.

**Approval** Freeze displayed evidence. Bind the reviewed edit to the precise waiting step and destination. Revalidate every binding immediately before handoff. A changed hold always wins.

**Release check** Test unknown charge after restart, concurrent reservations at the limit, blocked source code, redacted context, changed evidence, duplicate approval and opt-out during review. Use a fake provider first.

### 03 · One paid draft · Proposed trial

Keep the worker local. Choose one paid model through its direct API only after the operator approves the provider, fields and maximum spend.

**Scope** Enable only draft_copy. Supply a small evidence packet and a versioned prompt. Stream text and validated usage to the trace. Keep routing, research, lint and review local. Never supply model-controlled tools.

**Decision** Compare acceptance rate, factual errors, editing time, latency and cost per approved draft on the same fictional cases. Keep the template as an explicit offline option. A provider failure pauses the step.

**Release check** A separately authorized provider trial must show the actual request scope, one reconciled charge, a valid result, review and a draft-only outcome. Simulated evidence cannot satisfy this gate.

### 04 · Expand the GTM map · After validation

Use the first case that cannot be expressed in the editor to justify a new branch.

**Order** Start with the stale-role fixture on 00F. Implement the 02–05 evidence rules and typed routes into a hold or recheck. Carry the originating plate IDs into the plan. Add event ingestion only when source freshness and deduplication are reliable.

**Lifecycle** The job vocabulary reserves signal, enrich, research, draft, review, send, log-reply, book-call, follow-up and stop. A name alone grants no capability. Plate 01 needs new manual outcome events, linked runs and new reviews.

**Release check** A stale role must not reach drafting. Duplicate or out-of-order signals must not create duplicate work. The graph, recorded route and replay must agree on every branch.

### 05 · Optional integrations · Only on demand

Keep four decisions independent. A model produces text, an agent can coordinate tools, a connector grants scoped app access and a worker runs a step.

**Composio** Consider a read-only connector when one source needs managed account access. Bind the connected account to the workspace. Restrict the allowed operations. Exclude sending, booking, arbitrary HTTP and generic execution.

**ACP** Consider the Agent Client Protocol when a specific external agent needs its own session. Treat it as a separate execution environment. Require enforceable isolation, tool permissions, usage and cancellation before delegation. A transcript alone cannot enforce policy.

**Cloud worker** Add only when a job must run away from the local machine. Offer a bounded step with an expiry, operation ID, filtered inputs, allowed tools and budget. Accept a single validated result. Reject stale or cancelled leases. Keep approvals, credentials and SQLite local.

**Continuity** A paid API still needs the local worker awake. Continuing an entire workflow with the computer off would require moving durable coordination, protected storage and authentication to a service. That is a separate product decision.

**Release check** Prove that denied tool calls, revoked access, duplicate results, stale leases and lost connections cannot spend twice, skip review or release a draft. Require real integration evidence before enabling a connector.
