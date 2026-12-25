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
| `monitor.ts` and `journal.ts` | `integrations/eve/` |
| `studio_monitor.ts` | `agent/tools/` |
| `studio_watch.ts` | `agent/schedules/` |

The schedule handler runs the hiring fixture with a deliberately renamed field at 09:00 UTC on weekdays. It calls the simulator directly without a model session or outbound message. The cadence requires a built project running under `eve start`. In `eve dev` a manual POST to `/eve/v1/dev/schedules/studio_watch` triggers one rehearsal. See the installed Eve 1.27 schedule guide in `node_modules/eve/docs/schedules.mdx`.

The comparison checks the same unique records against the broken binding, the proposed field and a healthy control. A proposal changes only the binding. If a record reaches a different stop than the control or bypasses a required check, the proposal is withheld. Even a passing comparison requires operator review. The original definition accompanies the proposal for rollback.

Each completed check records its cause, ID, time, starter revision, result and next action in `evidence/eve-monitor.sqlite3`. A SQLite write transaction keeps the run and lesson together. Repeated findings share one lesson per fixture and revision. The agent can request the ten most recent runs and lessons with `studio_monitor` using `{"source":"hiring","action":"history"}`. Use `normal` or `renamed` as the action to record another check on `hiring` or `support`.

The journal belongs to this installation. The browser preview has a separate log. This schedule rehearses fixture drift, never touches an active definition and provides no evidence of unattended service availability.
