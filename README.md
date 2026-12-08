# jj-skills

A small, harness-agnostic skill suite for coding agents (T3 Code, Claude Code, Codex, OpenCode, Antigravity). It sizes each task, runs small ones inline, and hands larger ones off. It reuses [pstack](https://github.com/michael-denyer/pstack-claude) and [Matt Pocock's skills](https://github.com/mattpocock/skills) with small, credited edits (see [NOTICE.md](NOTICE.md)).

## Skills

| Skill | What it does |
|---|---|
| `jjx` | Picks a level (L0–L3) and playbook for a task. Runs L0–L1 inline with risk checks and a 4-line summary; writes a brief and hands off L2–L3. |
| `classify` | Classifies a task by level and playbook only, then asks whether to continue with `/jjx`. |
| `setup-jjx` | Configures role models, the repo tracker, and check commands in `~/.config/jjx/config.toml` and `.jjx/config.toml`. |
| `break-this-shi` | Splits a plan, spec, or conversation into best-guess tracer-bullet tickets, without grilling. |
| `visualize-this-shi-ketchup` | Short silent video of subtitled slides explaining a change, `before` or `after`. Experimental. |
| `visualize-this-shi-narrated` | The same, with a local Kokoro voice and captions. Experimental. |
| `visualize-this-shi-youtube` | Narrated, YouTube-explainer style: parts appear as they are said, with screenshots. Experimental. |
| `deslop` | Removes AI-generated code slop (keeps helpful comments). From pstack. |
| `create-verification-skill` | Generates a repo's `verify` skill that drives the app like a user. From pstack. |
| `maintain-verification-skill` | Keeps that `verify` skill honest as the code changes. From pstack. |
| `create-formal-verification-skill` | Generates formal verification for races, state machines, and parsers. From pstack. |

### Levels

| Level | Scope | How it runs |
|---|---|---|
| L0 | tiny tweak | in place, cheap checks |
| L1 | one targeted change | worktree, risk check before and after, one behavior check |
| L2 | larger or sensitive | brief + handoff to a new thread |
| L3 | largest or riskiest | brief + handoff to a new thread |

## Install

```bash
npx skills add Jairik/jj-skills --skill '*' -g
```

Then run `/setup-jjx` once outside a repo (global roles) and once in each repo (checks, tracker). Skills that jjx calls but doesn't bundle, and the tools the video skills need (Bun, ffmpeg, Chromium, Kokoro), are listed in [PREREQUISITES.md](PREREQUISITES.md).

The jjx and video skills are user-invoked only (`/jjx`, `/setup-jjx`, …); the pstack copies keep upstream's settings. Per-repo state lives in `.jjx/`, which is gitignored.

Design notes and open decisions: [NOTES.md](NOTES.md).
