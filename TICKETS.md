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

## OS-010 · Let an operator or agent build and inspect a pipeline

**Selected for the isolated preview.** Owner — Studio prototype. Turn a workflow brief into a reviewable, reusable pipeline definition. Show where thousands of fictional records stop and how a change affects them. Keep the engine independent of the GTM example.

- Separate source volume, unique records and downstream events. Reflect the Systems Lab checks for source health, live UK work, team evidence, the nine eligibility gates, draft review and manual handoff. No inferred sends. Treat Jev as a possible classifier only.
- Make the funnel proportional and interactive. Filter a cohort, inspect reasons and specific records, compare a revision and restore the prior version. Exercise a second domain through the same tools.
- Offer versioned definition tools and a bounded Eve integration example. No live model or provider access. Reproduce a source contract change, fail closed, preview a repair and verify local activation and rollback. Explicit operator action is required before activation.
- Verify reconciliation, malformed plans, held records, source failures, reload, rollback and mobile layout. Keep the prototype local, with no deployment to a shared service.

**Write paths** TICKETS.md, README.md, app/preview/, browser/preview.spec.ts, docs/architecture.md and integrations/eve/. Generated evidence stays ignored.

## OS-011 · Research the GTM operating model

**Selected.** Owner — Studio research. Write only docs/gtm-research.md, README.md, TICKETS.md and the matching GTM explanations in docs/architecture.md. Verify claims against first-party sources and the Systems Lab map. Explain sales stages, metric definitions, data ownership, safe automation and why this view belongs in a reusable Studio. Separate product proposals, observed behavior and industry practices. Exclude all account data.

## OS-012 · Define and test the autonomous operator

**Selected.** Owner — Studio prototype. Write paths TICKETS.md, README.md, docs/operator-goal.md, integrations/eve/, app/preview/pipeline/, app/preview/loop-studio.tsx and browser/preview.spec.ts. No user records, external messages, production activation or paid provider calls.

- Record the operating goal, target outcome and failure limits. Give each job a cause, run ID, revision, result and next action. Show work done and planned work in the application.
- Test a proactive check for a broken input, isolate the fault, compare a repair with the same records, retain a scoped lesson and leave a reversible local revision for review. Verify no hold or human decision can be bypassed. Distinguish synthetic evidence from buyer behavior.
- Document the path to a scheduled Eve worker and reviewable software changes. Treat unattended live operation as unverified until supported by real evidence.

## OS-013 · Trace handoffs across workflows

**Selected.** Owner — Studio prototype. Use the supplied activity-map image as a visual reference. Write paths TICKETS.md, README.md, app/preview/pipeline/, app/preview/loop-studio.tsx and browser/preview.spec.ts. Draw the actual simulated stage transitions and destinations. Let an operator select a stage, a route or a stop, then open that slice of the data sheet. Keep the funnel available. Test counts, filters, both domains, keyboard and phone navigation.

## OS-014 · Reuse an experimentally verified repair in isolation

**Selected.** Owner — Studio runtime. Write paths TICKETS.md, docs/operator-goal.md and integrations/eve/. Let a bounded scheduled check correct a source mapping in a private simulation and verify that the next run uses it. Keep the old and new programs with the experiment and its evidence. A change to the source or baseline invalidates stale knowledge.

- Give the agent a source catalog, a pipeline builder, scoped diagnostic history and a sandbox. Require a model choice for chat and disable general tools. Scheduling a deterministic check needs no model.
- Isolate each synthetic source and schema version. Check once per hourly slot. Deduplicate replayed triggers, enforce all stops, preserve previous revisions, and revalidate the candidate against a healthy control on each run. Expose the work plan, active sandbox definition and rollback.
- Verify the optional tools locally without running provider sessions, using only temporary fixture stores. The sandbox must never activate browser, LangGraph or production changes.

## OS-015 · Build and compare agent-authored outbound graphs

**Selected for the independent Studio project.** Owner — Studio runtime. Write paths TICKETS.md, README.md, docs/operator-goal.md, integrations/eve/ and its local package manifest and lock. Development evidence stays ignored. No changes to the live editor, recruiter project or source data.

- Run the installed Eve framework directly with a brief and registered tools. Keep live model usage opt-in and test the full tool loop with a controlled offline model. Add a local entry point and reproducible dependency manifest.
- Author validated branching graphs with reusable gate, segment, draft and review nodes. No path around eligibility, holds or human review. Persist the exact revision, test evidence, work events and next action.
- Compare against the same cohort, separate observed outcomes from simulation, retain scoped lessons across restarts and give the next cycle access to them. Verify invalid proposals, duplicate delivery and recovery with synthetic fixtures.
- Preserve the operator’s ability to inspect output without a model. No transport, paid requests, prospect collection, cloud deployment or production writes during verification.

## OS-016 · Define and connect custom agents on the original canvas

**Selected.** Owner — Studio editor and runtime. Keep the live Studio unchanged. Write paths TICKETS.md, README.md, app/agents/, app/graph.tsx, app/types.ts, app/preview/loop-studio.tsx, app/preview/preview.css, app/page.tsx, integrations/eve/, browser/preview.spec.ts and preview.config.ts. The editor must use the same outbound graph definition as the Eve runtime. No new dependency on the chart.

- Add, name, connect and reorder agents with a purpose, model, explicit tool permissions and named output. An agent reads selected inputs and the previous result. Explain data sources and show how results reach the next step. Keep the actual review and hold rules protected.
- Create, copy, switch and export local workflows. Test tool inputs and handoffs on the canvas. Validate imports, preserve existing work on error and show when only a local preview is being used. Verify the editor with fictional records on desktop and mobile. Exercise the real Eve dispatch with a controlled test model, no paid calls or messages.

## OS-017 · Run an ongoing, evidence-driven Eve mission

**Selected.** Owner — Studio operator. Write paths TICKETS.md, docs/operator-goal.md, integrations/eve/{README.md,book.ts,operator.ts,cli.ts,mission*.ts,feed*.ts,factory*.ts,supervise*.ts} and ignored verification artifacts under evidence/. Work only on the isolated Studio branch.

- Let an operator supply a standing brief, a local feed of company signals, explicit permissions and a finite planning allowance. Handle new input and observation files, isolate bad batches, check overdue work, expose daily priorities, issue causes and actions, and survive a process restart. Restrict tests to synthetic data and scripted model responses.
- Run the embedded Eve author on eligible new cohorts. Learn from mature results, recheck the exact winning baseline, preserve reversible workflow revisions and quarantine contradictory or incomplete evidence. Reconcile outcome corrections, retries and duplicate triggers across workers. Keep all human gates. No spending, collection from external services, transport or production changes during verification.
- Detect changed source columns, generate a bounded adapter from approved aliases, verify field-level recovery and retain a reviewable software patch with a reproduction. Never infer a hold, permission, identity or evidence value from an unapproved field. Prevent application edits outside the isolated review path. Verify a failed repair and a rollback.
- For a verified alias repair, the factory may write only TICKETS.md, integrations/eve/adapters/ and a review patch in its own new detached worktree. Test the factory in a temporary local Git repository. Keep production, main and remote repositories unchanged.
- Demonstrate the whole operation from signal input to reviewed proposals and later outcome-driven redesign with offline Eve. Document the difference between a local drill, an enabled schedule, provider performance and a deployment.

## OS-018 · Read the operator’s work log on the agent canvas

**Selected.** Owner — Studio editor and operator. Write paths TICKETS.md, README.md, app/agents/{page.tsx,activity-view.tsx,activity.css,activity.ts,example-activity.json}, browser/preview.spec.ts, integrations/eve/{cli.ts,book.ts,mission*.ts,supervise.ts,README.md}. Preserve the original app and existing handoff and funnel views.

- Open the work log from the builder. Show the next action, each experiment's counts, the decision and evidence behind the next baseline or rollback. Distinguish the offline drill from any local workspace report.
- Export a strictly limited report containing counts, hold reasons and revisions. Exclude raw contact and event data, prompts, drafts, secret values and local paths. Use the CLI drill to generate a small, reproducible synthetic example. Read selected reports locally and keep edits intact on a bad import.
- Test the drill and its public example against the same decisions. Verify report import, errors, theme and phone layout in the existing headless preview tests.

## OS-019 · Run the assigned specialists without per-company commands

**Selected.** Owner — Studio operator. Write paths TICKETS.md, docs/operator-goal.md, integrations/eve/{book.ts,queue*.ts,operator.ts,specialist.ts,cli.ts,cli.test.ts,mission.ts,mission-drill.ts,supervise.ts,supervise.test.ts,README.md} and ignored evidence/. Work only on prototype/loop-preview. Use scripted providers and fictional data.

- Give the standing supervisor an optional, separately authorized queue with durable total and daily specialist-session allowances. Support a specific verified experiment or explicit delegation to all validated graphs under a pinned mission. Verify the snapshot, current evidence, tool grants, exact assigned graph, identity, model, window, status and holds. Preserve draft-only review.
- Claim one company at a time, reserve before dispatch, wake for further work even with unchanged files, log step outcomes, and persist completed named results privately. Reject stale completions and ambiguous repeats, including concurrent workers, pause, new contacts, changed files, late corrections and expired leases. Prove restart, budget, failure isolation and recovery using the real embedded Eve API with a controlled model.
- Read individual research packets only with current evidence. Keep agent notes separate from reviewed copy. No delivery, paid calls, remote collection, installation, production writes or deployments during verification.

## OS-020 · Show the work agents actually completed

**Selected.** Owner — Studio editor. Write paths TICKETS.md, README.md, app/agents/{activity.ts,activity-view.tsx,activity.css,example-activity.json}, browser/preview.spec.ts, integrations/eve/{mission-report.ts,mission-drill.ts,supervise.test.ts,queue.test.ts,README.md} and ignored evidence/. Preserve the existing builder, funnel and original app.

- Show completed research, remaining work, withheld results and investigations by round alongside the experiment. Show the next check and daily priorities. Keep reports limited to aggregates and reject unsafe imports. Demonstrate two rounds and a reversal with fictional data.
- Verify the work log on desktop and phone, including a local report snapshot, legacy reports, invalid input and unsaved edits. Compare the example against a fresh offline run.

## OS-021 · Find hiring signals on approved employer boards

**Selected.** Owner — Studio operator. Write paths TICKETS.md, docs/operator-goal.md, integrations/eve/{board*.ts,discovery*.ts,book.ts,cli.ts,cli.test.ts,supervise.ts,mission.ts,mission.test.ts,mission-report.ts,README.md} and ignored evidence/. Work on prototype/loop-preview. Preserve the draft-only boundary. Use scripted models, fictional responses and intercepted requests for verification. Do not access live boards, real leads or paid providers.

- Read Greenhouse and Ashby snapshots from an operator-approved registry. Add a separately authorized read-only acquisition path with pinned board identities, durable cadence and call limits, bounded response sizes, timeout, cancellation, no redirects or data-driven hosts. Handle each board independently. Prevent stale results and duplicated retrieval during concurrent checks or restart.
- Select matching roles deterministically by stable company and exact posting. Derive evidence from the listing, join independently dated suppression, policy, role, hiring owner and route evidence, and leave missing evidence unresolved. Keep the dates, sources and reasons in a private register. Separate employer outages, confirmed empty boards and real restrictions. Never reuse evidence for a different role. Recheck access to existing research and drafts after changes. Exercise transitions into the real mission planner and specialist queue with the scripted Eve model.
- Support a one-shot check and recurring checks with supervision. Verify recovery, durable holds, fail-closed controls, permission isolation, duplicate handling and budgets. Document the workflow and remaining authorization requirements.

## OS-022 · Explain where leads came from

**Selected.** Owner — Studio editor. Write paths TICKETS.md, README.md, app/agents/{activity.ts,activity-view.tsx,activity.css,example-activity.json}, browser/preview.spec.ts, integrations/eve/{discovery*.ts,mission-report.ts,mission.ts,cli.ts,README.md} and ignored evidence/.

- Show source coverage, distinct roles and account outcomes in the existing work log. Separate companies from postings. Show the first reason for each group that must wait and what to investigate. Let the operator see an aggregate example and open a local report. Exclude raw records, platform credentials and evidence text. Preserve original experiment reports and unsaved edits.
- Verify that a generated report matches the operator counts on synthetic data, and verify the actual UI at desktop and phone sizes. Keep private examples and logs out of source control.

## OS-023 · Revalidate assigned research after a board refresh

**Selected.** Owner — Studio operator. Write paths TICKETS.md, integrations/eve/{book.ts,queue.ts,mission.ts,mission-report.ts,supervise.ts,discovery*.ts,README.md} and ignored evidence/. Apply only on the isolated preview.

- Revalidate the exact listing, recipient and route against current dated evidence without mutating experiment assignments or disclosing stale results. Supply fresh evidence to pending agents, withhold changed rows and skip expired queue heads. A source outage must remain distinct from a permanent block.
- Exercise renewal beyond the original snapshot lifetime, changed evidence, suppression during a source outage, and recovery. No live data, transport or model calls.

## OS-024 · Open the discovery drill directly from the agent builder

**Selected.** Owner — Studio editor. Write paths TICKETS.md, README.md, app/agents/{activity-view.tsx,activity.css,page.tsx,example-boards.json}, browser/preview.spec.ts, integrations/eve/{discovery-drill.ts,discovery.test.ts,README.md} and ignored evidence/. Stay on the isolated preview.

- Give the work log a direct link and a choice of two offline examples. Preserve the rollback drill and all unsaved work. Display the actual source counts produced by the board-to-Eve drill, including what happens to accounts without a matched role. Store only the validated aggregate example.
- Compare the shipped example to a fresh run. Verify navigation and source counts on desktop and phone with a headless browser.

## OS-025 · Keep a custom canvas workflow in the standing mission

**Selected.** Owner — Studio operator. Write paths TICKETS.md, docs/operator-goal.md, integrations/eve/{book.ts,mission.ts,operator.ts,queue.ts,cli.ts,mission-example.ts,mission-example.test.ts,README.md} and ignored evidence/. Stay on the isolated preview branch.

- Accept an optional validated linear workflow in the pinned mission. Preserve each purpose, tool, model, named output, edge and safety rule in both experiment arms. Allow Eve to test draft changes only when the operator supplies this workflow. Preserve the existing graph-authoring path in missions without a supplied workflow.
- Reject unsupported model or tool changes, silent graph edits and invalid gates before dispatch. Test a four-agent workflow through planning and research with scripted Eve responses. Demonstrate failure, recovery and an aggregate work-log report on synthetic records. Keep all live access disabled for these checks.

## OS-026 · Export a reusable Eve mission from the canvas

**Selected.** Owner — Studio editor. Write paths TICKETS.md, README.md, app/agents/{page.tsx,editor.css,mission-export.tsx}, browser/preview.spec.ts and ignored evidence/. Stay in the independent preview.

- Offer a local mission file beside the ordinary workflow download. Include the user's objective and exact saved steps. Use the smallest tool union, a bounded one-company specialist allowance and an offline model. Make the distinction between exporting and activating clear. Provide the offline test command.
- Confirm extraction on desktop and phone, preserve existing imports and workflow edits, and exercise a real browser export in the local operator. Never start a provider or a supervisor from the browser.

## OS-027 · Keep a fictional rehearsal distinct from live results

**Selected.** Owner — Studio operator. Write paths TICKETS.md, app/agents/{activity.ts,activity-view.tsx,activity.css,page.tsx,rehearsal.tsx}, integrations/eve/{mission-example.ts,mission-example.test.ts,README.md}, browser/preview.spec.ts and ignored evidence/.

- Accept the operator's limited rehearsal report in Work log. Show the actual number of specialist sessions and state that inputs, model responses and results are fictional. Reject incompatible counts. Show tool IDs in step order and match names and outputs from the exact local canvas revision. Keep existing demonstrations, local snapshots and the editor intact.
- Verify that a browser-exported mission passes through Eve and back to Work log. Retain no private data in the report.

## OS-028 · Isolate a failing specialist and test a reversible correction

**Selected.** Owner — Studio operator. Write paths TICKETS.md, docs/operator-goal.md, integrations/eve/{README.md,book.ts,operator.ts,specialist.ts,queue.ts,queue-store.ts,cli.ts,cli.test.ts,mission.ts,mission-report.ts,recovery*.ts}, app/agents/{activity.ts,recovery.ts} and ignored evidence/. Stay local on prototype/loop-preview.

- Capture a typed failure and exact route without storing private model output in the log. Isolate the affected specialist across matching routes. Leave unaffected routes working. Preserve prior holds, immutable assignments, tools, approval, provider and daily/lifetime limits. Never replay a failed or interrupted company.
- Only when the operator explicitly grants maintenance to an unpinned mission with a separate allowance, let Eve inspect the redacted failure, scoped lessons and response requirements. It can select a stricter response rule within a bounded vocabulary. Reproduce the defect on two synthetic examples. Require both corrections to pass an independent check. Only then try the change on a new company, remember successes and roll back a regression. Keep permission and runtime failures isolated for investigation. Don't promote a business winner from a round affected by an intervention.
- Persist cases, test evidence, separate reservations, versioned corrections and reversals. Reject stale or concurrent changes, missed leases and wrong permissions. Expose private diagnostics and an operator control to stop a repair. Exercise the actual embedded Eve runtime with controlled responses. No actual lead acquisition, paid sessions, external actions, deployment or persistent service activation.

## OS-029 · Show automatic recovery in the existing work log

**Selected.** Owner — Studio editor and operator. Write paths TICKETS.md, README.md, app/agents/{activity.ts,recovery.ts,recovery-view.tsx,activity-view.tsx,activity.css,page.tsx,example-recovery.json}, browser/preview.spec.ts, integrations/eve/{recovery*.ts,mission-report.ts,cli.ts,README.md} and ignored evidence/.

- Explain which step failed, how Eve checked the change, how many new records it helped, whether it was withdrawn and what needs human attention. Show the separate allowance. Keep details aggregated and preserve unsaved editor changes. Distinguish a fictional simulation from a local report.
- Verify the full sequence with a new offline drill. Match the included example to actual output, reject impossible reports, check desktop and phone layouts and exercise UI import with a fresh report. No browser actions may start workers or model calls.

## OS-030 · Let Eve repair a specialist after a response rule fails

**Selected.** Owner — Studio operator. Write paths TICKETS.md, README.md, docs/operator-goal.md, integrations/eve/{README.md,book.ts,cli.ts,cli.test.ts,mission.ts,operator.ts,queue.ts,mission-report.ts,specialist.ts,recovery-store.ts,recovery-probe.ts,rewrite*.ts}, app/agents/{recovery.ts,activity.ts,rewrite.ts,example-rewrite.json} and ignored evidence/. Local prototype/loop-preview only.

- For an explicitly delegated mission with a separate allowance and host permission, let Eve inspect redacted incidents, scoped history, step instructions and platform requirements after a failed response rule. Author a versioned, inspectable change to just that step in the graph. Keep original drafts, permissions, tool sets, handoffs, assignments and stops immutable. Keep the exact revision in the private database. No generated code execution, live calls, messaging or deployment.
- Require two matched reproductions and two independently verified corrections using the actual allowed tool, matching field and source. Try the edit on the next eligible company and keep the edit only after a complete packet. Withdraw its packets if it fails or is stopped. Earlier withdrawals remain withdrawn. Never automatically retry failed companies. Fence stale changes, interrupted work and concurrent workers. Retain scoped failures across restarts. Do not promote contaminated rounds.
- Exercise a complete local rehearsal with embedded Eve and scripted replies. Verify a second failure, stop control, holds, authoring limits, edited flow inspection, rejected evidence, scope, privacy and the work log. Compare the built-in report with the CLI.

## OS-031 · Show the revised step and what resumed in the existing work log

**Selected.** Owner — Studio editor. Write paths TICKETS.md, app/agents/{activity-view.tsx,activity.css,recovery-view.tsx,rewrite-view.tsx,page.tsx}, browser/preview.spec.ts and ignored evidence/.

- In the work log, show when a failed response rule led to a revised step. Identify the evidence required, result of the tests, packets withdrawn under the original rule, packets produced since the edit, and the remaining queue. Include a deep link and keep normal reports, the editor and unsaved changes intact. Keep raw agent text and contact data private.
- Check desktop and phone, a fresh CLI report import, rejected contradictions, and original examples. No worker, model or external calls from the browser.

## OS-032 · Inspect the exact instruction Eve added

**Selected.** Owner — Studio editor and operator. Write paths TICKETS.md, README.md, integrations/eve/{README.md,cli.ts,cli.test.ts,rewrite*.ts}, app/agents/{rewrite.ts,rewrite-view.tsx,inspect-edit.tsx,activity.css,activity-view.tsx,recovery-view.tsx,example-edit.json}, browser/preview.spec.ts and ignored evidence/.

- Open the previous purpose, added instruction, evidence requirement and retained tools in context. Use an exact offline export for the built-in example. Keep the aggregate report free of instructions. For a local case accept a separate private inspection file in memory only. Validate its case, workflow revisions, scope, guardrails and single-step change before showing it. Reject altered graphs and mismatched reports. Never execute the input, replace the open workflow or store private details in browser storage.
- Verify with a fresh offline CLI export and in-browser checks of a matching file, invalid changes, switching reports, a phone and an unsaved edit.

## OS-033 · Quarantine ambiguous job titles before research

**Selected.** Owner — Studio discovery. Write paths TICKETS.md, integrations/eve/{discovery.ts,discovery-host.ts,title-key.ts,factory-*.ts}, app/agents/activity.ts and ignored evidence/. Stay in prototype/loop-preview.

- Reproduce confusion of C, C++ and C# roles in the current normalizer. Separate the editable pure title function from evidence gates. Compare the selected role against an independent Unicode token check that preserves # and +. Quarantine disagreements for local and cached discovery, retain aggregate counts and leave other companies and holds intact. Only metadata about the problem can enter the work log.
- Verify both false matches and missed matches, whole words, mixed case and punctuation, permissions and the existing source drill.

## OS-034 · Turn repeat incidents into tested source patches

**Selected.** Owner — Studio operator. Write paths TICKETS.md, README.md, docs/operator-goal.md, integrations/eve/{README.md,book.ts,cli.ts,cli.test.ts,mission.ts,mission-report.ts,supervise.ts,title-key.ts,factory-*.ts}, app/agents/{factory.ts,activity.ts,example-factory.json} and ignored evidence/. Each generated review worktree is restricted to integrations/eve/title-key.ts, a generated regression test and its own ticket under integrations/eve/repairs/. Never merge a proposal or publish private data.

- Give Eve an explicit local maintenance permission and independent session limits. Detect the fault on consecutive checks, persist its scope, requirements, tests, decisions and previous rejected edits. Limit attempts, fence stale and interrupted work, honor pauses and let an operator stop the case. Keep the unaffected discovery/experiment path running.
- Let the embedded agent inspect redacted incident history and the current pure function. Have it author a checked sequence of TypeScript transformations, test alternatives, and select only a passing change. Studio controls the scope, executable grammar, regression suite and hidden checks. No model shell or arbitrary source execution. Generate the actual patch on the pinned base in a separate Git worktree, prove the regression fails before and passes after, verify the patch and reverse patch, and provide an inspection command. Stage for human review only.
- Use a fictional offline drill, test adversarial and interrupted runs, verify application to the actual saved source and demonstrate restart and duplicate behavior. No external calls, messages, paid models, persistent worker installation or push.

## OS-035 · Inspect the software factory in Studio

**Selected.** Owner — Studio editor. Write paths TICKETS.md, app/agents/{factory-view.tsx,activity-view.tsx,activity.css,page.tsx}, browser/preview.spec.ts and ignored evidence/.

- Show the recurrence, business impact, changed logic, regression outcomes, independent allowance and exact human decision in Work log. Keep the workflow editor central. Make the example reachable without growing the existing example list into a row of tabs. Verify desktop, phone, imported CLI output, invalid counts and unsaved edits.

## OS-036 · Make Eve's daily plan govern real research work

**Selected.** Owner — Studio operator. Write paths TICKETS.md, README.md, docs/operator-goal.md, integrations/eve/{README.md,book.ts,cli.ts,cli.test.ts,mission.ts,mission-report.ts,supervise.ts,queue.ts,queue-store.ts,daily-*.ts}, app/agents/{daily.ts,activity.ts,example-daily.json} and ignored evidence/ on prototype/loop-preview.

- Give new specialist missions a separate optional director allowance and explicit host grant. Let embedded Eve inspect aggregate load, deadlines, past decisions, redacted action history, requirements and previous daily performance. It can cap today's research and choose an order or defer the day. It cannot change assignments, pick people, send messages, change permissions or claim outcomes.
- Save plans, reservations, daily totals and material changes across restarts. Enforce the approved cap in the actual claim transaction, including failures and interruptions. Pause and input changes invalidate in-flight decisions. No dispatch without the grant and accepted plan for opted-in missions. Protect unconfigured missions, privacy and exact review.
- Reconsider work at UTC boundaries and due times even with unchanged input. Pass prior daily evidence to subsequent planning. Exercise consecutive days, faults, holds, grant removal, competing workers, stale inputs and a bounded offline rehearsal using fictional companies and scripted Eve. No installation, provider calls, delivery, push or deployment.

## OS-037 · See the daily plan and what actually ran

**Selected.** Owner — Studio editor. Write paths TICKETS.md, app/agents/{page.tsx,activity-view.tsx,activity.css,daily-view.tsx}, browser/preview.spec.ts and ignored evidence/ on prototype/loop-preview.

- In Work log show the current research target and actual completions, held work, evidence for the decision, next check and prior day. Keep the agent canvas central, with a discoverable daily example and a return path. Use the same validated report for CLI imports. Verify desktop, phone, malformed imports, historical comparisons and preservation of unsaved work.

## OS-038 · Follow a running operator from the agent builder

**Selected.** Owner — Studio operator and editor. Write paths TICKETS.md, README.md, docs/operator-goal.md, integrations/eve/{README.md,cli.ts,cli.test.ts,supervise.ts,watch-*.ts}, app/agents/{watch.ts,follow-report.tsx,activity-view.tsx,activity.css}, browser/preview.spec.ts and ignored evidence/ on prototype/loop-preview.

- Let an operator explicitly request a private local activity file from supervise. Use only the validated aggregate projection and replace it atomically. Protect the reserved output path and keep provider data, contacts, drafts, tool text and file paths out. Mark clean shutdown and failed checks. Do not bind a server, send data or start persistent services.
- Let Work log follow an explicitly picked report in supported browsers, stop on request, detect stale or replaced sessions, preserve unsaved work and reject malformed snapshots. Preserve the existing one-time report import everywhere. Use fictional browser tests plus a local worker-to-browser round trip including interruption and recovery.

## OS-039 · Let Eve learn from split audiences and build different research paths

**Selected.** Owner — Studio operator. Write paths TICKETS.md, README.md, docs/operator-goal.md, integrations/eve/{README.md,book.ts,operator.ts,mission.ts,mission-report.ts,daily-director.ts,cli.ts,cli.test.ts,outcomes.ts,audience*.ts}, app/agents/{activity.ts,outcome-policy.ts,audiences.ts,example-audiences.json} and ignored evidence/ in the independent prototype/loop-preview branch.

- A delegated mission can declare a fixed segment split before assignment. Give Eve aggregate size, coverage, qualification and harm history by audience and the selected baseline without disclosing segment values or company rows through the planning tools. Have Eve author a purpose, named output, scoped tool set and draft per branch. Compile real paths, retaining checks, review and the same eligibility, grant and budget rules. Reject a pinned canvas override, missing groups, unusable paths and repeated or identical copy.
- Keep original assignments and deadlines. Retain adverse and inconclusive results across restarts. Do not promote a pooled advantage past inadequate local coverage, higher harm or a clear reversal. Feed the evidence to the next decision, isolate late corrections, and do not claim buyer outcomes from completed research. Verify with fictional cohorts, scripted Eve, genuine SQLite and specialist dispatch, negative tests, restarts, privacy and rollback. No external calls, delivery, installation, publishing or production activation.

## OS-040 · Explain how an audience changed the next workflow

**Selected.** Owner — Studio editor. Write paths TICKETS.md, app/agents/{page.tsx,activity-view.tsx,activity.css,audiences-view.tsx}, browser/preview.spec.ts and ignored evidence/ in prototype/loop-preview.

- In the existing Work log let an operator compare the same two audiences across rounds and see the proposed branch tools, qualified conversations by assignment, exposure, harms, promotion constraints and the next decision. Use the same aggregate for imports and a linked offline example. Keep definitions and the current editor separate from chart data. Do not disclose raw records.
- Verify on desktop and phone, including a fresh operator export, malformed imports, switching examples and preserving unsaved edits.

## OS-041 · Use a private People sheet to qualify new roles

**Selected.** Owner — Studio discovery and Eve supervisor. Write paths TICKETS.md, README.md, docs/operator-goal.md, integrations/eve/{README.md,people*.ts,book.ts,board-store.ts,discovery.ts,discovery-host.ts,mission.ts,mission-report.ts,supervise.ts,cli.ts,cli.test.ts}, app/agents/{people.ts,activity.ts,example-people.json} and ignored evidence/ on prototype/loop-preview.

- For an opted-in employer registry, read a separate, private, verified people directory. Bind a current exact team, one named responsible person, two independent current publisher references and a permitted direct route to the exact company and role. Respect all earlier checks, holds, explicit posting reviews and conflicts. Count each company once. Suggest a verbatim role passage for review. Do not infer authorization from a title or a suggestion.
- Produce a private review sheet, accept explicit bounded decisions after rechecking the original source and approval identity, and persist the reviewed person, exact posting and decision privately. Keep decisions idempotent. Withdraw stale and conflicting assignments. Supervision must observe changes without granting new permissions. Send only aggregate totals into planning and activity. Keep the established specialist permissions and mandatory final draft review. Exercise offline detection, decision, restart, revalidation, deadlines, evidence withdrawal, human holds, tool routing and a fresh Studio round trip with fictional inputs. No external calls, personal data collection, spending, publishing, auto-send or persistent service installation.

## OS-042 · Review hiring evidence and see what prevents qualification

**Selected.** Owner — Studio editor. Write paths app/agents/{people-view.tsx,people.css,page.tsx,activity-view.tsx,activity.css}, browser/preview.spec.ts and ignored evidence/ on prototype/loop-preview.

- Let an operator inspect a private review sheet, see the supporting passage, owner, evidence and permission, select a verbatim passage, approve or decline an individual match and export only explicit decisions. Keep unsaved agent edits. Render private text in memory only and make no network requests. Distinguish the offline example and the operator's local file. Surface aggregate owner-resolution counts in the Work log.
- Verify desktop, phone, invalid files, a rejected quote, export and clearing private data. No browser grants or delivery controls.
