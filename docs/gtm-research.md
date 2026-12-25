# GTM in a reusable workflow studio

**OS-011 · Studio research**

Use the funnel to answer one operational question. **Which companies can move forward, which stopped, and what evidence would change that decision?** Keep the unit constant until the company reaches a reviewed handoff. Measure sales results separately.

## What Studio has today

In the [local editor](../README.md#first-run) an operator picks one company, inspects the evidence and reviews exact copy. The [handoff](../operations.py) rechecks the owner, channel and holds before producing a draft. There is no sending transport.

The [preview sources](../app/preview/pipeline/sources.ts) contain fictional companies and support tickets. The [simulator](../app/preview/pipeline/tools.ts) applies registered checks in order and attributes each stop to the first failed check. Its counts describe what a definition would do. A simulated approval says nothing about an actual operator decision, customer reply or sale.

## What counts as progress

[Stripe’s go-to-market guide](https://stripe.com/resources/more/what-is-a-go-to-market-strategy-a-quick-gtm-guide-for-startups) connects the target customer and value proposition to channels, pricing and distribution. [GitLab’s account research process](https://handbook.gitlab.com/handbook/marketing/marketing-operations/6sense/) considers account fit, engagement and buying stage separately. For Studio, ask the operator to specify the audience, problem, offer, timing signal, exclusions, channel and desired outcome. A new opening can justify research. Whether the employer wants outside help remains unknown.

[HubSpot](https://knowledge.hubspot.com/records/use-lifecycle-stages) distinguishes qualifying a contact or company from associating it with a deal. [Salesforce](https://www.salesforce.com/sales/analytics/sales-forecasting-vs-pipeline-management/) separates managing opportunities from estimating results. Its [default revenue forecast](https://trailhead.salesforce.com/content/learn/modules/sales-forecasting/configure-sales-forecasting-in-salesforce) uses opportunity amount and close date. Label this first view **Account qualification**. Reserve forecast figures for opportunities with those inputs and a stated forecast period.

## Proposed decisions by stage

The [Systems Lab plates](architecture.md#gtm-blueprint) supply the following hiring-specific rules. They are design choices for this example. Keep them in the hiring definition so a support team can use the same funnel with a different unit and checks.

| Plate | Operator decision | When to stop or return |
| --- | --- | --- |
| 00, 00S, 02 | Identify a new event and check its source, observation time and expected fields. Read account and suppression state separately. | Pause affected records if a field disappears. A failed read leaves the role unknown. A sponsor registration alone shows no current opening. |
| 00F, 03 | Verify that the exact role is open on the employer board, UK or remote UK, and involves production coding with customers. | Hold a stale or conflicting match. A different job at the same company needs fresh evidence. |
| 04 | Map the role to a team. Confirm the responsible manager or recruiter from two current independent sources. | A title alone leaves ownership unresolved. Use a founder only for an early team with no appropriate hiring lead. |
| 05 | Check UK presence, hiring signal, board evidence, named owner, verified direct email or permitted LinkedIn route, non-generic destination, clear suppression, source link and consistent status. | A hold, prior send or agency restriction stops this route. Nine checks passing still requires the role and team evidence above. |
| 00Q, 06P | Prepare one draft packet and show the factual basis, recipient, channel and exact copy for review. | Recheck restrictions at handoff. Changed details require another review. Count the packet once even with two channel variants. |
| 01 | Link a reported outcome to a separately recorded manual send. | Suppress a bounced address, remap a wrong owner, respect opt-outs and wait for a fresh trigger after silence. A positive reply still needs a person to agree the next step. |

Use T1–T5 as filters. T1 is early with a live opening, T2 early with no opening, T3 a larger team with a live opening, T4 adjacent work and T5 LinkedIn-first. Keep T2 in research and verify coding for T4. If assigning one track per company, give T5 precedence and preserve company stage separately. [Plate 05](architecture.md#gtm-blueprint)

## Proposed measurement and ownership

- **Count companies once.** [Amplitude](https://amplitude.com/docs/analytics/charts/funnel-analysis/funnel-analysis-how-amplitude-computes) distinguishes repeated events from a completed path. [Segment](https://www.twilio.com/docs/segment/guides/duplicate-data) uses message IDs for duplicate events. Deduplicate source events first, then group them by stable company ID. Show board coverage, observations and unique companies separately.
- **Explain every loss.** For one entry cohort, pin the definition, source snapshot, filters and [conversion window](https://amplitude.com/docs/analytics/charts/funnel-analysis/funnel-analysis-interpret). At each stage, entrants equal passes plus holds, research, exclusions and waiting. In a fictional cohort of 1,000 companies, 300 passes from 400 entrants means 75% through this stage and 30% of the original cohort. Display an empty denominator as unavailable. Keep pending cases visible until their window closes.
- **Preserve the handoff.** [HubSpot associations](https://knowledge.hubspot.com/records/associate-records) connect records with labeled relationships. Give companies, roles, people and opportunities separate IDs. The source owns the observation. Studio records the decision, reason and revision. An operator owns the next action. Record who accepted it, when and why. [GitLab’s commercial process](https://handbook.gitlab.com/handbook/sales/commercial/comm-sales-opp-stages/) illustrates explicit acceptance after discovery, an agreed next step and a reason when disqualified.
- **Follow outcomes independently.** Track reported attempts, bounces, positive replies, meetings held, accepted opportunities and wins separately. Calculate bounce rate per attempted email. Calculate positive response per distinct contacted account with a completed observation window. Use the [sales team’s acceptance and close events](https://handbook.gitlab.com/handbook/enterprise-data/marketing-analytics/marketing-metrics/) for opportunity outcomes. Without those events, display “Unknown”.
- **Compare revisions before testing offers.** Run both definitions against the same fictional records and list the companies that changed routes. A gain in eligibility proves only that a rule changed. For a separately authorized experiment, assign one offer per company, predefine the success metric, guardrails, sample size and observation period. [Microsoft Research](https://www.microsoft.com/en-us/research/articles/patterns-of-trustworthy-experimentation-pre-experiment-stage/) explains hypothesis, statistical power and assignment units. Treat the plate 01 zero-interest checkpoint after 20 contacts as a prompt to investigate. It cannot establish which offer wins.

## Keep automation bounded

A reusable engine needs an entry unit, source contract, ordered checks, reasons and named outputs. [Segment’s tracking plans](https://www.twilio.com/docs/segment/protocols/tracking-plan/create) illustrate validating event fields against schemas. For a renamed field, compare both mappings against the same input, review the affected records and require explicit activation. Keep the previous definition available for rollback. The [optional Eve tools](../integrations/eve/README.md) propose and simulate revisions. A classifier such as Jev could flag ambiguous work for review. Neither should lift a hold, grant approval or create a sales outcome.
