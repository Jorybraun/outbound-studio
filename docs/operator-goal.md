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

The [mission controller](../integrations/eve/mission.ts) reads a local feed and operator-confirmed events, detects missing checks and uses cohort-level decisions in subsequent designs. The [work log](../app/agents/activity-view.tsx) opens a limited report or a deterministic two-round example. The [repair generator](../integrations/eve/factory.ts) can stage a validated opening-field adapter with its reproduction in a detached review worktree. Only approved aliases can enter the template.

The optional [research queue](../integrations/eve/queue.ts) reserves a company's entire assigned path against a separate daily and lifetime session allowance. The supervisor checks current eligibility, aborts stale work and protects interrupted reservations from automatic repeats. Each completed research packet preserves the agent outputs alongside the exact draft for manual inspection. The work log exposes aggregate progress. The drill uses an offline three-agent sample in each round.

In a delegated mission, [specialist recovery](../integrations/eve/README.md#automatic-specialist-recovery) can isolate one step, reproduce a response failure on two fictional records, and test a stricter instruction under a separate grant. The worker tries a verified rule on the next eligible company. It withdraws dependent packets on regression, retains rejected rules for future experiments and prevents promotion of an affected round. The work log shows the checks, the reason for withdrawal and the number of companies waiting. This tests response length and evidence tool use. Human review still owns accuracy. The local evidence uses scripted model responses.

With a further grant, the [specialist revision operator](../integrations/eve/README.md#let-eve-revise-one-specialist) asks Eve to write a new instruction after a response rule fails. The graph compiler preserves the original purpose and adds that instruction with a required source. The local host tests two pairs of examples and checks exact evidence values, sources and timestamps before trial use. Separate SQLite records keep the old packets withdrawn after the new step starts working. The work log can compare the two definitions from a matching private file. This change does not permit edits to a fixed canvas mission, source code execution or delivery.

The [canvas mission export](../integrations/eve/README.md#use-the-canvas-workflow-for-a-mission) gives the operator a fixed workflow for copy experiments. It preserves the exact agent order and permissions across experiment arms. The offline rehearsal compares templates and checks the named handoffs for one fictional company. The report carries ordered tool IDs and an exact revision. The saved canvas supplies matching labels locally. Fresh exports are inert until the operator starts a command.

The [discovery operator](../integrations/eve/README.md#discover-hiring-signals) can qualify openings from an approved registry of employer boards. It accepts stored responses or separately authorized read-only requests. It keeps the first stop for each employer and the exact posting behind each decision. The source drill uses fictional evidence, intercepted tests and scripted model responses. No live provider checks have been performed.

The [daily director](../integrations/eve/README.md#let-eve-plan-daily-research) can inspect recent operational receipts, research capacity, previous days and retained results. An accepted plan limits new research starts within one day and experiment. The host enforces the limit in the reservation transaction. Upcoming experiment deadlines, evidence expiry and scheduled retries can trigger checks between hourly updates. The operator can [publish a private work log](../integrations/eve/README.md#follow-the-local-work-log) to a chosen browser through a local aggregate file. The offline tests use simulated time and scripted decisions. Continuous paid operation remains unverified.

The [software repair operator](../integrations/eve/README.md#review-a-software-repair) isolates title ambiguity before research. Under separate authorization Eve sees the current pure function, requirements, recent incident actions and previous proposals. It can change a limited set of text transformations. Studio tests the compiled TypeScript on the pinned Git base in an isolated worktree and prepares a reversible patch, ticket and reproduction for human review. The local exercise uses scripted responses and fictional listings. The original checkout remains unchanged.

A [split experiment](../integrations/eve/README.md#compare-two-audiences) lets the planner create a separate specialist and template for each of two audiences. The host supplies the fixed segment rule. It preserves the original company assignments and compares harm, coverage and qualified conversations within both groups before reusing a result. A reversal can keep the original control and require Eve to revise the weaker proposal. The supervisor has exercised three successive rounds and a late correction on a simulated clock with fictional observations. These observations do not establish buyer interest or show which part of a workflow caused a change.

An optional [private directory](../integrations/eve/README.md#match-a-person-to-a-posting) connects a matched opening to one verified hiring owner. A person reviews the evidence and route. The operator rechecks the posting and current permissions before using a decision. The local exercise covers a queue of 1,200 fictional employers, a supervisor picking up a new batch and withdrawing work after a hold. It relies on a supplied directory and scripted responses. It does not establish the accuracy of any real contact.

The original funnel and handoff views remain synthetic. Browser workflows, the fixture sandbox and the operator’s private SQLite database have different lifecycles. There is no live mailbox, open-ended employer search, scheduled service installation or automatic production deployment. The drill exercises control flow with scripted model responses. Provider performance, continuous operation over real days, buyer learning, and autonomous changes beyond the scoped response rules, specialist instructions and review-only adapter and title patches still require separate evidence. No outreach transport is included.
