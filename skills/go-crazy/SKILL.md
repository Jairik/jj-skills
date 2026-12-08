---
name: go-crazy
description: Run a task autonomously to done with no human checks, in a worktree, then save a report to review. Commits stay local; never pushes unless told. Use for /go-crazy.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. Run its scripts with the target repo root as the working directory. If `<jjx>/scripts/config.ts`, `<jjx>/scripts/risk.ts`, `<jjx>/SKILL.md`, `<jjx>/orchestrate.md`, `<jjx>/playbooks/INDEX.md`, `<jjx>/scripts/plan.ts`, `<jjx>/templates/ticket.md`, `<jjx>/templates/plan.md`, `<jjx>/templates/summary.md`, or `<jjx>/templates/report.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

**You own the exit condition. Define done, then drive to it without stopping.** Done is every ticket `done`, `stuck`, or `skipped`. Do not park reversible work for the human or use `AskUserQuestion`. There is no token budget.

## 1. Set up

1. Run `bun <jjx>/scripts/config.ts`. On exit 2, follow the sibling `setup-jjx` skill first, then resume.
2. Work in a new git worktree on branch `jjx/<slug>` unless one is specified. If the specified worktree has uncommitted changes, start a new worktree from its HEAD instead and say so in the report. Note the starting commit.
3. Follow `## 1. Classify` in `<jjx>/SKILL.md`. A task that picks below L2 runs at L2: that is the floor. When it applies, announce `→ L2` and name the picked level in the reason.

## 2. Plan

Follow steps 1–3 of `### L2–L3` in `<jjx>/SKILL.md`, with these changes:

- In step 1, skip its two sentences about the level, and replace "Call the `grilling` skill, at depth `levels.<N>.grill`" with: ask the user nothing. Answer each question that depth would ask from the code; where the code can't answer, pick the answer and tag it `guess`.
- In step 2, write `Finish` as: commit on `jjx/<slug>`; push only as **Irreversible actions** says.

Skip step 4 ("Get approval") and step 5 ("Hand off"). Print `<jjx>/templates/plan.md`, filled in as step 4 says but without its closing line, then carry on in this thread.

## 3. Run

Follow `<jjx>/orchestrate.md` in this thread, in the worktree, on the brief you wrote. Its opening sentence expects `Read <brief path>`: you already have it. Replace these lines, and nothing else:

| `orchestrate.md` says | Here |
|---|---|
| "if it and a ticket disagree, ask the user" | Follow the brief and log the choice as a `guess`. |
| "After three fix rounds on one ticket, set it `stuck` and ask the user." | Set it `stuck`. Discard its uncommitted changes (its files only) and note what was tried in its `## Evidence`. Set each ticket it blocks, directly or through another, to `skipped` and write `skipped (blocked by T-n)` under its `## Evidence`. Keep running the independent tickets. |
| "If a step needs more, show the new count and ask." | Note the new count in the report and carry on. |
| "`failed` blocks done. So do `unable` and `not run`" and "keep done closed" | A ticket whose work finished ends `done` with its `unable` and `not run` checks in its `## Evidence`; a `failed` check gets fix rounds first and ends the ticket `stuck` when they run out. Run-level results (the smoke run, each final reviewer) go in the report's Verification as `all` rows, which may be `failed`, `unable`, `not run`, or `BLOCKED: independent review`. List anything not `passed` in the report's "Stuck and skipped" section as keeping done closed, and keep going. This replaces the done rule under "Every level" in `<jjx>/SKILL.md`; the run still reports done as closed. |

Commit each finished ticket on `jjx/<slug>`, as the brief's `Finish` says, adding only that ticket's files.

## 4. Report

1. Copy `<jjx>/templates/report.md` to `.jjx/reports/<date>-<slug>.md` in the primary checkout (the parent of `git rev-parse --path-format=absolute --git-common-dir`; `<date>` is today as `YYYY-MM-DD`) as soon as the tickets are written, and update it after each ticket, so an interrupted run still leaves one.
2. When the run stops, fill every section. Put each `guess` from the brief and the tickets in the table, whether or not it held. Name the worktree and give the one-line command to review the diff.
3. Reply with `<jjx>/templates/summary.md`, the report path, and any check that keeps done closed.

## Irreversible actions

Pushing, posting to GitHub, deleting, and closing issues still require confirmation: ask the user first and wait. In an unattended run, record the pending action in the report, keep running independent work, then ask. Commits stay local. Push only when the user said to in the `/go-crazy` prompt.
