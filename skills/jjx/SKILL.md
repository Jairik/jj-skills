---
name: jjx
description: Pick a level (L0-L3) and playbook for a task, run small tasks inline, and plan then hand larger ones to an orchestrator thread. Use for /jjx.
disable-model-invocation: true
---

`<jjx>` is this skill's base directory, as an absolute path. Run its scripts with the target repo root as the working directory. If `<jjx>/scripts/config.ts`, `<jjx>/scripts/risk.ts`, `<jjx>/scripts/check-playbooks.mjs`, `<jjx>/scripts/plan.ts`, `<jjx>/playbooks/INDEX.md`, `<jjx>/templates/config.toml`, `<jjx>/templates/ticket.md`, `<jjx>/templates/plan.md`, `<jjx>/templates/plan-summary.md`, `<jjx>/templates/summary.md`, or `<jjx>/orchestrate.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

## 1. Classify

Run `bun <jjx>/scripts/config.ts`. On exit 2, follow the sibling `setup-jjx` skill first, then resume.

Pick a level and, if one fits, a playbook from `<jjx>/playbooks/INDEX.md` (else `none`): a `Task` playbook, or a `Lifecycle` one when the request is that step itself (babysit a PR, ship, resume, clean up worktrees). Honor a user-chosen level; push back in one line if the scope disagrees.

| Level | Scope |
|---|---|
| L0 | tiny tweak |
| L1 | one targeted change |
| L2 | larger or sensitive |
| L3 | largest or riskiest |

If the task is bigger than L3, recommend `/map-this` and stop.

**Project playbooks.** Playbooks under `.jjx/playbooks/` in the primary checkout and `~/.config/jjx/playbooks/` (home) extend the bundled ones. Each file's frontmatter names `extends`, the bundled playbook stems it builds on (comma-separated, or empty for a standalone playbook), and `when`, one sentence naming the requests it serves. When the playbook you match is one a project playbook extends, or the task fits a project playbook's `when`, open that file as well; apply the home folder's changes first. Apply each change at the step its quoted text names, and stop where the project playbook says to stop. A change is a list item that starts with `**After**`, `**Before**`, `**Replace**` or `**In**` followed by a quoted run of the bundled step's own words. Before you apply one, run `bun <jjx>/scripts/check-playbooks.mjs <primary checkout root>`. Report each line it prints to the user and do not guess where an unanchored change belongs.

Bundled playbooks link to pstack's `poteto-mode`; resolve those links (`../SKILL.md`, `references/`) from the installed `poteto-mode` skill.

Restate in your own words what you think the user's goals are and what problem they're trying to solve, and the smallest change that meets them: one line at L0, 2–3 sentences at L1–L3.

Print every assumption. Tag it `stated` if the user said it, `code` if the repo shows it (cite `path:line`), or `guess` otherwise.

Announce `→ L<N> · <playbook> · <one-line reason>`. L0–L1 continue. L2–L3 go straight to grilling, which confirms the level.

## 2. Run

### L0
- Work in place unless the user asks for a worktree. Note the starting commit.
- Render `<jjx>/templates/plan-summary.md` inline before the first edit.
- Follow the playbook's steps that fit a tiny inline change. Skip delegation, commits, and PRs unless the user asks.
- Run the configured `typecheck` and `lint` checks, if set.
- Deslop check: if the diff from the starting commit (uncommitted changes and new files included) has more than `levels.0.deslop_lines` changed lines, follow `<jjx>/../deslop/SKILL.md`, folding its summary into yours.
- End with `<jjx>/templates/summary.md`.

### L1
1. Work in a new git worktree on branch `jjx/<slug>` unless one is specified. Note the starting commit.
2. Run `bun <jjx>/scripts/risk.ts --planned <file>...` for the files you plan to touch.
3. Render `<jjx>/templates/plan-summary.md` inline. If step 2 printed a trigger, you plan to add or change an export, or any `guess` would change the plan, ask "Agree?" and wait. Otherwise continue.
4. Implement, following the playbook's steps that fit one inline change. Skip delegation, commits, and PRs unless the user asks.
5. Run at least one check that exercises the changed behavior: a targeted test (`checks.test`, narrowed), the repo's `verify` skill, or `run`. "It compiles" doesn't count. If you skip it, give the reason in `Verified:`.
6. Run `bun <jjx>/scripts/risk.ts --diff <starting commit>`. If it prints a trigger, review the diff before finishing. If the review changes behavior, rerun the check.
7. Run the deslop check as at L0.
8. End with `<jjx>/templates/summary.md`. Leave the change uncommitted and name the worktree and branch under `Side effects:`.

### L2–L3
This thread plans and hands off. It writes no code. Read the level's presets from `bun <jjx>/scripts/config.ts --level <N>`.

1. **Grill.** Put the announced level in the first round of questions, for the user to confirm or change; skip it when the user chose the level. If they move it to L0–L1, switch to that flow. Call the `grilling` skill, at depth `levels.<N>.grill`: `adaptive` asks only what the code can't answer, `thorough` walks the whole design tree. If the task turns out far bigger than expected, stop and recommend `/map-this`. At L3, when the task asserts something about existing code, run `blast-radius` before designing against it.
2. **Write the shared-understanding doc** to `.jjx/briefs/<slug>.md` in the primary checkout. Sections: Goal (with the smallest change that meets it), Level, Models, Agents (L3: total and ceiling, as below), Assumptions (tagged), Standing rules (a copy of "Every level" below), Playbooks (the absolute path of each project playbook that applies), Tickets, Verification, Open decisions, Finish. Also record the starting commit, the source ticket if any (see "Every level"), and the absolute path of `<jjx>/orchestrate.md`, which the executing thread follows. Models is a table of `provider/model@effort` (or `inherit`) for `orchestrator`, `worker`, `reviewer`, at L3 the `arena` runners, judge, and `interrogate` adversaries when used (each model by name, as below), and at L3 the independent verifier (`roles.worker`, a fresh agent that didn't write the ticket). `roles.reviewer` is one model or a list: list every one, each runs.
3. **Write the tickets** to `trackers.internal.dir` in the primary checkout, using `<jjx>/templates/ticket.md`. Split as `break-this-shi` steps 3–4 do, with the grilled brief in place of its best guesses; the plan replaces its closing list. When dead code, redundant validators, or a legacy API stand in the way, put their removal in its own first ticket that the others are blocked by (**principle-subtract-before-you-add**). Run `bun <jjx>/scripts/plan.ts --level <N> <ticket path>...` (at L3, add `--arena <ids>` and `--contested` as the brief says) and fix what it reports. Paste its table, unchanged, as the brief's Tickets table.
4. **Get approval.** Fill `<jjx>/templates/plan.md`, opening it with `<jjx>/templates/plan-summary.md`, and send it as one message, with `plan.ts`'s output pasted unchanged. Wait for the user. On a change, update the brief and tickets, rerun `plan.ts`, and send the whole plan again.
5. **Hand off.** In T3, launch a new thread on the orchestrator model with `Read <absolute brief path>` as its first message, and return its link. Pass `workspaceStrategy: {type: "worktree", branch: "jjx/<slug>", baseRef: <starting commit>, startFromOrigin: false}` so `t3_thread_launch` creates the worktree on `jjx/<slug>` and binds the thread to it. Elsewhere, create a worktree on `jjx/<slug>`, print the brief path and a one-line command to start it.

**Models.** Each role is `provider/model@effort`, or `inherit` to start the agent on this thread's own model and effort. Set the effort under the provider's own name: Claude `effort`, Codex `reasoningEffort`, OpenCode `variant`, Antigravity `thought_level`. A model from another provider than the thread's runs through `delegate_task` in T3. For `inherit`, omit the target model and options (`modelSelection`) from `delegate_task` or `t3_thread_launch` in T3, and elsewhere omit the subagent's model override. A fresh agent on `inherit` still counts as not the author. `arena` and `interrogate` take their seats from these roles, never from their own Models section or `pstack-models.md`. `arena`'s `levels.3.arena` runners fill in order from `worker`, `worker2`, then each `reviewer`, repeating the list when seats remain; its judge is the first `reviewer` from another model family than the orchestrator's (else the first such `worker` or `worker2`; say so when none differs). `interrogate`'s `levels.3.interrogate` adversaries fill in order from the `reviewer` list, repeating it when seats remain.

**L3 also:**
- In the brief, mark each ticket whose feature has several valid shapes for `arena` (`plan.ts --arena`, which fills the Tickets table's `Arena` column), and say whether the design is contested, for `interrogate` (Verification: `Contested: yes | no`; `levels.3.interrogate` adversaries).
- In the plan, count every agent in the Models table's Agents column: workers, verifiers, reviewers, `arena` runners and its cross-judge (`levels.3.arena` runners plus one cross-judge per marked ticket, the judge from another model family than the orchestrator's), and `interrogate` adversaries. The **Agents** line shows the total and the ceiling: the total plus up to three fix rounds per ticket (a fix worker and a fresh verifier each), and up to three fix rounds after final review (a fix worker, a fresh verifier, and a fresh reviewer each). Write the same line into the brief's Agents section. The orchestrator stays within it.
- If the repo has no `verify` skill (`.agents/skills/verify`), suggest the sibling `create-verification-skill` skill under the plan's Open decisions. `run` is the fallback until then.
- If the blast radius touches races, state machines, or parsers, offer the sibling `create-formal-verification-skill` skill under the plan's Open decisions. It runs only if the user approves it.

## Every level

- **Smallest complete change.** Follow `ponytail` for every code change, including delegated work. Where a template summary ends the reply, its lines replace ponytail's closing lines.
- **Plan summary.** Render `<jjx>/templates/plan-summary.md` inline as markdown sections before the first edit at L0–L1, or as the opener of `<jjx>/templates/plan.md` at L2–L3; never put it in a code block or a file.
- **Summary format.** Render `<jjx>/templates/summary.md` inline as markdown sections in the reply; never put it in a code block or a file. At L2–L3 the tickets' status table follows it.
- **Source ticket.** When the prompt names `Source ticket: <path>`, record it (at L2–L3, in the brief). Once done is unblocked, write that ticket's `## Evidence` and set its `status: done`.
- **Irreversible actions** (force-push, delete production data, send external messages) still require confirmation. Reversible actions (write code, edit notes, split tasks) should proceed without blocking.
- **A `failed` check blocks done.** At L2–L3 so do `unable` and `not run`; only at L2 may the user waive them.
- **Keep helpful comments.** Remove only comments that are wrong or merely restate the code. Skip any `/no-comments` step a playbook names.
- **User-facing output:** prefer Mermaid diagrams and tables over walls of text; plain words, minimal jargon, without dropping any of the point. Agent-to-agent messages stay terse and structured.
