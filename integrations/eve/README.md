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

Save a file from **Agents → File → Download**. In these examples, replace `agents.outbound.json` with its path and `C-0009` with an ID from the static check. Keep exports, briefs, observations and other private files outside Git.

```sh
npm run --silent studio -- check agents.outbound.json
npm run --silent studio -- rehearse agents.outbound.json C-0009
```

The first command checks paths, counts first stops and renders eligible templates without running specialists. The second runs a scripted Eve session for each selected step on fictional data. Only the tools granted to that step are available. Each session receives company name, purpose and the previous named result. Dated role evidence, hiring owner and company segment require the corresponding read-only tool. A local hold is rechecked between steps. The final review packet includes separate agent notes and the exact template copy. There is no approval, transport or publishing tool.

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
