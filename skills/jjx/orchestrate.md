# Run an L2–L3 brief

Follow this when your first message is `Read <brief path>` and the brief names this file. `<jjx>` is this file's directory, as an absolute path. The brief is the spec: if it and a ticket disagree, ask the user. The worktree you started in, on `jjx/<slug>`, is the integration branch: tickets are built in their own worktrees and merged into it. Follow "Every level" in `<jjx>/SKILL.md`. `<N>` is the brief's Level. Read the level's presets with `bun <jjx>/scripts/config.ts --level <N>`, run from the repo root.

## 1. Run the tickets

At L3, a ticket the brief marks `Arena: yes` goes through the **arena** skill instead of a single worker, in that ticket's worktree (step 2). Use the runner and judge models the brief's Models table lists, not the skill's Models section or `pstack-models.md`, and give each runner the worker contract from step 2.

1. Order the tickets by `blocked_by`. Start every ticket with no unfinished blockers at once.
2. Give each ticket its own worktree on branch `jjx/<slug>-<ticket id>`, from the current head of `jjx/<slug>`: `isolation: "worktree"` on the dispatch, which may name its own branch, else `git worktree add <path> -b jjx/<slug>-<ticket id> HEAD`. A new worktree leaves out uncommitted edits, so merge a ticket's blockers (step 6) before you start it. Start one worker per ticket on the `worker` model, with the Models mapping in `<jjx>/SKILL.md`. Its prompt opens with the goal, then the ticket's absolute path, the brief's absolute path, the worktree, and the ticket's playbook (`<jjx>/playbooks/<playbook>.md`; leave it out when the playbook is `none`, and add each project playbook path the brief lists). Tell it to follow the brief's Standing rules, to subtract before it adds (**principle-subtract-before-you-add**), and to work inline in that worktree: skip the playbook's delegation, `arena`, and PR steps, and resolve its `poteto-mode` links from the installed `poteto-mode` skill. Tell it to run every check, commit its work on the ticket branch, and return the check output as evidence.
3. Re-run every check on each ticket yourself, in its worktree: a named check from `[checks]`, or `<command> → <expected>`. Don't trust the worker's report. Do each `manual` check yourself or mark it `not run`.
4. Write each result into the ticket's `## Evidence` as `passed`, `failed`, `not run`, or `unable`, and set its `status`.
5. When a check `failed`, give the fix to a fresh worker in the same worktree, with the original ticket and the failure output. After three fix rounds on one ticket, set it `stuck` and ask the user.
6. When a ticket's checks pass (at L3, after section 2 passes too), squash-merge its branch into `jjx/<slug>` as one commit titled with the ticket id and title. On a conflict, resolve it and re-run that ticket's checks on the merged result. Then remove the ticket's worktree; keep its branch.

"Inconclusive" or wrong-surface is not a pass. Record it `unable`.

## 2. L3 only: verify each ticket

1. Start a fresh verifier per ticket, in the ticket's worktree, on the brief's independent verifier model (`roles.worker`), with the Models mapping in `<jjx>/SKILL.md`. It must not have written the ticket. It runs the change the way a user would through the driver skill: the repo's `verify` skill, else `run`. The brief's Verification says what that means for this change. It leaves the code under test unchanged and posts `PASS`, `PASS+NOTES`, or `FAIL`, with its evidence. Record the verdict in the ticket's `## Evidence`. `PASS+NOTES` passes: record the notes in `## Evidence`, and fix only real defects, which count as fix rounds. A verifier that can't exercise the change returns `FAIL`; record that as `unable`, as you do for a verifier that can't be started.
2. Only a verdict from an agent that did not write the code counts, because an author checks what it meant to build. Green CI and tests are not verdicts, because neither runs the change as a user would.
3. On a `FAIL` that isn't `unable`, or a real defect in `PASS+NOTES`, fix it as in step 1.5, re-run and record the affected ticket checks as in step 1.3–1.4, then verify again with a fresh verifier.
4. When the brief's Verification says `Contested: yes`, once every ticket is merged, run `interrogate` on the diff with the adversary models the brief's Models table lists, not the skill's Models section or `pstack-models.md`. Fix what it proves, then re-run the affected checks and verify again with a fresh verifier, as in step 3, before section 3.
5. For any number you or a worker measured, follow **benchmark-checklist** before you report it.

Stay within the ceiling the user approved. If a step needs more, show the new count and ask.

## 3. Smoke run

First follow `<jjx>/../deslop/SKILL.md` over the diff from the starting commit. Then run one end-to-end smoke of the whole change through the driver skill (`verify`, else `run`). At L3 also run `blast-radius` on the diff; at L2 use `git diff --stat`. Run `bun <jjx>/scripts/risk.ts --diff <starting commit>` and keep its output for the reviewers.

## 4. Final review

1. Every reviewer in the brief's Models table is required. Start a fresh reviewer for each, with the Models mapping in `<jjx>/SKILL.md`. It must not have written any of the change. Give each the spec (the brief and the ticket files), the diff, and the evidence. Never give it a worker's summary.
2. Fix the findings, tests first, then re-run the affected checks. List any you decline, with the reason.
3. When a fix here changes behavior, re-run the affected checks, the independent verifier (L3) and the smoke run, and give the fix's diff to a fresh reviewer from the brief. These rounds count against the approved ceiling.
4. **The review gate stays closed when any reviewer in the brief's Models table can't run.** An agent limit, subagent dispatch turned off, or a skills-only install can leave a required review with no reviewer. Keep the results of reviewers already dispatched. Never count your own review, passing tests, or CI as the independent verdict. At L3 record `BLOCKED: independent review` for each one that can't run, keep done closed, and report which reviewers ran and which are missing. At L2 record each as `unable`. Section 5's done rule applies.

## 5. Done

Apply the done rule in "Every level" and say what blocks done and why.

End with `<jjx>/templates/summary.md` and the tickets' final status as a table. Append both to the brief.
