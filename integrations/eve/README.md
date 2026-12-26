# Pipeline tools for Eve 1.27.0

## Run the local operator

Install the root project’s Node dependencies, then use Node 24 or later in this directory. Run the following commands from `integrations/eve/`.

```sh
npm ci
npm run check
npm test
npm run --silent studio -- demo
npm run --silent studio -- history
```

**Demo** uses Eve’s embedded agent runtime with a scripted model. It compares two drafts across 2,400 fictional companies and exercises the selected graph’s tools on one eligible example. It does not infer a new strategy, call a provider or manufacture sales outcomes. **History** displays decisions and tool events from the ignored `integrations/eve/evidence/studio-operator.sqlite3` in this checkout, regardless of launch directory.

### Rehearse a workflow from the canvas

Save a file from **Agents → File → Workflow JSON → Download workflow**. In these examples, replace `agents.outbound.json` with its path and `C-0009` with an ID from the static check. Keep exports, briefs, observations and other private files outside Git.

```sh
npm run --silent studio -- check agents.outbound.json
npm run --silent studio -- rehearse agents.outbound.json C-0009
```

The first command checks paths, counts first stops and renders eligible templates without running specialists. The second runs a scripted Eve session for each selected step on fictional data. Only the tools granted to that step are available. Each session receives company name, purpose and the previous named result. Dated role evidence, hiring owner and company segment require the corresponding read-only tool. A local hold is rechecked between steps. The final review packet includes separate agent notes and the exact template copy. There is no approval, transport or publishing tool.

### Use the canvas workflow for a mission

In [Agents](http://127.0.0.1:4179/agents.html) save your agents, open **File → Eve mission**, describe your objective and choose **Download mission**. The export embeds the validated workflow, including purposes, selected tools, named outputs, connections, model choices and the manual review step. It uses the union of the selected tools and reserves room for one planning session and one full trip through the agents. It starts no process.

Test the downloaded file from this directory. Choose a fresh private destination for the report.

```sh
npm run --silent studio -- try-mission /path/to/mission.json > /path/to/report.json
```

Return to **Work log → Open report**. Select the report while the original workflow is open. The operator used Eve’s embedded runtime with a scripted author and scripted specialists. It compared the original draft to a preset alternative on fictional accounts and ran the saved agents on one eligible record through manual review. This checks mechanics only. The script supplies the same test hypothesis regardless of your objective. It cannot measure effectiveness or how a paid model follows your prompts.

The command uses in-memory SQLite. It ignores neighboring data files, disallows board discovery, requires the offline model and accepts no permission flags. It discards the private packet when finished. Its report includes summary counts, the full workflow revision and each step's called tool IDs. Studio uses the local canvas to show agent names and output labels only if the revision matches. On a mismatch the tool list still appears in order. **Workflow JSON** exports a separate editable definition. Keep both exported files private because they contain your instructions.

For an authorized standing mission, prepare a private copy of the configuration **before the first cycle**. Use a single stable workspace for the same companies, supply the inputs below, review the source, model, disclosure permissions and session limits, and retain `workflow`. Never use the new preview workspace ID from another export to restart outreach to the same companies. A saved experiment keeps its own snapshot. Changing a pinned configuration stops the controller.

- With `workflow`, the planner gets the exact graph and can submit a subject, body and measurable hypothesis. Both comparison arms keep the original assignments of tools to agents, prompts, models and order. The operator rechecks that contract before dispatch. The model must be `workspace/default` on a step or match the single named provider/model selected for that mission. The rehearsal can preserve one named choice while executing entirely offline.
- Without `workflow`, the planner can propose a new graph under the mission’s tool limits. The original control starts with the built-in hiring chain.
- The offline export uses `fixture/offline`. Real planning requires the additional model authorization below. Review the full workflow and objective before disclosure to a provider. The specialist queue needs its own explicit permission. Nothing in the file grants external access, actual spending or message delivery.

### Optional model access

`plan <brief.txt>` and `execute <workflow.json> <company-id>` both require the explicit flag `--allow-model`, a provider/model ID in `STUDIO_EVE_MODEL` and credentials configured for the chosen provider. Both may incur charges. The runtime checks session usage between calls. Those checks cannot guarantee a dollar cap. The browser never reads credentials. No model is enabled on installation.

- **Plan** passes the brief to Eve and exposes a baseline workflow, catalog, aggregate stops and up to 12 prior workspace lessons. Use briefs and hypotheses that are safe to send to the chosen provider. Eve can compare up to three proposals and select a validated revision. Registration records the graph and assigns a draft in the local database. It does not activate anything. The comparison measures changes in rendered copy on the same eligible companies. It cannot score the quality of an agent's answer.
- **Execute** runs a reviewed file for one company. It can disclose company name, purposes, previous results and permitted tool fields to the provider. `workspace/default` resolves to the explicitly selected model. A different model anywhere on that path stops execution before the first call. Review workflow files, tool grants and data authority before use.
- **Candidate** takes an experiment ID and prints the proposed graph as JSON. Linear chains can be loaded in the browser. The runtime also supports segment branches. **Review** takes the experiment ID plus an optional company ID. It shows static assignment summaries or one template and its evidence. Reuse the original snapshot exactly.

### Cohorts, results and the work log

The default workspace is reserved for fictional fixtures. Use both `--workspace <id>` and `--cohort <file>` for a separate snapshot with check, plan, review or execute. Use the same workspace ID alone on candidate, history, observe, sweep, tick, watch and lessons. The [cohort schema](../../app/agents/records.ts) expects `studio.cohort/v1`, an ISO timestamp in `asOf`, and one row per stable company ID. Each row includes company, opening, segment, optional owner and dated evidence keyed by check ID. A verified hold check means suppression was checked and cleared. Missing checks stop work. The operator depends on supplied evidence and does not independently confirm sources.

`observe <experiment-id> <events.json>` accepts a JSON array of operator-confirmed observations. Each has a unique id, companyId, assigned arm A or B, ISO timestamp at, and kind contacted, qualified, wrong_team, opt_out or hard_bounce. Only record actual manual contacts and adjudicated outcomes in an operational workspace. Reusing an ID with different contents rejects the batch. Prior contacts and adverse events block future work for that stable ID. Protect against overlapping campaigns when planning.

`sweep` rechecks the fixed observation windows. `tick` writes a daily plan and an hourly receipt once per UTC slot. `watch` runs that check immediately and on each subsequent UTC hour while the local process stays open. Stop it with Ctrl+C. It neither calls a model nor fetches new data. No process or operating-system schedule is installed automatically.

The [outcome rules](outcomes.ts) use fixed company assignments, a 14-day default window, at least 30 assigned companies and some recorded contact per arm, non-overlapping 95% Wilson intervals, and explicit harm checks. Missing contact evidence, crossover, uncertainty and empty trials cannot produce a winner. This conservative decision rule cannot establish causality. **Lessons** shows workspace results from completed windows with contact evidence. The next planning session can read those results. No variant is promoted automatically.

## Run a standing mission

The supervisor checks local files for fresh companies and confirmed outcomes. It can plan the next draft experiment without a new request. The operator selects the objective, tool grants, provider and session allowance in advance. Only a human can confirm that a contact occurred or a conversation qualified.

### Try the offline drill

From this directory after installation, use `npm run --silent studio -- drill`. A temporary SQLite database, two fictional feeds and a scripted Eve model exercise the same file reader, planning tools, eligibility checks, assignment logic and experiment history used by the supervisor. The drill supplies fictional outcomes to exercise rollback. The drill cannot establish model quality or campaign effectiveness.

Open [Work log](http://127.0.0.1:4179/agents.html#work-log) in the independent preview. Its example is the aggregate output of `npm run --silent studio -- drill-report`. The regression test checks the entire example against a fresh run. **Open report** reads a selected snapshot in the browser. It neither changes the workflow nor starts a process.

### Inputs and authority

Use a private directory outside the checkout. The default feed uses three JSON files. To monitor employer boards, use the [discovery inputs](#discover-hiring-signals) instead. A valid configuration is required at startup. The first cycle pins its contents to the workspace. Keep stable IDs and use a single workspace for the same pool of companies so suppression history stays together.

1. **mission.json** holds the operating instructions. The example below uses an unconfigured model placeholder. Choose an approved model before creating a workspace intended for paid planning.
2. **signals.json** holds a `studio.cohort/v1` snapshot in the [record format](../../app/agents/records.ts). Supply the current company, opening, segment, owner when verified and every check with a source, status and UTC observation time. This file mode uses supplied leads only. Replace the file atomically when new companies arrive. Duplicate identical rows collapse to one ID. Conflicting rows or ambiguous columns suspend work. Only the designated opening field can use an approved alias. A blocked hold suppresses the company. Failed checks on previously assigned companies also suspend their drafts.
3. **observations.json** starts as `[]`. Supply an array of objects with `campaign` set to the experiment ID and `receipts` set to the array described under **Cohorts, results and the work log**. Record only confirmed events. Repeated receipts are idempotent. A conflicting batch is rejected atomically. Other valid batches are still evaluated. Fix a rejected batch and resubmit any holds in it.

```json
{
  "format": "studio.mission/v1",
  "workspace": "research-example",
  "objective": "Earn qualified conversations with the hiring team, with no increase in opt-outs.",
  "source": {"id": "hiring-board", "openingAliases": ["job_title"]},
  "days": 14,
  "maxAgeHours": 72,
  "maxPlanningSessions": 2,
  "model": "provider/model",
  "tools": ["role_source", "team_owner", "company_profile"]
}
```

Use `npm run --silent studio --` before each command below. Without model authorization, the supervisor can ingest, validate and evaluate. It stops at the first step needing model access. Even inspection writes local evidence, so use only an authorized workspace and data.

| Command | Effect |
| --- | --- |
| `cycle /path/to/mission.json` | Check once. Reject stale snapshots and stale verified evidence. |
| `supervise /path/to/mission.json` | While the command is open, check for input changes every 30 seconds and for hourly work. Stop with Ctrl+C. No background service is installed. |
| `status --workspace research-example` | Read priorities, deadlines, current phase, outcomes and private work history. A missed heartbeat is visible. |
| `pause --workspace research-example` or `resume --workspace research-example` | Pause new planning or request a fresh check. Valid outcome batches and holds are still recorded while paused. |
| `assigned <experiment-id> [company-id] --workspace research-example` | Inspect a saved mission snapshot with current local holds applied. Suspended drafts are hidden. |
| `candidate <experiment-id> --workspace research-example` | Print the exact proposed graph. Use the exact revision when authorizing a specific experiment. |
| `report --workspace research-example` | Print the limited `studio.activity/v1` work log. Save stdout to a private JSON file to open in the builder. Only summary counts, times, revision prefixes and constrained statuses are included. |

The mission stores its immutable company snapshot, experiment definitions, receipt records and work history in the local operator database. This database contains private data in plaintext. Protect the checkout and do not commit, share or publish the database. Only named workspaces can run missions. Moving to a separate checkout creates a different store.

**Optional paid planning** requires both `--allow-model` and the matching `STUDIO_EVE_MODEL` in the operator environment. Each reserved session counts even if it fails. There is an hour between retries and three consecutive failures stop planning. The session count cannot guarantee a monetary ceiling. The author receives the objective, program, aggregate counts, requirements, filtered action names and prior in-scope results. The supervisor never approves drafts, purchases leads or sends messages. Research execution requires the separate permission below.

**Optional repair patches** require `--review-code` in a local Git checkout. For a newly observed, explicitly allowed opening column, the fixed generator writes one adapter, a reproduction and a ticket in a fresh detached worktree. It runs a synthetic check and verifies the patch applies against the base. The private history includes paths. A failed check stops this repair and retries at most three times. Keep the original base to reject a change. No proposed module is loaded into the main app, merged or deployed. The intake reader itself can normalize approved aliases without a patch. General code changes remain outside this mechanism.

### Run assigned research

A standing mission can process companies without one command per company. For a new workspace, add `"specialistSessions": { "daily": 12, "total": 48 }` to the initial mission file if the operator has approved that allowance. Omitting the field disables the queue. Choose limits large enough for both arms. Changing a pinned mission stops the supervisor.

Before enabling provider access, check the company data, provider, permissions, source, and workflow definitions. These commands can incur provider charges. Set `STUDIO_EVE_MODEL` in the host environment to the model in the mission. Keep credentials out of all JSON files.

| Authorization | Behavior |
| --- | --- |
| No flags | Local inspection and outcome checks only. |
| `--allow-model` | Authorize planning within the planning allowance. No automatic specialist calls. |
| `--allow-model --allow-specialists <experiment-id>` | Process only the exact experiment in this workspace. No planning calls. |
| `--allow-model --allow-specialists mission` | Delegate planning and research for current and future validated mission graphs within both allowances. This authorizes new specialist purposes and routes using the pinned provider and approved tools. |

Pass these flags only to `cycle /path/to/mission.json` or `supervise /path/to/mission.json`. A cycle checks the inputs and processes at most one company. The supervisor keeps checking for queued work without needing a file change. It stops on Ctrl+C. No operating-system service starts automatically.

Each reservation binds the workspace, experiment, frozen company record, assigned revision and permitted tools. A specialist can disclose the company name, step purpose, prior output and granted projections of that company's evidence to the configured model. Other companies' notes and source rows stay out of its prompt. Reviewers see the named notes separately from the exact template.

The worker reserves one session per agent on the assigned path before making any calls. The full reservation counts even after a failure. The daily boundary is midnight UTC. A long path can wait while a shorter path fits. Check exposure by arm before interpreting results. After three failures or interruptions in a day, new reservations wait until the following UTC day. Each chain has four minutes to finish. An ambiguous interruption, including an expired lease after a crash, requires investigation and is never automatically replayed. Cancellation cannot recall data already disclosed or guarantee that a provider stopped billing. Session limits cannot guarantee a dollar cap.

**Open a research packet** with `npm run --silent studio -- packets /path/to/mission.json` to list available company IDs. Append a company ID to read its assigned revision, evidence, agent notes and exact draft for manual review. This command checks the mission inputs. Rerun the controller after an input change. The latest check must be within two hours. A hold, prior contact, changed record, closed window, pause or withdrawn result withholds access. Private notes remain in the local plaintext database. Do not share the output.

**Inspect the queue** in the work log by opening a new aggregate report and expanding **Agent research**. Pending counts eligible unprocessed rows with an agent route at the last check. Available counts completed packets still eligible for review at that check. Withheld counts completed packets no longer available. Failed or interrupted jobs retain the original reservation. Use `history --workspace research-example` to investigate job and step events. Reports exclude individual notes. The offline drill executes one three-agent sample per round. All experiment outcomes in the drill are fictional.

### Let Eve plan daily research

[Daily research plan](http://127.0.0.1:4179/agents.html#daily) opens a two-day offline example. To generate the report yourself from this directory, use the following command, then choose **Work log → Open report**.

```sh
npm run --silent studio -- daily-report > /tmp/studio-fictional-day.json
```

The example starts with 100 fictional companies, holds four and assigns 96 to a draft experiment. The scripted director limits day one to one company. After restarting, it reads the previous completion and chooses two on the next UTC day. One from each arm finishes. Three research packets reach manual review. No buyer contact or response is simulated as a result of completing research.

For a new mission, set both the specialist budget and a separate daily planning allowance. For example, these fields allow one daily planning session per UTC day and four across the mission.

```json
{
  "specialistSessions": { "daily": 9, "total": 30 },
  "directorSessions": { "daily": 1, "total": 4 }
}
```

The director is optional. Enabling it makes an accepted daily plan a prerequisite for research. An authorized host must supply `--allow-model --allow-specialists mission --allow-director` on each cycle or supervisor launch, with the same pinned provider. This can incur provider charges and grants mission-wide planning and research. It does not grant board reads, repair, delivery or deployment. A mission without `directorSessions` keeps its existing queue behavior.

Eve reads aggregate load, results by arm, remaining capacity, selected operation names, previous plans and retained lessons through two read tools. It may choose a smaller quality sample, advance in assignment order, favor the arm with lower research coverage or defer research for review. It cannot select individual companies or change assignment. The host calculates conservative capacity from waiting companies and the most expensive currently affordable path. A separate database check enforces the target when a company starts. Failures and interrupted attempts consume their slots. Research completion is separate from contact coverage and conversion.

A validated plan is reused for that experiment and day. The controller can attempt another assessment after an hour if the decision failed and budget remains. Changed inputs, a pause or an expired lease invalidate work in progress. New evidence can withdraw an existing packet. A revoked lesson suspends dependent work. The next experiment receives recent daily counts. Studio shows the seven most recent plans and up to 24 recent changes per plan. The private database retains older records.

### Follow the local work log

To write a private report while running a supervisor on an approved local mission, use the optional flag below. These arguments grant no model, research, network or delivery access.

```sh
npm run --silent studio -- supervise /path/to/mission.json --work-log
```

1. After the first check, use the private `activity.json` path printed by the command. Each invocation gets a new folder under the operator's ignored `evidence` directory.
2. On a supported loopback browser, choose **Work log → Follow local file** and select that file. Grant read access only. **Open report** also opens the same file once on browsers without local file handles.
3. The supervisor writes a validated aggregate after each check and refreshes the file every 30 seconds while running. The browser checks for new versions every two seconds. The heartbeat shows file activity. **Last check** shows when the mission itself was evaluated. A stale file, blocked check, lost access or changed session is called out. Selecting another source or closing the dialog ends polling.
4. **Stop following** leaves the supervisor running. Stop the supervisor with Ctrl+C in its terminal. A clean shutdown writes a final stopped record. A crash leaves the last report, which goes stale after 100 seconds. Restarting requires selecting the new file.

The watch file is a private plaintext aggregate, subject to the same 250,000-byte limit as report imports. Company rows, prompts, drafts, source paths, credentials and raw logs are excluded. Keep it outside version control. The operator refuses to overwrite a removed or replaced file. A reporting error leaves the worker's existing permissions in effect. No browser action can start a mission, change a grant or send a message.

### Automatic specialist recovery

Open [Recovery example](http://127.0.0.1:4179/agents.html#recovery) or run `npm run --silent studio -- recovery-report` from this directory. This drill uses embedded Eve, scripted responses and 160 fictional companies. It runs in memory. Watch a response exceed 2,000 characters, a proposed change pass two paired checks, and two new packets get withdrawn when the failure returns. The other 156 companies need the affected step. No model credentials or external connections are needed.

For a **new delegated mission**, an operator may include `"repairSessions": { "daily": 5, "total": 10 }` alongside `specialistSessions`. Omit `workflow` for this mode. A fixed canvas mission preserves its exact instructions and rejects this setting. With a repair allowance, a failed step isolates matching paths in the current experiment. Other routes can continue within the existing limits. Even a shared first step on two branches has one case. A failed or interrupted company never runs again automatically.

**Provider access can incur charges.** Only after explicit authorization, the host can supply `--allow-model --allow-specialists mission --allow-repair` to `cycle` or `supervise` with the matching provider. A grant for one experiment cannot run a repair. Removing the repair grant prevents both testing and use of a changed rule. Research sessions, planning sessions and repair sessions have independent limits.

1. Eve receives the fault category, response requirements and previous cases for the same mission and specialist sequence. The diagnosis receives no prospect text or failed reply. Tool and runtime failures require investigation.
2. For a blank or oversized reply, Eve can decline or choose a shorter reply (600 characters) or one fact (300 characters). Only these fixed instructions can be applied. The model, purpose, evidence access, assignments, copy and review requirements stay fixed.
3. The host reserves five sessions before testing. One proposes a rule. Two pairs run the original and revised instructions on the same two fictional records. Each pair must reproduce the fault and then pass the length and tool checks. A correction must use an allowed evidence tool if available. These checks cannot establish that the response is true. A failed, stopped or interrupted test keeps its reservation. The test times out after four minutes and an abandoned lease expires after five.
4. The first new eligible company on that path tests the rule under the research allowance. Only a complete packet activates it. A later failure of the corrected step withdraws every dependent packet from future reads and isolates the path. The host remembers failed rules across experiments. No affected round can establish a winning version.

Use `status --workspace research-example` to inspect the contract, limits, next priorities and up to 40 recent cases. The report separates companies waiting on a broken step from the pending queue. Use `stop-repair <case-id> --workspace research-example` with the ten-character case ID to withdraw the correction and keep the path isolated for that experiment. Pausing the mission cancels in-flight tests. Cancellation cannot recall previously viewed results or provider calls. This permission never authorizes code patches or deployments.

### Let Eve revise one specialist

Open the [step revision example](http://127.0.0.1:4179/agents.html#rewrite) and expand **Inspect instruction change**. It shows the original purpose, the instruction Eve added, the unchanged tools and the output contract. The two earlier packets stay withdrawn. Two new packets are available for review and 154 fictional companies are pending. The example stops at that point.

Run `npm run --silent studio -- rewrite-report` here to reproduce the aggregate snapshot. Run `npm run --silent studio -- rewrite-example` for its matching fictional before and after graphs. Both commands use scripted model responses, an in-memory workspace, the actual operator and embedded Eve tools.

**Permission and limits.** A new delegated mission can set `"rewriteSessions": { "daily": 5, "total": 10 }` alongside the research and recovery allowances. The default is off. The host must explicitly authorize `--allow-model --allow-specialists mission --allow-repair --allow-rewrite` with the approved provider on each cycle or supervisor launch. This can cost money. Omitting the edit permission also stops future use of a previously accepted edit. A fixed canvas mission cannot authorize rewrites.

1. After a response rule fails a comparison or an empty or oversized reply recurs, Eve can propose one additive instruction for the specialist. It sees the purpose, output name, dated evidence tools, redacted case and up to five previous edits for that mission and step sequence. It receives no company record or failed response in this authoring session. Only a tool already available on that step can be required. An initial tool or runtime failure stays isolated.
2. The host reserves five edit sessions before work starts. The author uses one. Two pairs of synthetic control and revised sessions use the same model, evidence and prior handoff. The control must reproduce the failure twice. A revised answer must use the chosen tool and return a finding with the exact verified owner or role, source and observation time. The host checks those fields independently. Human review is still needed to assess the finding.
3. A verified change runs on the next eligible company, under the research allowance. A full packet activates it for that specialist sequence in the same experiment. Failure of the revised step withdraws the dependent packets. The old correction stays withdrawn. Stopping a prerequisite, an expired lease or a pause during testing prevents adoption. Rejected edits cannot be repeated verbatim on the same scope in later rounds. Each case permits one revision attempt and an affected experiment cannot establish a winner.

**Inspect a private edit.** Use `npm run --silent studio -- inspect-edit <case-id> --workspace research-example` with the ten characters in the work log. This prints the before and after graphs for the arm where the revision was proposed. Protect this file like other private mission material. To compare it in Studio, open a matching aggregate report, expand **Inspect instruction change**, then choose **Open private edit**. The browser compares case status, revision identifiers, the graph and the single allowed change. These consistency checks cannot authenticate the publisher. Switching reports clears the details. Keep both files outside the public repository.

For a specific company, `packets` includes the actual revised graph for its arm and all applied edits. The original observation timestamp remains attached when a board refresh verifies the same source again. A changed owner, source or hold can withhold that result. `stop-repair <case-id> --workspace research-example` stops both layers for that experiment. Inspection and stopping never contact a provider. The change applies to a local graph instruction while the operator runs. Generated text is never evaluated as application code. Source patches still require separate review.

### How the next experiment is chosen

The controller reserves a timed lease, verifies the graph and stores its assignment, normalized snapshot and trial pointer in one SQLite transaction. It checks source changes again at registration. Assigned IDs cannot re-enter subsequent mission cohorts. Each arm needs at least 30 companies. A proposed change must preserve the entire eligible population, all required gates, the draft-only review boundary and the configured tool limits.

At the fixed close, an observed winner can become the next control only when both arms have at least 80% recorded contact coverage. The controller keeps the original control after an inconclusive result with adequate coverage and zero recorded harms. It preserves the uncertainty in the next model context. Otherwise it pauses for investigation. It never treats a simulation as an observed sale. A changed prior result revokes the lesson, restores that experiment’s control as the baseline and suspends dependent drafts. Inspect and resolve the evidence before proceeding. The current controller does not automatically resume a revoked sequence.

### Compare two audiences

Open [Compare audiences](http://127.0.0.1:4179/agents.html#audiences) or run `npm run --silent studio -- audiences-report` in this directory. The offline example uses two independent cohorts and a scripted planner. In round one, proposal B led overall but the original workflow produced more qualified conversations per assignment among the other eligible companies. Studio kept A. In round two, Eve changed the weaker path from checking company context to checking the hiring owner and role evidence. The second window is still open in the example. Results and contact events are fictional.

For a **new delegated mission**, add these fields to the [operating instructions](#inputs-and-authority) before the first cycle. Set the limits to the intended allowance. This example allows 20 complete three-step paths a day, assuming no interruptions or other reservations. It does not authorize spending. Model access and specialist work still require their separate grants.

```json
{
  "audienceTest": { "segments": ["Developer tools", "Infrastructure"] },
  "specialistSessions": { "daily": 60, "total": 1200 }
}
```

- **Focus** contains eligible companies whose saved `segment` exactly matches one of the listed values. **Other eligible** contains the rest. Use one to twenty distinct nonempty labels. The checked snapshot determines membership for that experiment. Changing the source cannot reassign a company. Changing its segment suspends its draft. Suppression and prior contact still take precedence.
- Leave out `workflow`. A fixed canvas chain cannot be replaced with a split. Grant both `role_source` and `team_owner` and allow enough specialist sessions for a full path. Role and team research run first. Eve proposes one third specialist per audience with its own purpose, tool grants and named result. Both paths end with a draft template and mandatory human review. Agent notes accompany the draft. A proposed tool grant does not prove the agent used the tool. Use `packets` to inspect the actual chain for a completed company.
- The planner receives the two audience sizes, earlier counts, recent hypotheses and its last pair of unrendered proposals. The private split labels are removed from the planner's baseline. Avoid putting confidential values in the objective or instructions. The private workflow contains the segment rule. An authorized specialist with `company_profile` can read its company's segment. The aggregate Studio report excludes labels, company rows, templates and prompts.
- The host requires 60 eligible companies in each audience before planning. Assignment uses the same experiment ID across the entire cohort. If any of the four audience-by-arm groups has fewer than 30 assignments, registration stops until the pool changes. At close each group needs at least 80% confirmed contact coverage. Higher harm or lower qualification in either audience prevents automatic reuse of an overall lead. These checks can veto a winner but cannot declare a subgroup winner.
- A reversal with sufficient contact coverage and no harms retains the original control for a fresh experiment. When B led overall, its next proposal must change the purpose or tool set of the weaker specialist. Both audiences need new templates. The result measures the whole proposal. It cannot establish whether a particular step or template caused a change. Any late correction that changes the retained decision or counts suspends dependent work.

Use **Work log → Compare audiences** for the example, or **Open report** for a private aggregate. Select a round, inspect **Contact coverage and harms**, then compare the two specialists’ tools. The linear editor cannot import a branched mission as an editable chain.

## Discover hiring signals

Open [Source example](http://127.0.0.1:4179/agents.html#sources) or run `npm run --silent studio -- discovery-report`. This offline drill feeds 1,200 fictional employers through the board parsers, qualification checks, experiment planner and research queue. The three scripted agents work on one eligible company. Only counts and the limited work log enter the example report. The exact [fixture and command](discovery-drill.ts) show how to assemble the files.

### Start with files

Use a new named workspace and the mission fields above. Keep `source` and `observations.json`. Add the following `discovery` field at the top level of the mission. Choose stable IDs and register each employer and board once. Title phrases match whole words in priority order.

```json
{
  "discovery": {
    "input": {"mode": "snapshots"},
    "titles": ["forward deployed engineer", "deployment engineer"],
    "targets": [{
      "id": "firm-0", "company": "Sample Systems", "segment": "Early team",
      "boards": [{"provider": "greenhouse", "board": "fictional-0"}]
    }]
  }
}
```

Replace `signals.json` with these two files in the mission directory. Use fresh UTC observation times. This example records an empty board on the indicated date.

```json
{
  "format": "studio.boards/v1",
  "boards": [{
    "provider": "greenhouse", "board": "fictional-0",
    "at": "2026-01-02T00:00:00Z", "data": {"jobs": []}
  }]
}
```

Save that as **board-snapshots.json**. Each `data` value holds the original JSON response from the [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html) or [Ashby Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api). Supply content for Greenhouse jobs. The operator skips prospect posts and unlisted Ashby roles, collapses identical listings on a board and rejects inconsistent or incomplete responses. An unavailable board leaves that employer unresolved. An empty board means the read succeeded.

Start **hiring-evidence.json** with `{"format":"studio.hiring-evidence/v1","accounts":[]}`. This is enough to inspect the postings. A job title alone cannot qualify a person.

```sh
npm run --silent studio -- sources /path/to/mission.json
npm run --silent studio -- cycle /path/to/mission.json
npm run --silent studio -- leads /path/to/mission.json
npm run --silent studio -- leads /path/to/mission.json firm-0
```

**Sources** prints registry counts, filters, limits and the mission fingerprint. **Cycle** saves current decisions. **Leads** shows the private company sheet with the first stop and next action. Supply one ID to see matching postings, their evidence and recent decision history. Save a fresh aggregate `report` to view the results in **Work log**. Keep the sheet, source files, local database and raw results private.

### Document a person and a role

In [the evidence schema](discovery.ts), each account uses the registry `id`. Attach dated `suppression` and `supplier` checks with `status` of `clear` or `blocked`, an HTTPS `source` and a UTC `at`. Each entry in `reviews` uses the exact `posting` fingerprint from **Leads** and a UTC `checkedAt`. A content change requires a new review.

- Record UK eligibility in `uk` (`yes`, `no` or `unknown`) when the board location needs clarification. Provide an exact 24–700 character passage about building customer software in `customerCodeQuote`, plus the hiring `team` and named `owner`.
- Supply dated `proof` entries with `publisher`, `source` and `at`. At least two current entries need distinct publisher IDs and hosts. Reviewers must confirm that these sources actually establish responsibility. The operator checks structure and dates and never opens evidence links.
- A dated `route` has the same `source` and `at` fields, `recipient` equal to the owner, `kind` of `email` or `linkedin`, and boolean `permitted` and `direct` fields. Both must be true. Record `conflict` as `cleared` only after resolving contradictions. Contact permission never authorizes delivery through Studio.

A company contributes at most one candidate to a round. The operator prefers the best-supported match, then the title order, then the stable posting fingerprint. It rechecks source freshness and the assigned role, owner and route before exposing an existing packet. An outage withholds the result until the same evidence is valid again. A saved suppression survives a refresh.

### Match a person to a posting

Open [People](http://127.0.0.1:4179/agents.html#people) to inspect four fictional matches. Expand each source and **Read the full posting**. Check who owns the team, whether the evidence agrees, and whether the route is permitted. Select the exact passage about writing production software with customers. **Use selected text** replaces the suggestion. A reviewer can confirm and approve the match, decline it, or leave it pending. **Download decisions** includes only explicit choices. The example file cannot update a local mission.

For a **new** discovery mission, add `"people": "directory"` inside `discovery`. Use the registry, snapshots and operator inputs above. Keep the dated suppression and supplier checks in **hiring-evidence.json**. Leave `reviews` absent for postings you want to review through People. A manual review of the same posting takes precedence, even if incomplete.

Place **people.json** beside the mission, outside Git. This small [directory](people.ts) illustrates the format with fictional references and historical dates. Supply your own verified data and actual UTC check times. Studio never looks up the person, opens evidence links or guesses an address.

```json
{
  "format": "studio.people/v1",
  "people": [{
    "id": "owner-0",
    "companyId": "firm-0",
    "team": "Deployment",
    "name": "Morgan Vale",
    "responsibility": "confirmed",
    "checkedAt": "2026-01-02T00:00:00Z",
    "proof": [
      {"publisher":"employer","source":"https://team.example.invalid/0","at":"2026-01-02T00:00:00Z"},
      {"publisher":"association","source":"https://profiles.example.invalid/0","at":"2026-01-02T00:00:00Z"}
    ],
    "route": {
      "recipient":"Morgan Vale", "kind":"linkedin", "direct":true, "permitted":true,
      "source":"https://directory.example.invalid/0", "at":"2026-01-02T00:00:00Z"
    }
  }]
}
```

Each ID must be unique. Use `unresolved` or `withdrawn` for responsibility when appropriate. Each selected opening must pass the earlier company checks, including holds, location and freshness. Studio looks for exactly one entry for the employer and hiring team. It checks two distinct publisher IDs and hosts, fresh dates within `maxAgeHours`, and a permitted direct route for the same named recipient. A person still needs to confirm that these references prove responsibility. The work log counts companies with missing or competing owners, expired or insufficient proof, and restricted routes. Inspect the private `leads` record for a particular company.

Run these commands from `integrations/eve`. Replace the paths with a private local folder. After the first two commands, open **Open sheet** in People on localhost, review the matches, and save the downloaded decisions in that folder.

```sh
umask 077
npm run --silent studio -- cycle /path/to/mission.json
npm run --silent studio -- review-roles /path/to/mission.json > /path/to/roles.json
```

```sh
npm run --silent studio -- apply-roles /path/to/mission.json /path/to/people-decisions.json
npm run --silent studio -- cycle /path/to/mission.json
npm run --silent studio -- leads /path/to/mission.json firm-0
```

The browser keeps private rows in memory only. Protect the downloaded files. A sheet contains up to 100 current matches. Each approval needs a verbatim 24–700 character passage. The operator checks the exact posting, person, displayed sources, clearance and route again. A stale choice rejects the batch. Reopen a fresh export after a successful cycle. Replaying an identical decision is safe. A decline persists for that posting and person. Changing the evidence can require new approval. Repeat the export for the next batch.

The private SQLite store retains decisions and company history. The work log gets totals only. An active **supervise** process detects new decisions on its next poll and rechecks the records. Without supervision, run **cycle** explicitly. Experiment size, model access, specialist grants, holds and review of the exact draft still apply. A role decision never authorizes outreach.

### Optional public board reads

Only after approval, configure a new mission with a reviewed employer registry and an input such as `{"mode":"public","refreshHours":3,"daily":5,"total":50}`. This mode uses a SQLite cache in place of **board-snapshots.json**. Keep the other files. Review the exact mission and the fingerprint from **Sources**. To authorize those reads for one invocation, append `--allow-boards <fingerprint>` to **cycle** or **supervise**. Without the grant the operator can inspect cached results only. A changed mission invalidates the grant.

Requests are read-only, use fixed provider hosts, reject redirects and count against daily UTC and lifetime limits before dispatch. A cycle attempts up to three due boards. Supervision can continue in batches while the process stays open. A failed refresh invalidates the previous reading. Planning and specialist permissions remain separate. This integration monitors known employers. Finding new employers, independently verifying people and running a scheduled service still require additional work. The local checks use intercepted responses and provide no live provider evidence.

## Review a software repair

Open [Software repair](http://127.0.0.1:4179/agents.html#factory) or use **Work log → Source example → See software repair**. To generate the same example from this directory, run the following command and open the JSON report in Work log.

```sh
npm run --silent studio -- factory-report > /tmp/studio-fictional-repair.json
```

The offline example runs two checks one hour apart on a fictional clock with scripted model responses. An employer search for C++ Engineer also matched C# Engineer. Studio held 12 ambiguous postings. Each affected company had another valid opening, so 84 companies entered the draft experiment. No delivery or outside service is involved. The rehearsal can replay the original policy after a fix.

### What the worker can change

1. Discovery always compares whole-word title matches with an independent Unicode check. A disputed posting cannot qualify a company. The other evidence and suppression checks still apply.
2. A new discovery mission can set `"factorySessions": {"daily": 1, "total": 3}`. After two affected checks at least an hour apart the operator can open a case. Retrying the same check does not create a second observation. No coding session starts without the explicit `--allow-factory --review-code --allow-model` flags on an authorized `cycle` or `supervise` command and a matching provider model. These flags can also authorize paid planning and isolated adapter review. A grant for a single experiment cannot authorize software changes. Granting maintenance does not authorize board requests, research, publishing or contact.
3. One reservation covers the author session. There are at most three reservations per case, at least one hour apart, under the workspace daily UTC and lifetime limits. A session may test up to three new sequences of normalization, lowercasing, punctuation filtering, space collapsing and trimming. Eve receives the pure function, fixed requirements, earlier attempts, fictional examples and selected log timestamps and action names. It has no shell or general file tool. A paused mission, stale input, expired lease, interrupted session or failed verification cannot advance a patch. Interrupted reservations remain charged.
4. The host generates TypeScript, a ticket and an independent test in a detached Git worktree. It checks that the original fails and the candidate passes all 86 cases, then checks forward and reverse patch application. The checkout stays untouched. Only the operator may merge. The operator should inspect the exact base and diff and run the broader discovery tests before accepting any change.

### Inspect or withdraw a case

Use the ten hexadecimal characters following `OS-034-` on the repair card. Replace the placeholders with your own local identifiers. Inspection and stopping do not call a model.

```sh
npm run --silent studio -- inspect-patch <case-id> --workspace <workspace-id>
npm run --silent studio -- stop-patch <case-id> --workspace <workspace-id>
```

The first command verifies the current base, detached diff and patch digest before revealing local paths. Save the reviewed patch privately before temporary file cleanup. The second command permanently stops that case and disables its review. Neither changes a merged file or recalls a copy. The SQLite ledger retains attempts across restarts. The browser displays a point-in-time report and cannot grant permissions. The fictional report comes from a disposable workspace and has no live case to stop.

## Optional adapter for an existing Eve project


This optional adapter lets an Eve agent turn a brief into a proposed Studio pipeline. The agent selects a definition from the catalog and adjusts its typed fields. Studio’s shared simulator checks the result against fictional records. The two proposal tools return data in the conversation. They have no access to Studio’s saved state or activation controls.

## Add to an existing Eve project

Use a dedicated agent with Zod 4. Place the following files relative to the Eve project root.

- Copy `studio_catalog.ts` and `studio_preview.ts` into `agent/tools/`. Keep the filenames so Eve discovers the expected tool names.
- Copy `pipeline.md` into `agent/instructions/`.
- Include this revision’s `app/preview/pipeline/tools.ts` and its local dependencies at the same paths under the project root. Both imports resolve from `agent/tools/`. Use the same revision in Studio so rule IDs and validation agree.

Set `defaultTools: false` in the agent’s existing `defineAgent` configuration and expose only the Studio tools you need. Omit extra connections, shell tools and subagents. The adapter makes no network requests. The host agent’s own model, billing and session retention still apply. Use fictional briefs only.

## Example brief

> Use a starter pipeline to identify eligible hiring accounts. Explain why records stop at each stage. Test a renamed source field and show a repair using the same fictional cohort.

Review the tool’s `pipelineJSON` in **Funnel → Pipeline file**. Import the definition alone, inspect the simulated counts and monitoring status, then decide whether to activate the revision. Only the operator can apply it in the preview. No live sources, deployment or messaging are included.

## Optional scheduled fixture check

Use a single local Node 24 host with a persistent working directory. Keep `evidence/` out of source control. Add these files to the project described above.

| File | Destination |
| --- | --- |
| `monitor.ts`, `journal.ts` and `sandbox.ts` | `integrations/eve/` |
| `studio_monitor.ts` and `studio_sandbox.ts` | `agent/tools/` |
| `studio_watch.ts` | `agent/schedules/` |

When installed and running under `eve start`, the handler runs once an hour at minute zero UTC. It checks the hiring fixture with a renamed field and the support fixture with its original field. The handler makes no model calls or outbound requests. No schedule runs in the browser. In `eve dev` the schedule needs a manual trigger. See [Eve schedules](https://eve.dev/docs/schedules).

The sandbox keeps its own private pipeline definition in `evidence/eve-sandbox.sqlite3`. It limits automatic edits to a registered field mapping. Each check compares the same record IDs and every stop reason with a healthy control. Later ticks reuse the scoped mapping only after retesting it. A new baseline creates a fresh scope. Retries in the same UTC hour return the original receipt. Inspect current state with the history action. A rollback restores the original definition and suspends automatic corrections for that scope. The operator must review a new baseline before resuming it.

Use `studio_sandbox` with source, scenario and action. The actions are `history`, `check` and `rollback`. History returns a daily plan and the most recent 24 cycles. Each receipt records time, tool or schedule as the cause, scenario, before and after programs, counts, any lesson reused, and the next action. This is a synthetic regression check. It cannot establish whether a campaign works.

For diagnosis without changing even the sandbox program, `studio_monitor` records checked proposals and deduplicates lessons in `evidence/eve-monitor.sqlite3`. Its history action returns the most recent ten runs and lessons. The preview keeps a separate browser log. No tool writes live records, edits application source, deploys or sends messages.

For local verification in a checkout with Eve 1.27.0, Zod 4 and tsx available, run `npx tsx integrations/eve/monitor.test.ts`. The tests use isolated temporary directories and no provider credentials.
