# <Task> · L<N>

<!-- The pre-approval plan from /jjx at L2–L3. /go-crazy prints it too, without the closing line.
     Same sections in the same order in every chat. Cells stay on one line. Drop the lines marked L3 at L2.
     Paste the Tickets table and the Ticket flow diagram from `bun <jjx>/scripts/plan.ts` unchanged. -->

<What changes for the user, and why, in one or two sentences.>

**Agents:** <planned> planned · ceiling <n> <!-- L3 -->
**Finish:** <what happens at the end, e.g. one commit per ticket on `jjx/<slug>`, no push>

## Assumptions

| Assumption | Tag | Source |
|---|---|---|
| <assumption> | <stated · code · guess> | <you said · path:line · why> |

## Tickets

<plan.ts table>

## Ticket flow

<plan.ts diagram>

## Verification

- Driver: <the repo's `verify` skill | `run`>
- Smoke run: <what the end-to-end run does>
- Contested: <yes | no> <!-- L3 -->

## Open decisions

- <decision>: <options> <!-- or "none" -->

## Models

| Role | Model | Agents |
|---|---|---|
| orchestrator | `<provider/model@effort>` | 1 |
| worker | `<provider/model@effort>` | <tickets> |
| verifier | `<roles.worker>` | <tickets> <!-- L3 --> |
| reviewer | `<provider/model@effort>` | 1 <!-- one row per reviewer --> |
| explore | `<provider/model@effort>` | as needed |
| arena | `<runners' model>` · judge `<model>` | <runners × tickets> + <judges> <!-- L3, when a ticket is marked --> |
| interrogate | `<provider/model@effort>` | <adversaries> <!-- L3, when contested --> |

Reply **go** to hand off, or say what to change.
