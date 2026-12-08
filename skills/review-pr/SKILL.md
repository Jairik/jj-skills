---
name: review-pr
description: Review a pull request with one or more models, each as its own fresh reviewer, then merge their findings into one file at .jjx/reviews/pr-123.md. Use for /review-pr --pr 123 --models a,b. Posting to GitHub asks first.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. Run its scripts with the target repo root as the working directory. If `<jjx>/scripts/config.ts` or `<jjx>/templates/review.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

Usage: `--pr <n> [--models a,b]`. `--pr` is `123`, `#123`, or a PR URL; ask for it if it's missing. `--models` is a comma-separated list of `provider/model@effort`; trim each entry. If one isn't `provider/model@effort`, say so and stop before any reviewer starts.

Each model reviews on its own, then this thread merges the findings. It reviews nothing itself. In T3, read the PR with the `pull_request_*` tools; elsewhere use `gh`.

## 1. Pin the inputs

Run `bun <jjx>/scripts/config.ts`. On exit 2, tell the user to run `/setup-jjx` and stop.

- **Models:** `--models`, else `roles.reviewer` (a string or a list; each listed model reviews).
- **Repo:** `owner/repo`, resolved once: from the PR URL, else `gh repo view --json nameWithOwner --jq .nameWithOwner`. The PR may not be in the current repo, so pass `-R owner/repo` on every `gh` call (the T3 `pull_request_*` tools take it as their repo argument).
- **Diff:** the PR's diff (`gh pr diff <n> -R owner/repo`) and a new detached git worktree on the PR head, so reviewers can read the code around it. Both go in a fresh scratch directory per run, `<dir>` from `mktemp -d /tmp/review-pr-<n>-XXXX` (under `/tmp`, so reviewers from other providers can read it): the diff at `<dir>/pr.diff`, the worktree at `<dir>/worktree` (fetch `pull/<n>/head` from the remote that points at `owner/repo`, not always `origin`, else from its URL, then `git worktree add --detach <dir>/worktree FETCH_HEAD`). Confirm the PR resolves and the diff is non-empty. A bad PR number or empty diff should fail here, not inside parallel reviewers.
- **Spec:** the issues the PR links (`Closes #45`), fetched in full, else the PR description. If neither says what the PR should do, the spec is "no spec available".
- **Template:** `review.template`, else `<jjx>/templates/review.md`. A set path is absolute, `~/…`, or relative to the primary checkout root; if the file is missing, tell the user and stop.

## 2. Review

Start one fresh reviewer per model, with the Models mapping in `<jjx>/SKILL.md`. Issue every call together, in the foreground. It must not have written any of the PR, and it starts with a fresh context window.

Give each reviewer the spec, the diff file path, the template in full, the PR as `owner/repo#<n>`, and the worktree path. Never give it another reviewer's output, or a `review-pr` review already posted to the PR. Tell it to follow the template, not to edit the worktree or post to GitHub, and to return the review in the template's output shape.

If a model can't run, name it in the saved file's header. **If none can, stop and say so.** Never count your own review as the verdict.

## 3. Merge and save

Merge the reports into one file, `<dir>/review.md`. Then copy it to `.jjx/reviews/pr-<n>.md` in the primary checkout (create `.jjx/reviews/` if it's missing), replacing any earlier one. Show and post only `<dir>/review.md`: another run for a same-numbered PR can overwrite the shared copy.

- The only headings are the ones the template's output shape lists, in that order (`## Standards`, `## Spec`, `## Correctness` in the default template).
- Dedupe: findings on the same place and problem become one.
- Tag each finding with every model that found it, trailing the line as `[model, model]`. If their ratings differ, show each model's rating in the tag.
- Don't rerank across sections, and don't drop a finding because one model found it.
- Start with `PR #<n> · models: <ran>; missing: <none | list> · spec: <source> · template: <path>`. End with the template's one-line summary, recomputed over the merged findings.

Print `<dir>/review.md` and both paths, and name the scratch directory you left behind, and how to clear it: `git worktree remove <dir>/worktree`, then `rm -r <dir>`.

## 4. Post

Ask "Post this review to owner/repo#<n>?" (the real repo and number) and wait. Posting is irreversible. On yes, post `<dir>/review.md`, the exact review you showed, as a single comment (the `pull_request_*` tools in T3, else `gh pr comment <n> -R owner/repo --body-file <dir>/review.md`). Never approve, request changes, or merge.
