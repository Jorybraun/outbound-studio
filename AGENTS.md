# Working on Outbound Studio

Use [TICKETS.md](TICKETS.md) or a linked GitHub issue before changing the application. State the ticket ID, user outcome, owner, write paths and acceptance checks. A proposal alone does not authorize implementation. Keep changes within the chosen ticket and reference its ID in commits and pull requests.

Preserve the local, draft-only workflow and the current canvas unless a ticket explicitly changes the design. A workflow must stop on a hold. A person must review the exact draft before handoff. Do not add a messaging transport or bypass review.

Use fictional fixtures for verification. Cover the user journey, failure and recovery, and report the tested commit. Distinguish local results from live service evidence. Real leads, provider spending, external connections and delivery each require explicit authorization.

This repository is public. Keep operator exports, contact records, runtime databases, credentials, logs, traces, private screenshots and local configuration outside Git. Inspect staged paths and content before publishing. Keep development servers bound to loopback and use one worker.
