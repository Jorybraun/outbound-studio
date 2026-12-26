# Outbound Studio

Design a six-step outbound workflow on a visual canvas. Inspect each tool call, review an editable draft and replay the recorded trace. A local FastAPI process serves the Next.js UI and one asynchronous LangGraph worker on the loopback interface.

**Status** This is a single-operator development snapshot. The default workflow uses local templates. The public repository contains the source code and fictional test cases. You need your own source folder and a trusted Python linter to run the workflow or the tests. A fresh clone alone has no contacts. Studio never automatically sends email or direct messages.

**Contributing** Start with [the tickets](TICKETS.md) and [project rules](AGENTS.md). The proposed features are separate from current behavior.

## Build an agent flow

Open [Agents](http://127.0.0.1:4179/agents.html) in the independent preview below. Select the workflow title to create a blank flow, copy one, or return to earlier work. In **Add agent**, give the step a purpose, allow only the tools it needs, choose **Receives from**, and name its output. The next step gets that named answer. Dragging cards only changes the layout.

Use **Test flow** to inspect the exact fields an enabled tool exposes for a fictional company. Write a sample output or choose **Fill from input** and pass it forward. Try **Active hold** to see the flow stop. This walkthrough has no live model. Agent notes accompany the template at manual review. They do not automatically change the text or authorize delivery.

**File → Eve mission** saves an objective and the complete chain in a local mission file. The [offline rehearsal](integrations/eve/README.md#use-the-canvas-workflow-for-a-mission) compares two drafts and exercises the exact agents using scripted responses. Use **Work log → Open report** to see their tools and handoffs. The operator can also use this workflow in a standing experiment. Eve can change the draft while the agent definitions remain fixed.

**File → Workflow JSON → Download workflow** downloads a `studio.outbound/v1` workflow. Each chain supports up to ten agents, a fixed eligibility check and a draft for human review. The [contract](app/agents/contract.ts) and [record checks](app/agents/records.ts) are shared with the [Eve operator](integrations/eve/README.md). The operator can also evaluate segment branches, which the linear editor refuses to flatten. Files transfer definitions only. Workflows and layouts stay in this browser, separately from pipeline charts, the local operator database and the original LangGraph app.

## Inspect Eve’s work

[Source example](http://127.0.0.1:4179/agents.html#sources) shows how 2,175 fictional postings become 975 matched companies and 225 eligible for review. See which boards failed, which employers need evidence and what the agents completed. The [operator guide](integrations/eve/README.md#discover-hiring-signals) explains the private company sheet, local snapshots and separately authorized reads of registered Greenhouse and Ashby boards.

[People](http://127.0.0.1:4179/agents.html#people) lets you check who owns a hiring team before research starts. Review the posting, two sources and the permitted route, then approve or decline a match. The [directory guide](integrations/eve/README.md#match-a-person-to-a-posting) explains private imports and applying decisions. The built-in example uses fictional people.

[Compare audiences](http://127.0.0.1:4179/agents.html#audiences) shows why an overall gain can hide a decline. Switch between rounds to see the tools Eve gave each specialist. The [split experiment guide](integrations/eve/README.md#compare-two-audiences) explains how to declare the groups before a delegated mission. Results in the example are fictional.

Open [Daily research plan](http://127.0.0.1:4179/agents.html#daily) to see how Eve used yesterday’s result, set a target and shared research across the two groups. The [optional director](integrations/eve/README.md#let-eve-plan-daily-research) controls how many companies enter research. The [local work log](integrations/eve/README.md#follow-the-local-work-log) can follow an explicitly selected supervisor file without serving the private database.

Open [Software repair](http://127.0.0.1:4179/agents.html#factory) to trace a search for C++ engineers that also picked up C# roles. Inspect the two attempted fixes and the review decision. The [offline walkthrough](integrations/eve/README.md#review-a-software-repair) uses scripted Eve responses and an isolated Git worktree. No patch is merged.

In [Work log](http://127.0.0.1:4179/agents.html#work-log), compare two fictional rounds and inspect a rollback after a late opt-out. Open a local activity report to inspect a different snapshot. Contact records, raw prompts and drafts stay out of the report.

Open the [recovery example](http://127.0.0.1:4179/agents.html#recovery) to see why 156 fictional companies are waiting on one step. Follow Eve’s two tests, the first corrected packets and their withdrawal when the fault returned. The [recovery guide](integrations/eve/README.md#automatic-specialist-recovery) explains the separate permission, limits and stop control.

Continue with the [step revision example](http://127.0.0.1:4179/agents.html#rewrite). Expand **Inspect instruction change** to see exactly what Eve added to the second agent. Check the original purpose, retained tools, evidence requirement and two new packets ready for manual review. The [step revision guide](integrations/eve/README.md#let-eve-revise-one-specialist) explains what this separate permission allows and how to inspect a private edit.

The [standing mission instructions](integrations/eve/README.md#run-a-standing-mission) cover local input files, outcome monitoring, planning limits, suppressed drafts, the offline drill and isolated source repairs. The supervisor runs only while explicitly started. Its default mode makes no paid model calls.

Open **Agent research** in a round to see how many companies received completed research, how many results are still available and which cases need investigation. The [optional research queue](integrations/eve/README.md#run-assigned-research) runs assigned specialists under separate daily and lifetime session limits. Individual results stay in the operator’s private store. The example uses scripted responses on one company per round.

## Try the independent loop preview

This preview uses four fictional openings in the browser. It does not need the Python worker, account exports, a model or a linter. After installing the Node dependencies and building the static UI, run `python3 -B preview_server.py` and open [Loops](http://127.0.0.1:4179/preview.html). The main editor also links to **Loop preview** in this branch.

1. Inspect an opening and each step’s example input and output. Compare a match with a hold.
2. Select **Add step** → **Save to People**. Simulate the accounts, then open **Records**. Repeating the simulation creates no duplicate person or draft.
3. In **Check evidence** → **Configure**, try one source. The preview changes before saving any more records. The **Prepare drafts** loop accepts a new-person event or a manual simulation.
4. Choose **File** on a step for JSON import, download and the JSON Schema. The braces in the top bar open both loops as one file. Files contain definitions only. The browser stores the examples and records until reset. Use fictional content only.
5. Open **Architecture** for the module map and GTM blueprint. The [guide](docs/architecture.md) supplies its contents.

The [six step files](app/preview/steps) declare a format version, operation, display name, input type, output type and settings. [Contracts](app/preview/contract.ts) validate the files and payloads. [The simulator](app/preview/simulate.ts) interprets approved operations. New operations require code. The preview cannot run a real lead or call a remote tool.

Run the isolated checks with `npx playwright test --config preview.config.ts --workers=1` after building. These checks use local Chrome and a temporary static server.

## Inspect a pipeline

Open [the funnel](http://127.0.0.1:4179/preview.html#pipeline) or [the handoff map](http://127.0.0.1:4179/preview.html#handoffs) from the local preview. UK hiring uses 2,400 fictional companies. Support triage demonstrates the same renderer with 800 fictional tickets. The four-record Loops exercise is separate. Its People list does not receive these synthetic pipeline records.

- Pick a segment and inspect a drop-off. The sheet shows exactly that group. Choose a row for its path. A search also limits the CSV export.
- In **Handoffs**, follow a stage from its arrivals to the next stage or its first failure. Select a colored total to see all records ending in that destination. Arrows count transfers, so a single record can cross several.
- Use **Monitor** to simulate a renamed field. Inspect the stopped flow, review a repaired mapping and activate it locally. Roll back to reproduce the incident. **Work log** records checks at view open, after changes and every 15 minutes while the view stays mounted. Browser timers can be throttled.
- **Pipeline file** accepts JSON composed of registered checks. Preview before activating. Source and version are local to this browser. Only the most recent previous definition is available for rollback. The separate **Reset preview** control in Loops resets the four fictional examples only.
- Read [the GTM research](docs/gtm-research.md), [the operator goal](docs/operator-goal.md) and [optional Eve tools](integrations/eve/README.md). The static app uses no model and starts no scheduled worker. Pipeline JSON, loop JSON and the LangGraph runtime’s SystemSpec are separate formats in this prototype.

## First run

Set up [local files](#local-state) and follow the [development steps](#development) first. Open [the studio](http://127.0.0.1:4168/) in a browser.

1. Choose a lead. The initial selection comes from your local source folder. The source files are snapshots. Check the evidence and recipient before using a draft.
2. Open **Draft copy**. The offline pilot template reads saved copy when available. Edit the Markdown under the Subject, Email and LinkedIn headings. Variables include `{{first}}`, `{{company}}`, `{{subject}}`, `{{email}}` and `{{dm}}`. Replacing the whole template with plain text sets the email body. Save changes.
3. Choose **Run lead** or **Step**. The active card follows real server events. Pause takes effect at a node boundary. Stop ends the run. Expand a tool in **Live trace** for its inputs and result.
4. Correct the subject or body at **Review draft**. A failing lint rule keeps the review open. Approval releases a local draft only. The handoff rechecks suppression, the named owner and allowed channels. Opening a mailto link is manual. The worker has no message transport.
5. Use **Trace** to compare node durations. Play or seek through the timeline. Run history replays the saved configuration and events without executing tools or granting approval. Edits to a pending draft survive drawer changes. A browser reload restores the most recent checkpoint, discarding unsubmitted edits.

## Workflow rules

**Generate** accepts instructions such as “Add an extra review if no roles were found.” Select the added step to edit its condition. Optional steps between research and drafting can run always, when role evidence is present or absent, or for LinkedIn-only accounts. Skipped steps are recorded in the trace. Research reads the two local sources concurrently. Drag steps to reposition them and save. The JSON editor defines execution order, tool sets, restricted JSON schemas, limits and prompts. Each system keeps its own configuration revisions and history. All systems use the same local account files.

The engine supports forward branches under the six mandatory 00Q operations. It does not interpret arbitrary diagrams, run a general cyclic graph, poll inboxes, or execute the seven reply paths on plate 01. The ten job names are supported in storage. Only the 00Q path and extra research or review steps have execution handlers. The internal send job creates a reviewable draft. Stop does not write back to suppression files.

Template mode is deterministic. Its output chunks are labeled as template text. The local generator recognizes review gates, evidence steps, concise drafting, roles and questions, and saves the motion in the prompt. Optional Apple Intelligence and Ollama adapters use local models only. Apple Intelligence requires a compatible Mac and the built adapter. Ollama requires the selected model on the local server. Unavailable models fail visibly. No provider calls are needed for the default flow. Paid tools are disabled. The optional Firecrawl guard uses operator-supplied local balance information and pauses below 100 credits, including when unknown. It does not fetch a live balance or scrape. All supported tools run at zero USD cost.

## Local state

Use the ignored file `sources.local.json` with a single `source` field containing the absolute path of the trusted export folder. The process can instead read `STUDIO_SOURCE`, with priority over this file. The fallback folder is `sources/` inside this project. The runtime reads files from that folder. Only use a folder you trust, because the current linter is executable Python. See [fixtures.py](fixtures.py) for the fictional example layout.

- `handoff/master-accounts.json`, `handoff/suppression.md` and `handoff/ab-founder-20-2026-12-25.json`
- `handoff/check_slop.py` is executed locally. Use a trusted script.
- `data.json` supplies role evidence. Optional `operator-state.json` supplies account and pilot holds.

The sources remain in their original location. `runtime.sqlite3` stores sessions, specs, jobs, events and append-only step results. `runtime.sqlite3.checkpoints.sqlite3` stores LangGraph checkpoints separately to avoid writer contention. Both can contain private content. Keep them local. Bind to loopback with one worker only. No remote access or deployment is configured.

## Development

Use Python 3.12, uv, Node.js with npm and a trusted source folder. Run from this directory. Rebuild after UI changes and restart the server after backend changes. The macOS launcher assumes a local job wrapper. The commands below work without it.

```sh
uv sync --frozen --python 3.12
npm ci --ignore-scripts --no-audit --no-fund
NEXT_TELEMETRY_DISABLED=1 npm run build
.venv/bin/python -B -m pytest -q -p no:cacheprovider
npm test
.venv/bin/python -B -m uvicorn server:app --host 127.0.0.1 --port 4168 --no-access-log
```

The Playwright configuration uses Chrome and one worker with a temporary synthetic source folder on port 4178. Tests use fictional contacts and the real local lint script. Optional Apple adapter build on macOS 26 uses `swiftc -parse-as-library LocalModel.swift -o .local-model`.

The canvas uses React Flow and Agrex replay. The tool card is the public [affectUI component](https://www.affectui.com/components/tool-call-card) with its license in `app/ui/LICENSE`. The approval editor and trace waterfall are local components.
