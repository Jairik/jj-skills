---
name: setup-jjx
description: "Set up jjx: confirm the global defaults (role models, levels, risk, prototype, review), detect and confirm this repo's settings (checks, external tracker, risk globs), choose whether to commit the config, then write it. Re-runs ask only about what changed. Use for /setup-jjx."
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. Run its scripts with the target repo root as the working directory. If `<jjx>/scripts/config.ts` or `<jjx>/templates/config.toml` is missing, tell the user to reinstall with `--skill '*'` and stop.

`--defaults` accepts the global values and the detected repo values without asking. It still never writes a model you have not confirmed is available: if one is missing, stop and name it.

The current setup schema is **1**.

## 1. Load

- Run `bun <jjx>/scripts/config.ts --sources`. Its `# <layer>: <path>` lines name the files it read.
  - Exit 2 is a first run: start from `<jjx>/templates/config.toml`.
  - On exit 1, show the error. If it names a renamed key, offer to rewrite that key in the file it names, then run the command again.
- The repo file's `[setup]` table records `schema` and `commit` (`A`, `B` or `C`). When `schema` is present, this is a **re-run**: follow [Re-runs](#re-runs) instead of asking every question.
- Detect the available models: in T3, call `orchestrator_capabilities`; elsewhere, ask the user to confirm each slug. Never write a slug you have not confirmed is available. `inherit` is always valid.

## 2. Global defaults

Show one line per section, with values from the global file (from the template on a first run): **Roles**, **Levels**, **Risk** (thresholds and glob counts), **Prototype**, **Video** (theme, motion), **Review**. Mark each unavailable model with ✗.

Ask **"Use these defaults?"** The answer is yes, or the sections to edit (multi-select). If any model is ✗, Roles must be edited.

For each section the user picks, ask one round showing every key in it, with its current value as the default. Word each question so "yes" keeps that value.

- **Roles** (`orchestrator`, `reviewer`, `worker`, `worker2`) are `provider/model@effort`. `reviewer` takes one model or a list (`["codex/gpt-6.2-sol@high", "antigravity/gemini-4-neon@high"]`), and every listed reviewer runs. `worker2` is the second `arena` runner; suggest a model family other than `worker`'s. Any role, and any reviewer in the list, may be `inherit`: the agent starts on the current thread's model and effort. Accept pasted T3 refs (`model:codex/gpt-6.2-sol`): strip `model:`, confirm the effort that provider offers, and store `provider/model@effort`.

On a first run, the accepted values become the global file.

## 3. This repo

Skip this section outside a git repo. Detect each value, then show them together in one block for the user to confirm or edit:

- **Checks.**
  - Propose `test`, `typecheck` and `lint` from the manifests (`package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`, `Makefile`). Offer any other detected scripts (`build`, `format`, `e2e`) as optional extras.
  - For each command, confirm its binary exists with `command -v`. Never run a check.
  - When the repo has workspaces (`package.json` workspaces, `pnpm-workspace.yaml`, a Cargo `[workspace]`, `go.work`), checks stay at the root: use root scripts, or propose a recursive form such as `pnpm -r test`, `cargo test --workspace` or `go test ./...`.
- **External tracker** (human-facing issues): `markdown` (default, `.jjx/issues`), `github`, or `linear`.
  - `github` uses the `origin` remote. With no GitHub origin, say so and keep `markdown`.
  - For `linear`, list the teams and projects with the Linear MCP tools and have the user pick one, stored as `team` and `project`. With no Linear tools, say so and keep `markdown`.
  - Never ask about the internal tracker (agent-facing tickets): it is `markdown`. If the user asks for GitHub or Linear there, say it isn't supported yet and invite them to file an issue at https://github.com/Jairik/jj-skills/issues.
- **Risk.**
  - Propose `public_api` globs from the manifests: `package.json` `exports`/`main`/`types`, Cargo `src/lib.rs`, a Python package's `__init__.py`, Go packages outside `internal/`. If none are found, leave it empty and say the public-API trigger is off.
  - Propose extra `sensitive` globs only for paths that exist and that no global glob already matches (`db/schema/**`, `terraform/**`, `k8s/**`, …).
- **Domain.** Report whether `GLOSSARY.md`, `GLOSSARY-MAP.md` and `docs/adr/` exist. There is nothing to configure: the `domain-modeling` skill creates them when needed.
- **Verify.** If `.agents/skills/verify` is missing, offer to generate it with the sibling `create-verification-skill` skill. The default is later.

## 4. Where to save

Ask these together in one round:

1. **"Commit jjx config to this repo?"** On a re-run, the recorded choice is the default.

   | Answer | Committed | Gitignored |
   |---|---|---|
   | No → **A** (default) | nothing | all of `.jjx/` |
   | Yes, split → **B** | `.jjx/config.toml`, `.jjx/playbooks/`, `.jjx/issues/` | `.jjx/local.toml` and the state folders |
   | Yes, root file → **C** | `jjx.toml`, `.jjx/playbooks/`, `.jjx/issues/` | everything else in `.jjx/` |

2. Only if the user edited section 2 while in a repo: **"This repo only (default), or also update global?"**

## 5. Write

Read each file before writing it. Change only the keys the user chose and keep the rest.

- **Global** (`~/.config/jjx/config.toml`): the section 2 values.
- **Repo file** (`.jjx/config.toml` for A and B, `jjx.toml` at the repo root for C):
  - `[checks]`, `[trackers.external]`, and `[risk]` additions. Repo `risk` arrays append to the global ones.
  - Section 2 overrides kept for this repo only.
  - `[setup]` with `schema = 1` and `commit = "<A|B|C>"`.
  - Under B and C, put role overrides in `.jjx/local.toml` instead: model choices are personal and never committed.
- **`.jjx/.gitignore`.** Never edit the root `.gitignore`, except to remove an old `.jjx/` line when switching to B or C.
  - A: `*`
  - B: `/*`, `!/.gitignore`, `!/config.toml`, `!/playbooks/`, `!/issues/`, one per line.
  - C: the same as B without `!/config.toml`.
- **Where.** Gitignored files go in the primary checkout, even when setup starts in a linked worktree: under A everything in `.jjx/`, and always `.jjx/local.toml`. Committed files (B and C) go in the current checkout. In a linked worktree, also write `.jjx/.gitignore` in the primary checkout, so its state stays ignored until the commit lands there. Never commit: list the files for the user to commit.
- **Switching options.** Move the repo file (`.jjx/config.toml` ↔ `jjx.toml`) so only one exists; `config.ts` stops if it finds both.
- **Verify link.** If `.agents/skills/verify` exists and `.claude/skills/verify` does not, create the symlink `.claude/skills/verify → ../../.agents/skills/verify`.

Never edit `AGENTS.md` or `CLAUDE.md`, and never create tracker labels: `map-this` creates them when it first publishes.

## 6. Show

- Run `bun <jjx>/scripts/config.ts --sources` and show the output.
- Report only what is missing: `bun`; `gh` when the external tracker is `github`; the Linear MCP tools when it is `linear`. If `visualize-this-shi-youtube` is installed, run `bun <jjx>/scripts/video/doctor.ts` and show each `missing` line.
- Under B and C, list the files to commit.

## Re-runs

Show section 2's block with each value's source, then ask only about:

- keys in `<jjx>/templates/config.toml` that no user file sets yet (new since the last setup), except `[trackers.internal]`,
- detected repo values that differ from the stored ones (for example, a new `test` script),
- ✗ models.

Then ask whether to edit any section or change the commit option (default no); on yes, run that section, or section 4. Keep everything else. If nothing changed, say the config is current and show section 6. With `--defaults`, accept every proposed value. Then write as in section 5 and set `schema` to the current one.
