# jj-skills

A small, harness-agnostic skill suite for coding agents (T3 Code, Claude Code, Codex, OpenCode, Antigravity). It sizes each task, runs small ones inline, and hands larger ones off. It reuses [pstack](https://github.com/michael-denyer/pstack-claude) and [Matt Pocock's skills](https://github.com/mattpocock/skills) with small, credited edits (see [NOTICE.md](NOTICE.md)).

## Skills

| Skill | What it does |
|---|---|
| `jjx` | Picks a level (L0–L3) and playbook for a task. Shows a plan summary before execution and a sectioned result summary after. Runs L0–L1 inline (L1 with risk checks); L2–L3 plan (grill, brief, tickets, your approval) and hand off to an orchestrator thread. |
| `classify` | Classifies a task by level and playbook only, then asks whether to continue with `/jjx`. |
| `setup-jjx` | Confirms global defaults (`~/.config/jjx/config.toml`), then detects this repo's checks, external tracker, and risk globs, and asks whether to commit the repo config. |
| `break-this-shi` | Splits a plan, spec, or conversation into best-guess tracer-bullet tickets, without grilling. |
| `map-this` | Maps work too big for L3 as decision tickets in the internal tracker, then publishes the actionable map to the external tracker (markdown, GitHub, or Linear) as one parent issue with a sub-issue per leaf. From Matt's `wayfinder`. |
| `go-crazy` | Runs a task to done with no human checks, in a worktree: unanswered questions are logged as guesses, stuck tickets skip their dependents, and a report lands in `.jjx/reports/`. Never pushes unless told. |
| `get-next-ticket` | Shows the next ready, unblocked ticket (lowest id) and asks whether to start it with `/jjx` at its stored level. Internal tracker by default, `--external` for the external one. |
| `look-for-stale-tickets` | Reports tickets with no change in 14 days or whose linked human issue is closed. Only reports; closing asks first. |
| `braindump` | Turns a ramble into a numbered table of actionable items (suggested level, one-line prompt), then launches a T3 thread running `/jjx` for each pick. Non-actionable notes are parked. |
| `handoff-t3` | Takes one open question from the grill into its own T3 thread to talk it through, then sends a 5-line decision note back to the parent when you say so. T3 only. |
| `cmd-subagent` | Runs a task on a Command Code model headlessly through the `cmd` CLI, always with `CMD_ZDR=1`. |
| `cmd-subagent-prefer-free-zdr` | Wraps `cmd-subagent` to try free ZDR-capable models first, then fall back to the default. |
| `prototype-this-shi` | Fans a UI idea out to N workers (default 5) as standalone HTML variants in one viewer with tabs and keys. Calls Matt's `prototype`. |
| `review-pr` | Reviews PR #N with one or more models (`--pr`, `--models`, `review.template`), merged into `.jjx/reviews/pr-<n>.md`. Posting asks first. From pstack's `thermo-nuclear-review` and Matt's `code-review`. |
| `visualize-this-shi-youtube` | Narrated explainer whose pictures act out the change. The main agent writes a fact-checked script; `roles.worker` draws it from fourteen templates or its own `board` of ready-made components, in one of six themes, and, when needed, captures screens in parallel. Experimental. |
| `visualize-this-shi-lab` | A separate copy of the video skill, renderer included, for trying new styles before they move to the main one. Experimental. |
| `deslop` | Removes AI-generated code slop (keeps helpful comments). From pstack. |
| `create-verification-skill` | Generates a repo's `verify` skill that drives the app like a user. From pstack. |
| `maintain-verification-skill` | Keeps that `verify` skill honest as the code changes. From pstack. |
| `create-formal-verification-skill` | Generates formal verification for races, state machines, and parsers. From pstack. |

### Levels

| Level | Scope | How it runs |
|---|---|---|
| L0 | tiny tweak | in place, cheap checks |
| L1 | one targeted change | worktree, risk check before and after, one behavior check |
| L2 | larger or sensitive | grill, brief, tickets, your approval, then an orchestrator thread: one worker per ticket, checks re-run, one smoke run, a final reviewer |
| L3 | largest or riskiest | the same, plus an independent verifier per ticket, `blast-radius`, and `interrogate` or `arena` when they fit |

## Install

```bash
npx skills add Jairik/jj-skills --skill '*' -g
```

Then run `/setup-jjx` once outside a repo (global roles) and once in each repo (checks, tracker, commit choice). Skills that jjx calls but doesn't bundle, and the tools the video skills need (Bun, ffmpeg, Chromium, Kokoro), are listed in [PREREQUISITES.md](PREREQUISITES.md).

Every skill in the suite except the pstack copies is user-invoked only (`/jjx`, `/setup-jjx`, …); the pstack copies keep upstream's settings. Per-repo state lives in `.jjx/`, which is gitignored; `/setup-jjx` can commit the repo config (see the skill).

## Develop

Run `bun install`, then `bun test`, `bun run typecheck`, and `bun run lint`.

Design notes and open decisions: [NOTES.md](NOTES.md).
