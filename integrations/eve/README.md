# Pipeline tools for Eve 1.27.0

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
