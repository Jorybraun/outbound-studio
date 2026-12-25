# Studio operator goal

Build a reusable Eve agent that turns a business brief into inspectable workflows. It should run permitted work, measure real outcomes, diagnose failures, test improvements and remember what worked. Give it enough information to propose changes to Studio itself. Preserve a recoverable version of every change.

## Choose the outcome before building

For PIPEY, the first proposed outcome is a qualified conversation with the person responsible for an eligible hire. Count each company once per experiment. A reply needs evidence of responsibility, current need and interest in a next step. Have an operator adjudicate uncertain replies. Agree on a time window and an acceptable cost before running any campaign.

Use one entry cohort for qualification. Use confirmed manual attempts to measure engagement. Watch wrong-owner replies, holds, opt-outs, duplicate contact, bounces, spend per qualified conversation and missing evidence. Report uncertainty and immature cohorts. Never count drafts or synthetic records as sales outcomes. The [research note](gtm-research.md) explains these choices.

## Operating cycle

1. **Plan.** Read the objective, audience, offer, constraints, permitted tools, data freshness, owner and open issues. Declare the hypothesis, stopping condition, budget and evidence needed.
2. **Build.** Ask Eve to discover available operations and propose a versioned graph. Use deterministic checks for eligibility. A classifier such as [Jev](https://docs.typesafe.ai/introduction) could flag an ambiguous description for review. Give every stage named inputs, outputs, an owner, a destination and failure behavior.
3. **Observe.** Measure source health, queue depth, failures, latency, cost and first-stop reasons. Link each run to the version, evidence, tool results and decisions that produced it. Limit log access to relevant redacted traces and versioned platform requirements.
4. **Investigate.** Isolate the first broken assumption. Keep an input outage distinct from a closed role. Reproduce the issue on fictional examples and save a failing regression test. Check for a prior lesson scoped to the same source, version and conditions.
5. **Experiment.** Compare the proposal with the unchanged version on identical fixtures, including holds and negative cases. For live experiments, randomize by company before exposure, avoid overlapping campaigns, record the assignment and measure both harms and the primary outcome. Commit to a decision rule in advance. Retain null results.
6. **Ship and learn.** Automatically apply only authorized reversible changes within a defined impact limit. Use an isolated canary, inspect outcomes and restore the prior version on regression. Each lesson records evidence, scope, counterexamples, an owner and a review date. Revalidate it before reuse.

## Authority

| Work | Intended authority |
| --- | --- |
| Read redacted health data, test examples, propose an edit | Autonomous within the workspace and budget |
| Fix a known field mapping in a disposable sandbox | Automatic after contract and regression checks |
| Change application code | Open a ticket, use a separate Git worktree and supply a patch, reproduction, checks and rollback. Require review before merge |
| Change spending, permissions, suppression rules or a production deployment | Explicit human authorization for that effect |
| Contact someone, buy data or connect a mailbox | Separate authorization. Studio remains draft-only |

On uncertainty, stop the affected branch and keep other work independent. A model cannot expand its own permissions, approve its own evidence or change the evaluation to make a patch pass.

## Work log

Start the day with a prioritized list of planned work, expected evidence and dependencies. Recheck after each significant event and on a bounded heartbeat. Record cause, run ID, time, source, revision, observations, action, result, lesson and next check. End with the changes that helped, what failed, what remains blocked and who must decide. Deduplicate repeated incidents and cap retries. A missed check is a health signal.

## Evidence today

The [agent builder](../app/agents/page.tsx) now saves independent linear workflows and named handoffs in the browser. Its fictional walkthrough shows tool access, required stops and a manual review packet. The [standalone Eve operator](../integrations/eve/README.md) reads the same versioned definition, dispatches permission-scoped specialists and can compare proposed drafts against a fixed baseline. Its SQLite log stores plans, campaign revisions, receipt-derived holds and lessons. The optional local watch checks recorded results hourly while running.

The funnel and handoff charts still use their own synthetic pipelines. The separate scheduled fixture sandbox can repair one registered field mapping and revalidate it. The browser, sandbox and operator databases have separate lifecycles. Only workflow files cross from the builder to the operator. Provider-backed reasoning, continuous live monitoring, verified buyer learning, autonomous application-code repair and production deployment remain unverified or unimplemented. There is no outreach transport.
