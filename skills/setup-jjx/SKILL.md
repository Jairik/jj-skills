---
name: setup-jjx
description: Configure jjx role models, the repo tracker, and check commands; writes the global and/or repo config.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. Run its scripts with the target repo root as the working directory. If `<jjx>/scripts/config.ts` or `<jjx>/templates/config.toml` is missing, tell the user to reinstall with `--skill '*'` and stop.

## 1. Load current state

- Run `bun <jjx>/scripts/config.ts --sources`. On exit 2, start from `<jjx>/templates/config.toml`.
- Detect available models (in T3, call `orchestrator_capabilities`). Never write a real slug you have not confirmed is available.
- In a git repo, read the manifests (`package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`, `Makefile`) to propose `test`, `typecheck`, and `lint` commands.

## 2. Ask

Ask in one numbered round, each with your recommended answer. Word each question so "yes" accepts your recommended answer. Ask only what applies to the chosen scope.

1. **Scope:** global (`~/.config/jjx/config.toml`), repo (`.jjx/config.toml`), or both. Recommend both when no global config exists.
2. **Role models** (`planner`, `orchestrator`, `reviewer`, `worker`, `explore`): show current values. `reviewer` takes one or more models; store several as a list (`["codex/gpt-6.2-sol@high", "antigravity/gemini-4-neon@high"]`) and each one reviews. Any role, and each reviewer in the list, may be `inherit`: the agent starts on the current thread's own model and effort. Accept pasted T3 refs (`model:codex/gpt-6.2-sol`): strip the leading `model:`, confirm the effort that provider offers, and store `provider/model@effort`.
3. **Human tracker** (repo): `github` or `linear`.
4. **Checks** (repo): the proposed commands; blank if none.

## 3. Write

Read each chosen file before writing. Update only the keys the user chose and keep the rest.
- Global: `[roles]` and any default overrides (`[levels.*]`, `[risk]`, `[prototype]`, `[review]`).
- Repo: `[trackers]`, `[checks]`, role overrides only when chosen, and `[risk]` additions (repo `risk` arrays append to global).

Write the repo file and its `.gitignore` rule (`.jjx/`) in the primary checkout, even when setup starts in a linked worktree.

## 4. Show

Run `bun <jjx>/scripts/config.ts --sources` and show the output.

If any `visualize-this-shi-*` skill is installed, run `bun <jjx>/scripts/video/doctor.ts` and show each `missing` line.

Check whether the project has a way to drive the real app for proof (`.agents/skills/verify`, or an existing harness). If not, offer to generate one with the sibling `create-verification-skill` skill.
