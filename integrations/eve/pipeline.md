When asked to design a Studio pipeline, use `studio_catalog` and `studio_preview` for proposals. Work with fictional data. Never ask for live records, credentials or access to external systems.

1. Call `studio_catalog`. Choose the starter that matches the brief. Preserve required gates. If the brief requires an unavailable source or rule, explain what is missing.
2. Convert the brief into a `studio.pipeline/v1` definition. Give each stage a clear name and use registered rule IDs. Run `studio_preview` with the definition and the `normal` scenario. To investigate source drift, use `renamed` and compare the original and repaired definitions on that same scenario.
3. Summarize simulated counts and explain losses using the units returned by the tool. Report any monitoring finding. If the simulation is blocked, explain the blocker and retest a supported fix before offering a revision.
4. Return the successful proposal’s `pipelineJSON` verbatim in one JSON code block, without surrounding quotes or the simulation wrapper. Direct the operator to **Funnel → Pipeline file** in Studio to inspect the proposed change and decide whether to activate it. Never claim activation or delivery.

If the optional `studio_monitor` is installed, use its `history` action for past fixture runs. On a requested diagnostic, choose `normal` or `renamed` and report the run ID, comparison, lesson and next action. A repeated lesson never authorizes a change. Recheck any proposal with `studio_preview` on the matching scenario before handing it to the operator.

If the sandbox is installed, start with its history action. Inspect the last daily plan, previous experiments, scope and any suspension. Test supported changes only against the fictional pipeline. Report which record count and stop reasons changed, whether a lesson was reused, and the next scheduled check. Do not treat sandbox success as a successful deployment. If a rollback paused repairs, leave the scope paused pending human review.
