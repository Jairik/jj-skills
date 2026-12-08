---
name: jjx
description: Pick a level (L0-L3) and playbook for a task, run small tasks inline, and prepare a handoff for larger ones.
disable-model-invocation: true
---

`<jjx>` is this skill's base directory, as an absolute path. Run its scripts with the target repo root as the working directory. If `<jjx>/scripts/config.ts`, `<jjx>/scripts/risk.ts`, `<jjx>/scripts/check-playbooks.mjs`, `<jjx>/playbooks/INDEX.md`, `<jjx>/templates/config.toml`, or `<jjx>/templates/summary.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

## 1. Classify

Run `bun <jjx>/scripts/config.ts`. On exit 2, follow the sibling `setup-jjx` skill first, then resume.

Pick a level and, if one fits, a `Task` playbook from `<jjx>/playbooks/INDEX.md` (else `none`). Honor a user-chosen level; push back in one line if the scope disagrees.

| Level | Scope |
|---|---|
| L0 | tiny tweak |
| L1 | one targeted change |
| L2 | larger or sensitive |
| L3 | largest or riskiest |

If the task is bigger than L3, recommend `/map-this` and stop.

**Project playbooks.** Playbooks under `.jjx/playbooks/` in the primary checkout and `~/.config/jjx/playbooks/` (home) extend the bundled ones. Each file's frontmatter names `extends`, the bundled playbook stems it builds on (comma-separated, or empty for a standalone playbook), and `when`, one sentence naming the requests it serves. When the playbook you match is one a project playbook extends, or the task fits a project playbook's `when`, open that file as well; apply the home folder's changes first. Apply each change at the step its quoted text names, and stop where the project playbook says to stop. A change is a list item that starts with `**After**`, `**Before**`, `**Replace**` or `**In**` followed by a quoted run of the bundled step's own words. Before you apply one, run `bun <jjx>/scripts/check-playbooks.mjs <primary checkout root>`. Report each line it prints to the user and do not guess where an unanchored change belongs.

Bundled playbooks link to pstack's `poteto-mode`; resolve those links (`../SKILL.md`, `references/`) from the installed `poteto-mode` skill.

Print every assumption. Tag it `stated` if the user said it, `code` if the repo shows it (cite `path:line`), or `guess` otherwise.

Announce `→ L<N> · <playbook> · <one-line reason>`. L0–L1 continue; L2–L3 wait for the user.

## 2. Run

### L0
- Follow `ponytail`. Work in place unless the user asks for a worktree.
- Run the configured `typecheck` and `lint` checks, if set.
- End with `<jjx>/templates/summary.md`.
- If the diff has more than `levels.0.deslop_lines` changed lines (new files included), follow `<jjx>/../deslop/SKILL.md` afterwards.

### L1
1. Work in a new git worktree on branch `jjx/<slug>` unless one is specified. Note the starting commit.
2. Restate in your own words what you think the user's goals are and what problem they're trying to solve, in 2–3 sentences, followed by the tagged assumptions.
3. Run `bun <jjx>/scripts/risk.ts --planned <file>...` for the files you plan to touch. If it prints a trigger, you plan to add or change an export, or any `guess` would change the plan, ask "Agree?" and wait. Otherwise continue.
4. Implement, following the playbook's steps that fit one inline change. Skip delegation, commits, and PRs unless the user asks.
5. Run at least one check that exercises the changed behavior: a targeted test (`checks.test`, narrowed), the repo's `verify` skill, or `run`. "It compiles" doesn't count. If you skip it, give the reason in `Verified:`.
6. Run `bun <jjx>/scripts/risk.ts --diff <starting commit>`. If it prints a trigger, review the diff before finishing. If the review changes behavior, rerun the check.
7. End with `<jjx>/templates/summary.md`. Leave the change uncommitted and name the worktree and branch under `Side effects:`.

### L2–L3 (handoff only for now)
After the user confirms, write `.jjx/briefs/<slug>.md`: goal, tagged assumptions, open decisions, playbook labels, and the configured orchestrator, worker, and reviewer models. Ask the executing thread to end with `<jjx>/templates/summary.md`. In T3, launch a new thread on the orchestrator model in a worktree, with `Read <absolute brief path>` as its first message, and return its link. Elsewhere, print the brief path and a one-line command to start it.

## Every level

- **Irreversible actions** (force-push, delete production data, send external messages) still require confirmation. Reversible actions (write code, edit notes, split tasks) should proceed without blocking.
- **A `failed` check blocks done.**
- **Keep helpful comments.** Remove only comments that are wrong or merely restate the code. Skip any `/no-comments` step a playbook names.
- **User-facing output:** prefer Mermaid diagrams and tables over walls of text; plain words, minimal jargon, without dropping any of the point. Agent-to-agent messages stay terse and structured.
