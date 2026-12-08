---
name: explain-this
description: Explain one open question in its own interactive thread, then send a 5-line decision note back to the grilling thread. Use for /explain-this when a question needs a real explanation before the user can decide.
disable-model-invocation: true
---

# Explain This

Take one open question out of the grill and explain it to the user in a child thread, so the grill keeps moving. The child sends back a 5-line decision note.

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/scripts/config.ts` is missing, tell the user to reinstall with `--skill '*'` and stop.

If the arguments start with `child`, you are the child: follow **Child**. Otherwise follow **Parent**.

## Parent

1. Pick the one open question: the argument if given, else the question the user is stuck on. If it is unclear which, ask.
2. Run `bun <jjx>/scripts/config.ts` for `roles.worker`. On exit 2, tell the user to run `/setup-jjx` and stop.
3. Write the child's first message. Keep it short and self-contained:

   ```text
   /explain-this child
   Question: <the question, in one or two sentences>
   Options: <each option on the table, one line each>
   Look at: <path:line>, ...
   Reply to: <your thread id>
   ```

   Get your thread id from `t3_thread_configure` called with no arguments (its `threadId`), else `echo $T3CODE_THREAD_ID`. If you get neither, leave out `Reply to`: the child prints the note for the user to paste.

   A skill run as a slash command expands only on Claude. If `roles.worker` isn't a Claude model (when it is `inherit`, this thread's own model), put the **Child** steps in the message instead of `/explain-this child`.

4. **T3:** call `t3_thread_launch` with the message, a `title` (`Explain: <short question>`), and `modelSelection` from `roles.worker` (omit it when `roles.worker` is `inherit`): `instanceId` is the provider, `model` the model, `options` `[{ id: <effort key>, value: <effort> }]` (effort key per provider: "Models" in `<jjx>/SKILL.md`). If you work in a worktree, also pass `workspaceStrategy` `{ type: "existing_worktree", worktreePath }` so the child reads the same code. Reply with the child's `link`. Don't use `t3_thread_wait`: the child stays open for the user.
5. **Elsewhere:** start one subagent on the worker model, if the harness lets you pick one, with the same message minus the `/explain-this child` line and `Reply to`, plus "Explain it with the `teach` skill if you have it, scoped to this one question. Return the explanation." It can't talk to the user, so it returns the explanation. Show it to the user, ask for the decision, and write the note yourself.
6. Keep grilling the rest of the frontier; ask nothing that depends on this question. When a note with a decision arrives (or you write it), treat it as the user's answer, say "Settled from the explain-this note" in one line so they can correct it, and carry on. On `Decision: none yet`, keep the question, and anything that depends on it, open.

## Child

1. Read the message. Don't change files.
2. Explain the question to the user with the `teach` skill, scoped to this one question. Also:
   - Define each term the options use, in plain words, before comparing them.
   - Prefer Mermaid diagrams and tables over walls of text; plain words, minimal jargon, without dropping any of the point.
   - Label each option's trade-offs: what it gives, what it costs, when it wins.
   - For anything interactive, build one self-contained HTML page, check it with `html_preview`, then show it with `html_render` (`title`, and `height` from the preview's `contentHeight`).
3. Give your recommended answer, then let the user decide. The decision is theirs.
4. When they decide, send the note to the `Reply to` thread with `t3_thread_send` (`threadId`, `message`, `mode: "queue"`, so it arrives as the parent's next turn and interrupts nothing). Tell the user you sent it. If the user stops without deciding, send the note with `Decision: none yet`. If `Reply to` is missing or `t3_thread_send` fails, print the note for the user to paste.
5. Stay open for follow-ups. After a changed decision, send an updated note.

## The note

Five lines, one per field, each a single line. Agent-to-agent messages stay terse and structured.

```text
Question: <the question>
Decision: <what the user chose>
Why: <their reason>
Trade-off accepted: <what they gave up>
Open: <what is still unsettled, or none>
```
