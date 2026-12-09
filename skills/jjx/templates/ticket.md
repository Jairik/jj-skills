---
id: T-01
level: 1
playbook: feature
status: ready            # ready | in-progress | done | stuck | skipped
blocked_by: []
external_issue: ""       # optional: external tracker ref (I-NN, #N, or URL)
checks:                  # <=3 lines: a configured check name, `<cmd> → <expected>`, or `manual`
  - manual
---

# <id>: <Ticket title>

## What to build

The end-to-end behaviour this ticket makes work, from the user's perspective, not a layer-by-layer implementation list.

## Acceptance criteria

- [ ] Criterion 1
- [ ] Criterion 2

## Assumptions

- `guess`: <assumption>

## Evidence

- `<check>`: passed | failed | not run | unable — <short output or reason>
