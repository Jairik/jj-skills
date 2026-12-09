---
name: break-this-shi
description: Split a plan, spec, or conversation into best-guess tracer-bullet tickets in the jjx internal tracker without grilling. Use for /break-this-shi.
disable-model-invocation: true
---

# Break This Shi

Break a plan, spec, or conversation into a set of **tickets**: tracer-bullet vertical slices, each declaring the tickets that **block** it.

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/scripts/config.ts`, `<jjx>/playbooks/INDEX.md`, or `<jjx>/templates/ticket.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

From the repo root, run `bun <jjx>/scripts/config.ts` for `trackers.internal.dir` and the named `checks`. On exit 2, tell the user to run `/setup-jjx` and stop.

## Process

### 1. Gather context

Work from whatever is already in the conversation context. If the user passes a reference (a spec path, an issue number or URL) as an argument, fetch it and read its full body and comments.

### 2. Explore the codebase (optional)

If you have not already explored the codebase, do so to understand the current state of the code. Ticket titles and descriptions should use the project's domain glossary vocabulary, and respect ADRs in the area you're touching.

Look for opportunities to prefactor the code to make the implementation easier. "Make the change easy, then make the easy change."

### 3. Draft vertical slices

Break the work into **tracer bullet** tickets.

<vertical-slice-rules>

- Each slice cuts a narrow but COMPLETE path through every layer (schema, API, UI, tests): vertical, NOT a horizontal slice of one layer
- A completed slice is demoable or verifiable on its own
- Each slice is sized to fit in a single fresh context window
- Any prefactoring should be done first

</vertical-slice-rules>

Give each ticket its **blocking edges**: the other tickets that must complete before it can start. A ticket with no blockers can start immediately.

**Wide refactors are the exception to vertical slicing.** A **wide refactor** is one mechanical change (rename a column, retype a shared symbol) whose **blast radius** fans across the whole codebase, so a single edit breaks thousands of call sites at once and no vertical slice can land green. Don't force it into a tracer bullet; sequence it as **expand–contract**. First expand: add the new form beside the old so nothing breaks. Then migrate the call sites over in batches sized by blast radius (per package, per directory), each batch its own ticket blocked by the expand, keeping CI green batch to batch because the old form still exists. Finally contract: delete the old form once no caller remains, in a ticket blocked by every migrate batch. When even the batches can't stay green alone, keep the sequence but let them share an integration branch that all block a final integrate-and-verify ticket; green is promised only there.

For each ticket, also assign:
- **Level**: L0 tiny tweak, L1 one targeted change, L2 larger or sensitive, L3 largest or riskiest.
- **Playbook**: a `Task` playbook from `<jjx>/playbooks/INDEX.md`, or none.
- **Checks** (≤3, one line each): a configured check by name, `<command> → <expected>`, or `manual`.
- **Assumptions**: tag each `stated` (the user said it), `code` (`path:line`), or `guess` (neither).

Don't quiz the user. Make your best guess on granularity, blocking edges, and scope.

### 4. Write the tickets to the internal tracker

Write one file per ticket under `trackers.internal.dir`, using `<jjx>/templates/ticket.md`. Assign unused `T-NN` ids in dependency order (blockers first) and use them in `blocked_by`. Set `external_issue` when the source was an external issue.

Do NOT close or modify any parent issue.

Avoid specific file paths or code snippets in the ticket body (outside `code (path:line)` assumption tags): they go stale fast. Exception: if a prototype produced a snippet that encodes a decision more precisely than prose can (state machine, reducer, schema, type shape), inline it and note briefly that it came from a prototype. Trim to the decision-rich parts, not a working demo, just the important bits.

Show the written ticket paths and every `guess` assumption.
