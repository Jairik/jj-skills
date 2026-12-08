# <Task>

<!-- Report from /go-crazy, saved to .jjx/reports/<date>-<slug>.md. Read top to bottom; follow the evidence pointers, spot-check.
     Cells stay single-line. Evidence is a pointer (commit SHA, file:line, test output path), never a paragraph.
     Write each line the way you'd tell a teammate what you did: plain words, concrete actions. -->

```text
Goal:         <one line>
Verified:     <check> passed · <check> failed · <check> unable (why) · <check> not run (why)
Blast radius: <files/modules/callers touched>
Side effects: <none | list>
```

## Ticket map

<!-- One node per ticket, an edge for each `blocked_by`. Past 12 nodes, group the done tickets into one node. -->

```mermaid
flowchart LR
  T01["T-01 · <title> · done"]:::done --> T02["T-02 · <title> · stuck"]:::stuck
  T02 --> T03["T-03 · <title> · skipped (blocked by T-02)"]:::skipped
  classDef done fill:#d4edda,stroke:#28a745
  classDef stuck fill:#f8d7da,stroke:#dc3545
  classDef skipped fill:#e2e3e5,stroke:#6c757d
```

## Guesses

<!-- Every `guess` assumption the run went ahead on instead of stopping. Result: what happened to it (held, wrong and changed, open). -->

| Ticket | Guess | Why | Evidence | Result |
|---|---|---|---|---|
| T-01 | <assumption> | <reason in plain words> | <path:line or commit> | <held · changed · open> |

## Verification

<!-- One row per check, as written into each ticket's `## Evidence`: passed | failed | not run | unable. Leave `not run` in rows a stopped run never reached.
     Add rows for the independent verifier's verdict (PASS | PASS+NOTES | FAIL, L3 only), and use `all` for the smoke run
     and each final reviewer (which ran, findings fixed, findings declined with the reason), and for `BLOCKED: independent review`
     when a reviewer couldn't run. -->

| Ticket | Check | Result | Evidence |
|---|---|---|---|
| T-01 | <check> | passed | <output path or short output> |
| all | <smoke run or reviewer> | <passed · failed · unable · not run> | <output path or short output> |

## Stuck and skipped

<!-- Each `stuck` ticket (after three fix rounds) and each `skipped (blocked by T-n)` ticket, with the reason.
     Also list, with Status `done`, each ticket whose work finished with an `unable` or `not run` check (never a `skipped` one), and, with Ticket `all`, each run-level result that isn't `passed` (including `BLOCKED: independent review`): they keep done closed. -->

| Ticket | Status | Reason |
|---|---|---|
| T-02 | stuck | <what was tried, last failure> |
| T-03 | skipped (blocked by T-02) | <why it needs T-02> |
| T-01 | done | <check> <unable · not run>: <why> |
| all | done | <smoke run or reviewer> <failed · unable · not run>: <why> |

## Review the diff

- Branch: `jjx/<slug>`
- Worktree: `<absolute path>`
- Pushed: <yes | no>

```sh
git -C <worktree> diff <starting commit>..HEAD
```
