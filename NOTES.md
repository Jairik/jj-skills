# Design notes

Living design doc for the suite. **Confirmed** = user agreed. **Proposed** = on the table. **Open** = undecided.
Prior-session briefs are inspiration only.

## Goals (confirmed)

- **Slot in, don't reinvent.** Reuse pstack and Matt Pocock skills (and their principles and wording) wherever possible. Only strip or make small, targeted modifications. No new house rules where an upstream one exists.
- **Built for T3 Code.** Fallbacks for Claude Code, OpenCode, Codex, Antigravity where cheap.
- Lightweight, personal use. Trimmed copies of borrowed skills; reference upstream only where trimming isn't possible.
- Everything configurable in one config (global `~/.config/jjx/config.toml` + optional per-repo `.jjx/config.toml`). Token-efficient.
- Per-role models + reasoning effort. Native subagents per harness, no custom dispatch layer.
- Context management and handoff to fresh sessions are first-class.
- **Comments are valued.** Nothing in the suite deletes helpful comments (see Reuse map).

## Cross-cutting rules (confirmed)

- **Pause before anything irreversible, at every level.** Source: pstack `autonomous-run` / `principle-never-block-on-the-human` ("surface only irreversible actions…"). Reversible work never waits on the human.
- **Plan summary before execution, sectioned result summary after, at every level.** The plan summary renders inline before the first edit at L0–L1 or opens the approved plan at L2–L3; the final summary renders inline at the end (goal · planned/actual verification · blast radius · side effects). Never put either in a code block or a file.
- **Assumptions are always printed**, even when the agent continues without approval.
- **Worktrees by default at L1+** unless one is specified. **L0 works in place** unless the user asks for a worktree.
- **Agent tickets and the jjx config are gitignored.**

## Entry: `/jjx`

Confirmed: suite name **`jjx`**. The entry skill shares the name (`/jjx <task>`). User picks the level (model may push back), or `/jjx` picks.

- Investigates, then outputs **level + playbook label(s) + handoff brief**.
- L0–L1 continue inline. L2–L3 write the brief and hand off to a new T3 thread (fallback: print brief + one-line command).
- Reads only the playbook **index** (one `when:` line each), never every body.
- If the task is bigger than L3, recommends `map-this`.
- Level pick: L0–L1 announce one line (`→ L1 · bug-fix · reason`) and continue; L2–L3 go straight to grilling, whose first round confirms the level.
- If no config exists at all, runs `setup-jjx` first. A global config alone is enough; repo setup is optional.

`classify` (confirmed, separate skill): only classifies (level + playbook + reason), then asks whether to continue with `/jjx`.

## Levels

| | L0 | L1 | L2 | L3 |
|---|---|---|---|---|
| Scope | tiny tweak | one targeted change | larger / sensitive | largest / riskiest (pstack-level) |
| Questions | discouraged | only if intent unclear | adaptive grilling | thorough grilling |
| Before code | nothing | `in-your-own-words` check (2–3 sentences) | shared-understanding doc + tickets | same, more detail |
| Approval | none | on-risk or low-confidence | shared state + tickets | same |
| Session | current | current | handoff → orchestrator | same |
| Execute | self | self (subagent optional) | 1 worker per ticket | swarm; arena optional |
| Review | deslop post-check | trigger-based brief review | 1 frontier reviewer at end | full pstack loop; interrogate N |
| Verify | routine checks | ≥1 behavior check (enforced) | ticket checks re-run + end-to-end smoke (enforced) | independent verifier, gate stays closed (see ladder) |
| Closing summary | brief | yes | yes | yes |

### L0
Single agent (ponytail is on at every level). Confirmed: deslop is part of L0 as a **post-check** (diff over a size threshold), not loaded up front. `/jjx` can route straight into it.

### L1
1. **Shared-understanding check** = pstack `in-your-own-words` + assumptions: "Here's what I think you want, based on these assumptions. Agree?" 2–3 sentences.
2. Continue without waiting **unless** a risk trigger fires or an assumption that changes the plan is a guess (see Confidence rule).
3. Implement → trigger-based review → closing summary.

**Risk triggers (confirmed).** Computed by a script, not judged by the model. Evaluated twice: on the *planned* files (→ approval stop) and on the *actual* diff (→ review). A trigger that only fires post-hoc gets a review, not a retroactive approval stop.

| Trigger | Default | How it's detected |
|---|---|---|
| Sensitive paths | migrations, auth, security, infra, CI, `.env*` | config globs |
| Dependency change | manifests + lockfiles | globs |
| Public surface | exported symbols / `publicApi` globs | diff of export lines, or globs |
| Size | > 5 files or > 200 changed lines | `git diff --numstat` |
| Deletions | any deleted file | `git diff --name-status` |
| No nearby tests | changed source with no test file in same dir/module | path heuristic |

User or model can always add a review on top.

**Confidence rule (confirmed).** Model confidence isn't calibrated, so make it structural. Tag each assumption with its source:
- `stated`: the user said it.
- `code`: evidence in the repo (cite `path:line`).
- `guess`: neither.

Any `guess` that would change the plan → wait for approval. Otherwise print and continue.

### L2
Grill → shared-understanding doc → tickets (L2's own step; may call `break-this-shi` internally) → user approves one plan (`templates/plan.md`: tickets table and flow from `scripts/plan.ts`, models table last) → new orchestrator session.
- The planning agent declares orchestrator/worker/reviewer model + effort and a playbook label per ticket.
- One worker per ticket, one frontier reviewer at the end. Verification model below.

### L3
L2 turned up: thorough grilling, swarm, full pstack review/verify, user-approved `interrogate` count, optional `arena`. Mostly a config preset.
If L3 discovers the task is far bigger than expected, it stops and recommends `map-this`.

## Verification ladder (confirmed)

Every level reports in the final summary's `Verified` section. `failed` always blocks "done".

| | L0 | L1 | L2 | L3 |
|---|---|---|---|---|
| Must run | fast repo checks if cheap (typecheck/lint) | **≥1 check that exercises the changed behavior** (targeted test, or run it via driver skill / `run`). "It compiles" doesn't count | ticket checks (worker runs, orchestrator re-runs) **+ one end-to-end smoke run** of the whole change at the end | everything in L2 **+ independent non-author verifier** per ticket, driving it like a user → `PASS` / `PASS+NOTES` / `FAIL` |
| Who verifies | self | self | orchestrator (didn't write the code) | separate agent that didn't write the code |
| `unable` / `not run` | allowed | allowed with a stated reason, flagged in the summary | blocks done unless the user waives it | blocks done; `BLOCKED: independent review` |
| Extras | — | — | final non-author reviewer | `blast-radius`, `interrogate` (contested design), `arena` (several valid shapes), `benchmark-checklist` (any measured number) |

L1 nuance (confirmed): skipping the behavior check is allowed only with a stated reason, flagged in the summary. It doesn't block done.

### Driver skills (confirmed)

| Skill | Role in jjx | When |
|---|---|---|
| `create-verification-skill` | generates the repo's `verify` driver skill (`.agents/skills/verify/` + feature map), committed to the repo | `setup-jjx` offers it per repo; L3 suggests it when missing |
| `verify` (generated) | how L1–L3 "drive it like a user" | L1 optional, L2 end-to-end smoke, L3 independent verifier |
| `run` (Claude Code built-in) | fallback driver when no `verify` exists | L1–L3 |
| `maintain-verification-skill` | keeps `verify` + feature map honest | user-invoked periodically; suggested when a `verify` run fails on drift rather than a real bug |
| `create-/maintain-formal-verification-skill` | model-checks races, state machines, parsers | L3 only, when the blast radius touches that kind of code; user-approved |

**`.agents` over `.claude` (confirmed, user preference).** Copy `create-verification-skill`, `maintain-verification-skill`, and `create-formal-verification-skill` and make one targeted edit: `.claude/skills/verify` → `.agents/skills/verify` (5 lines total). Record in `forks.toml`.
Confirmed: also add the symlink `.claude/skills/verify → ../../.agents/skills/verify`, the same pattern `npx skills` already uses in `~/.claude/skills`. Without it, Claude Code (T3's Claude provider) won't discover the skill, and the repo's `verify` won't replace Claude Code's built-in `/verify`.

## Verification model (L2+ detail)

1. **Checks are written at ticket time.** Each acceptance criterion is a runnable check (`command` + expected outcome) or `manual`.
2. **The worker runs them** and returns output as evidence.
3. **The orchestrator re-runs them.** Doesn't trust the worker's report.
4. **The reviewer gets spec + diff + evidence**, never the worker's self-summary.
5. Results: `passed` / `failed` / `not run` / `unable`.
6. L3 adds `create-verification-skill` (repo driver), `blast-radius`, `interrogate`.

**L3 vs pstack `poteto-mode` (checked 2026-12-07).** Mostly matches. Gaps, **confirmed closed**:
- **Independent user-style verifier:** a non-author subagent drives the change through the driver skill (or `run`) and returns `PASS` / `PASS+NOTES` / `FAIL`. Re-running check commands alone isn't enough.
- **Review gate stays closed** when no independent reviewer can run: record `BLOCKED: independent review`, never count self-review/tests/CI as the verdict.
- **Inconclusive or wrong surface ≠ pass:** maps to our `unable`, which blocks "done".
- **Confirmed:** L3 auto-runs `arena` when a feature has several valid shapes and `interrogate` when design is contested (as pstack). The planned agent count is shown to the user first.
- Deliberate difference: no `no-comments` pass (comments are valued).
- Later (shipping): pstack re-checks verdicts by `git patch-id` after rebases.

**Bloat check (user's devil's advocate).** Real risk, but small if checks stay terse. Guardrails:
- One line per check. ≤3 per ticket.
- Repo-wide checks (`test`, `typecheck`, `lint`) are declared once in config and referenced by name, not repeated per ticket.
- Only criteria that are genuinely checkable get a command; the rest are `manual`.
- Watch-out: workers can overfit to the listed checks. The final reviewer reads the spec, not just the checks.

## Trackers

- `human`: big, actionable items. **Default GitHub Issues** (T3 has native tools); Linear optional via MCP. Only `map-this`'s final map lands here.
- `agent`: tickets, grilling, prototypes. Markdown in `.jjx/tickets/`, **gitignored**. One file per ticket, YAML frontmatter (`id, level, playbook, status, blocked_by, human_issue, checks`); body follows Matt `to-tickets` shape plus pstack evidence/check fields.
- Agent tickets link up to a human issue id when one exists.

## Skills

### Core flow
| Skill | Does | Built from |
|---|---|---|
| `jjx` | pick level + playbook, run or hand off | new (thin) |
| `classify` | classify only, then offer to continue with `/jjx` | new (tiny) |
| `setup-jjx` | interview for config (roles/models, tracker, checks); writes gitignored config | new; ideas from pstack `setup-pstack` |
| `break-this-shi` | **standalone, no grilling.** Agent's best-guess split into tickets (level + playbook + checks + tagged assumptions) for the user to investigate further | Matt `to-tickets` (light edit) |
| `map-this` | wayfinder adaptation for work too big for L3 | Matt `wayfinder` |
| `go-crazy` | **standalone, user-invoked only.** Autonomous run to done, no human checks; saves a report; never pushes unless told | pstack `autonomous-run` playbook + `show-me-your-work` |

**`map-this` (confirmed):** builds higher-level tickets. Grilling, prototyping, and exploration tickets live only in the agent tracker. Only the final actionable map goes to the human tracker. Every leaf ticket carries a playbook label where one applies.
- GitHub shape: one parent "map" issue, with one **native sub-issue** for each actionable leaf. Labels are `L:<n>` and `playbook:<name>`.
- Grills only at the top level (goals, boundaries, split). Detailed exploration happens in agent tickets, and each leaf later runs through `/jjx` at its own level.

**`go-crazy` (confirmed):** always uses a worktree. `guess` assumptions are logged in the report instead of stopping. Still pauses before irreversible actions. Commits stay local. Report saved to `.jjx/reports/<date>-<slug>.md` (confirmed) for the human to review.
- Verification: the level `/jjx` would pick, **floor L2**; L3 tasks add the independent verifier. `failed`/`unable` go into the report instead of blocking.
- Stops when every ticket is done or `stuck`. A ticket is `stuck` after 3 fix attempts. Dependents are marked `skipped (blocked by T-n)`, and independent tickets keep running. No token budget for now.
- Report sections: 4-line summary · Mermaid ticket/status map · `guess` table · verification for each ticket · stuck/skipped with reasons · branch/worktree plus a one-line command to review the diff (shape from `show-me-your-work`).

### Supporting
| Skill | Does | Built from |
|---|---|---|
| `prototype-this-shi` | orchestrator writes the creative brief; N workers (default 5) build variants; standalone HTML in one viewer with a switcher | Matt `prototype` + explicit worker fan-out |
| `visualize-this-shi-youtube` (experimental; `-ketchup` and `-narrated` removed 2026-12-22) | worker-made explanatory video of a change. Arg `before` (input: plan/brief) or `after` (input: diff + closing summary). Main agent writes only a short context note | pstack `ketchup-video`; ohade/narrated-explainer; our own take |
| `braindump` | ramble (text or pasted transcript, no audio in V1) → table of every actionable item (item, suggested level, 1-line prompt) → user picks → each pick launches a new T3 thread whose first message is `/jjx <refined prompt>`. Non-actionable notes go in a collapsed "parked" list. Outside T3: print the prompts | new |
| `handoff-t3` (was `explain-this`, was `handoff-t3code`) | detour from grilling: spawn an interactive child thread to talk one question through (question + short context, no transcript): visuals, labelled trade-offs, definitions. When the user says so, the child sends a ≤5-line decision note back to the parent (`t3_thread_send`, queued); the parent stays open | new; T3 only (stops elsewhere); child inherits the thread's model unless given `model:provider/model@effort`; same worktree |
| `look-for-stale-tickets` | report stale or closable tickets. Stale = no change in 14 days, or the linked human issue is closed. Only reports; closing asks first | new (tiny) |
| `get-next-ticket` | next = `status: ready`, every `blocked_by` item done, lowest id wins. Shows the ticket, then asks "start with `/jjx`?" and uses the stored level, with no reclassification | new (tiny) |

| `review-pr` | review PR #N with chosen models and a per-repo methodology template | pstack `thermo-nuclear-review` + Matt `code-review` (standards + spec) |

Tracker skills default to the internal tracker (`.jjx/tickets/`); `--external` switches to the external one (markdown, GitHub, or Linear). See "setup-jjx redesign" below.

**`review-pr` (confirmed):** `--pr 123 --models a,b`. Config key `review.template` points to a standards/methodology file (repo overrides global); bundled default used if unset. Output always saved to `.jjx/reviews/pr-<n>.md`; posting to GitHub asks first (irreversible rule).

### Reused as-is or near as-is
- **Understanding:** `in-your-own-words`, `sharpen`, `how`, `grilling`.
- **Writing:** `technical-writing`, `no-prose`.
- **Quality:** `deslop`, `thermo-nuclear-review`, `thermo-nuclear-code-quality-review`, Matt `code-review`, ponytail.
- **Verification:** `blast-radius`, `create-verification-skill`, `maintain-verification-skill`, `interrogate`, `benchmark-checklist`.
- **Principles:** pstack principle skills by reference (`prove-it-works`, `never-block-on-the-human`, `subtract-before-you-add`…), plus Matt's where they overlap.

**Comment-safety edits:**
- `deslop`: drop the "extra comments" bullet (pstack `deslop/SKILL.md:12`). Only remove comments that are wrong or merely restate the code.
- Exclude pstack `no-comments` / `comment-sicko`.

## Playbooks

Confirmed: all 22 pstack playbooks, used as ticket labels.
Proposed split:
- L0 deslop post-check threshold: **40 changed lines** (configurable).
- **Task** (ticket labels): investigation, bug-fix, perf-issue, hillclimb, runtime-forensics, trace-forensics, feature, refactoring, prototype, visual-parity, authoring-a-skill, eval.
- **Lifecycle** (orchestrator only): babysit, shipping, autonomous-run, autopilot-full, autopilot-stack, session-pickup, pause-safely, multi-phase-plan, worktree-cleanup, opening-a-pr.
- Keep pstack's `extends:`/`when:` override mechanism for per-repo playbooks.

## Packaging & reuse (confirmed)

- **Copy rule:** prefer upstream (installed, called by name). Copy anything we edit at all, even minimally.
- **Playbooks:** all 22 copied into jjx, credited; script-generated `when:` index; keep `extends:` overrides.
- **Distribution:** `npx skills add <owner>/jjx`. It pulls straight from GitHub; no registry or build step. Each `skills/<name>/SKILL.md` folder installs as its own skill.
- **Shared files** (playbooks, scripts, config reader) live in the `jjx` skill folder; siblings use `../jjx/…`. Install with `--skill '*'`; `jjx` checks the files exist and says if they're missing.
- **Attributions stay out of agent context:** a `LICENSE` in each copied skill folder (never linked from SKILL.md), root `NOTICE.md`, root `forks.toml` (upstream commit + why we forked).
- **Invocation:** every jjx skill is **user-invoked only** for now (`disable-model-invocation: true` + `agents/openai.yaml` `allow_implicit_invocation: false`). Revisit after experimenting.
- **Scripts:** Bun only (native TOML parsing via `Bun.TOML.parse`, runs TS directly). Bun becomes a prerequisite. Go/Rust rejected: per-call script time is negligible next to model time, and compiled binaries complicate `npx skills` distribution.
- **Borrowed pstack scripts:** `check-playbooks.mjs`, `worktree-audit.mjs`, `show-me-your-work/log.sh`. Revisit `resume.mjs` for handoff. Skip `watch-pr` (T3 native) and the SessionStart hook (context cost).
- **`.jjx/` is added to the repo's `.gitignore`** by `setup-jjx`.

## Build order (confirmed)

**MVP:** `setup-jjx` → `jjx` (L0–L1) → `classify` → `break-this-shi` → catalog + `NOTICE.md` + `forks.toml`.
**Later-skills grilling: done (2026-12-07).** After the MVP check: the batch of three video skills.

**Video batch: built (2026-12-07), experimental.** The three `visualize-this-shi-*` skills differ only in content rules. They share one Bun renderer, `skills/jjx/scripts/video/`: Chromium over DevTools captures each slide's frames, ffmpeg fades and burns captions, Kokoro (via `uv`) voices narration, and `check.ts` enforces the measurable ketchup-video rules on the file. Awaiting feedback from real use.

**MVP check:** `skeall` audit on each SKILL.md → ~3 real tasks per level (L0, L1) in a real repo → log issues here → fix before building more.

**Later: built (2026-12-08).** L2/L3 handoff + orchestration, `go-crazy`, `map-this`, `prototype-this-shi`, `review-pr`, `explain-this`, `braindump`, `get-next-ticket`, `look-for-stale-tickets`. Specs above held; decisions worth keeping:
- The L2/L3 orchestrator steps live in `skills/jjx/orchestrate.md`; `jjx` plans and hands off, and `go-crazy` follows the same file.
- Config presets `levels.2.grill`, `levels.3.grill`, and `levels.3.interrogate` carry the L2/L3 differences.
- `roles.reviewer` is one model or a list; every listed reviewer runs.
- The bundled role tags use T3 provider ids (`claudeAgent/…`).
- `review.md` adds a Correctness section beside Standards and Spec.
- `map-this` decision tickets live in `<internal.dir>/<slug>/` with a `type:` key.
- Tracker logic (`get-next-ticket`, `look-for-stale-tickets`) is in `skills/jjx/scripts/tickets.ts`.
- `typecheck` and `lint` checks added (TypeScript 7.0.2, Biome 2.2.4).

## Repo layout (confirmed)

```
skills/<name>/SKILL.md
skills/jjx/{playbooks,scripts,templates}/   # shared; templates = ticket, plan, plan-summary, summary, report, review
PREREQUISITES.md  NOTICE.md  forks.toml  NOTES.md
```

## Output style (confirmed, goes in core `jjx`)

Prefer Mermaid diagrams, tables, and visuals over walls of text. Concise, plain words, minimal jargon, without dropping any of the point. **User-facing output only**; agent-to-agent messages (worker evidence, reviewer input) stay terse and structured.

**Plan summary (inline before execution):**
```
## Plan summary
### Goal
<one line>
### Planned changes
| Area | Planned change | Check |
|---|---|---|
| <file/module> | <what changes> | <check> |
### Blast radius
<files/modules/callers touched>
### Side effects
<none | list>
```

**Result summary (inline after execution, L0–L3):**
```
## Summary
### Goal
<one line>
### Verified
- ✅ <check> passed
- ❌ <check> failed (<why>)
- ⏭ <check> not run (<why>)
### Blast radius
<files/modules/callers touched>
### Side effects
<none | list>
```
L2/L3 also append the result summary and ticket status table to the shared-understanding doc.

## Prerequisite catalog (confirmed idea)

`PREREQUISITES.md` becomes an install catalog: every skill jjx *calls* (not ones it copies) with its source and an `npx skills` command. Adapted skills are attributed in a credits section instead.

Verified sources (from `~/.local/state/skills/.skill-lock.json`, pstack-claude README):

| Source | Install |
|---|---|
| mattpocock/skills | `npx skills add mattpocock/skills -s <name> -g` |
| dietrichgebert/ponytail | `npx skills add dietrichgebert/ponytail -g` |
| michael-denyer/pstack-claude (port of poteto's pstack, cursor/plugins) | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s <name> -g` (skills only, no routing hook; untested), or the Claude plugin: `/plugin marketplace add michael-denyer/pstack-claude` |

Flags: `-a '*'` targets every agent; `owner/repo@skill` is shorthand for `-s`.

## Visual explainers (research, 2026-12-07)

| | pstack `ketchup-video` | ohade/narrated-explainer | Aaryan1524/Visualize |
|---|---|---|---|
| Output | silent mp4, subtitles, ≤10 slides | offline HTML + TTS; mp4/GIF export | interactive 3D/2D HTML sim (not video) |
| Narration | no | local Kokoro TTS | local Kokoro TTS |
| Deps | none named (agent improvises renderer) | Python 3.12/uv, Chromium, ffmpeg, eSpeak; ~1 GB models | Node 24, Three.js, headless Chrome |
| Agent writes | slide text | `story.json` + `scene.js` animation code | sim model + 60–140 line scene |
| Worker fit | moderate (no renderer) | moderate (CLI checks/snapshots help) | poor (heavy, multi-reviewer) |
| License | MIT | MIT (some GPL/LGPL deps) | MIT |

**Video rework (2026-12-22):** the main agent writes `script.json` (numbered facts, each used or skipped with a reason) and a worker draws `visuals.json`; two worker-written scripts had each dropped or stretched facts. Eight layouts with text that sizes itself replace most custom HTML, which had taken 17 to 27 minutes a video. HyperFrames looked better but took a worker 456 s for five slides, so only its look was copied. Kept our own renderer.

**Video templates and themes (2026-12-22):** the goal is explaining dense diffs fast, so six templates hold real detail (`diff`, `files`, `table`, `sequence`, `checks`, `layers`), and `board` lets the worker build its own from a component library. Templates come first, `board` next, custom HTML last. Six themes, `slate` by default, saved as `video.theme` in the config and nameable per video. Speech is about 14% faster (20% was a bit too fast), and a narrated slide waits at most 1 s past its voice: the old reading rule would have frozen a dense slide.

**Video lab (2026-12-22):** the user found reveal-driven motion "meh". `visualize-this-shi-lab` is a full copy, renderer included, so `-youtube` stays as approved while styles are tried. A style reinterprets the same cues (`motion.ts`), so templates and scripts work in all of them. The voice now talks over the motion instead of waiting for it.

**Video styles (2026-12-22):** the user kept all five and made `live` the default, saved as `video.motion`; the lab renderer moved into the main skill, and the two now match. Sentences may run to 35 words (was 20, which boxed the writer in); long captions are split to fit two lines.

**Video density (2026-12-22):** four lab changes moved into the main skill, and the two match again. (1) A cue can quote narration words and lights up as they are said; the timings come from Kokoro's own duration output, exposed by adding bytes to the model in memory, with no download and the same sound. (2) `trace` shows real code with one example's values beside the lines. (3) Waiting parts are dimmed less, so a viewer can read ahead. (4) `part` names a slide's section in a strip. On one script, voice kept the same, visual changes went from 13 to 27 a minute and the longest still stretch from 7.1 to 4.5 s; two of those slides were corrected by hand. A second worker trial drew the trace right but put two notes on one line, so that is now an error, and review frames are taken at the end of a part, when all of it shows.

**Phonon voice (lab only, 2026-12-22):** the user found Kokoro's voices robotic. Of five small engines sampled, Phonon 31M (Apache 2.0, CPU) went into the lab, with `Preston` as the default; Kokoro's `af_heart` voices the whole video when Phonon is missing or fails. Phonon reports no word timings, so a quantized wav2vec2 finds the known words in the sound: 24 ms off at the median and 77 ms at most over 300 Kokoro words, and within 83 ms of 13 audible pauses in Preston's speech. Preston read 110 real narration sentences with no dropped or repeated words. It runs on 4 threads, since the default of every core was twice as slow on a busy machine. In both skills, `am_onyx` left the random voices and `bm_lewis` joined.

**Engine review (Gemini 4 Neon, 2026-12-22):** it advised keeping JSON templates, voice and checks, and moving rendering to HyperFrames for continuous motion. It reviewed the version before the lab. Measured since: the lab renders a 112 s `live` video in about 30 s, because only moving frames are captured; HyperFrames' measured 0.65 to 0.81 s per second would be about 73 to 91 s. HyperFrames wins only when nearly every frame moves (ours: 37 s for 30 s of nonstop motion on two slides). Remotion was slower still, with a paid license for larger companies. Kept our renderer; revisit if videos should never rest.

**Video decisions (confirmed):** build **all three now**, as their own batch after the MVP check; the user gives feedback from real use. Output: `.jjx/videos/<slug>.mp4`. Deps (Kokoro, ffmpeg, Chromium) are listed in PREREQUISITES.md and checked by `setup-jjx`. `-youtube` screenshots: `after` drives the app through `verify` (fallback `run`), else styled code/diff snippets; `before` uses Mermaid diagrams and prototype HTML as stills.

**Our take (`-youtube`, replaces Visualize):** narrated video with captions, using animations and screenshots where possible, YouTube-explainer style (reference: roundshealth.org homepage). Needn't be polished. Local narration model (Kokoro, as both other tools use). Visualize kept only as a reference for QA gates.

Take-away: ketchup-video's slide rules as content spec; narrated-explainer's CLI as renderer or its check/snapshot pattern; Visualize mostly as a reference for QA gates. Repos read at README level only.

## L2 handoff (confirmed)

Planning thread writes `.jjx/briefs/<slug>.md` (shared understanding + ticket ids + model plan) → creates worktree → launches a T3 thread on the orchestrator model in it, first message "read the brief" → replies with the thread link. Outside T3: print brief path + one-line command.

## Prototype output (confirmed)

Workers write `.jjx/prototypes/<slug>/v1..vN.html`; orchestrator builds `index.html` switcher (tabs + keys). T3: `html_render`; else print path.

## Models (confirmed)

Defaults: Opus (orchestrator/reviewer, high), Sonnet (worker). `worker2` (Opus) is the second `arena` runner. `arena` and `interrogate` take their seats from jjx roles, not `pstack-models.md`: runners `worker`, `worker2`, then reviewers; judge the first reviewer from another family than the orchestrator; adversaries the reviewer list. The plan names each seat's model. With no config at all, the user is asked to configure via `setup-jjx`.

T3 facts (from `orchestrator_capabilities`): T3 can delegate across providers. Each provider names its effort option differently: Claude `effort`, Codex `reasoningEffort`, OpenCode `variant`, Antigravity `thought_level`. So jjx stores `provider/model@effort` and maps the effort key per provider.
`provider/model` matches T3's composer syntax (`model:codex/gpt-6.2-sol`). `setup-jjx` accepts a pasted `model:` reference and strips the prefix.
Any role may be `inherit`: the agent starts on the current thread's own model and effort.

### Global vs repo config (confirmed)

| Setting | Global `~/.config/jjx/config.toml` | Repo `.jjx/config.toml` |
|---|---|---|
| Role models + effort | ✓ default | override |
| Level presets (approval, review, counts) | ✓ | override |
| Human tracker type + project | | ✓ |
| Check commands (`test`, `typecheck`, `lint`) | | ✓ (suggested from manifests) |
| Risk globs / thresholds | ✓ defaults | additions |
| Review-PR template | ✓ default | override |
| Extra playbooks dir | fixed: `~/.config/jjx/playbooks` | fixed: `.jjx/playbooks` (primary checkout) |
| Prototype worker count | ✓ | override |

`setup-jjx` shows which file each value came from.

## Config sketch (proposed; the real file is TOML, see `skills/jjx/templates/config.toml`)

```jsonc
{
  "roles": { "orchestrator": "…@high", "worker": "…", "worker2": "…", "reviewer": ["…@high", "…@high"] },
  "levels": { "0": { "deslop_lines": 40 }, "2": { "grill": "adaptive" }, "3": { "grill": "thorough", "interrogate": 2 } },
  "risk": { "sensitive": ["**/migrations/**", "**/auth/**"], "max_files": 5, "max_lines": 200 },
  "checks": { "test": "pnpm test", "typecheck": "pnpm tsc --noEmit" },
  "trackers": { "external": { "type": "linear", "team": "ENG" }, "internal": { "type": "markdown", "dir": ".jjx/tickets" } },
  "prototype": { "workers": 5 },
  "review": { "template": ".jjx/review.md" }
}
```

A script resolves the config for the chosen level and prints only that slice.

## Open


## Decided since last pass

- Suite name: **`jjx`** (avoids Jujutsu's `jj`/`.jj/`). Entry skill = `/jjx`.
- Config format: **TOML**.
- Risk-trigger table above: **confirmed** as defaults.
- **Ticket worktrees (confirmed, 2026-12-09):** speed first, as pstack does. Every unblocked ticket runs at once in its own worktree and branch, commits there, and is squash-merged into `jjx/<slug>` once its checks (and the L3 verifier) pass. Conflicts are resolved at merge.
- **Minimal code (confirmed, 2026-12-09):** `ponytail` is a standing rule at every level, not just L0. L2–L3 worker briefs also carry `principle-subtract-before-you-add`.

## setup-jjx redesign (in progress, 2026-12-08)

Flow: show global defaults → "Use global defaults?" → if no, edit section by section → per-repo round (detected, confirmed) → write → verify → offers. Decisions sort into three tiers: global defaults, per-repo every time, opinionated (never asked).

- **M5, commit config (confirmed):** setup asks "Commit jjx config to this repo?" Default **no → A** (all `.jjx/` gitignored). Yes → **B** (`.jjx/config.toml` + `playbooks/` committed; `local.toml` and state gitignored via `.jjx/.gitignore`) or **C** (root `jjx.toml` committed, `.jjx/` gitignored).
- **Trackers (confirmed):** `[trackers.external]` (human-facing; `markdown | github | linear`, default `markdown`, `dir = ".jjx/issues"`) and `[trackers.internal]` (agent-facing; `markdown` only, `dir = ".jjx/tickets"`).
  - T1: internal is markdown-only; when asked for github/linear, the agent says it isn't supported yet and invites filing an issue.
  - T2: external and internal dirs are separate.
  - T4: clean rename, no shim: `human`→`external.type`, `agent_dir`→`internal.dir`, `human_issue`→`external_issue`, `--human`→`--external`.
  - T5: external is asked per repo (default markdown); internal is never asked.
  - T3: one issue shape (title, level, playbook, status, blocked-by, body) maps to every external type: markdown frontmatter, GitHub labels + sub-issues, Linear labels + relations. Skills write the shape; a per-type adapter publishes it. Markdown→GitHub/Linear migration deferred.
  - T6: under B/C, `.jjx/issues/` (external markdown) is committed; under A it is gitignored.
- **Defaults screen (confirmed):** S1 shows global-tier sections only (Roles, Levels, Risk, Prototype, Review); S2 one line per section, full keys only when editing; S3 "no" → multi-select sections → one round each, current value as default; S4 ask once "this repo only (default) or also global?"; S5 first run shows built-ins, accepting writes global, unavailable default models flagged and Roles must be edited first; S6 no named profiles; S7 `--defaults` flag accepts global + detected repo values silently.
- **Re-runs (confirmed):** R1 same screen with sources, ask only about keys new since last setup and changed detected values; R2 repo config records `[setup] schema = N, commit = "A|B|C"`.
- **Per-repo round (confirmed):** P1 always propose `test`/`typecheck`/`lint`, offer detected extras; P2 check binaries exist (`command -v`), never run checks; P3 GitHub uses origin, Linear picks team/project via MCP (no tools → say so, fall back to markdown); P4 labels created lazily at first publish; P5 `public_api` proposed from manifests (empty → say the trigger is off); P6 propose only existing, uncovered `sensitive` paths; P7 monorepo checks stay root-level; P8 verify skill offered, default later, symlink auto; P9 never touch AGENTS.md; P10 commit question (M5) + "repo only or global" (S4) asked last, together. #16 glossary/ADR: no config, `domain-modeling` owns the convention; setup only reports. Dependency check runs after writing and reports only what's missing.
