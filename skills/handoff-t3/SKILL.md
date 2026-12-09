---
name: handoff-t3
description: Take one open question from a grilling session into its own T3 thread, talk it through with the user, then send a 5-line decision note back so the grill resumes. Use for /handoff-t3.
disable-model-invocation: true
---

# Handoff T3

Take one open question out of the grill and talk it through with the user in a child thread, so the grill keeps moving. When the user says so, the child sends back a 5-line decision note.

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/SKILL.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

If the arguments start with `child`, you are the child: follow **Child**. Otherwise follow **Parent**.

## Parent

1. Get your thread id from `t3_thread_configure` called with no arguments (its `threadId`), else `echo $T3CODE_THREAD_ID`. If you get neither, say "handoff-t3 needs T3 Code" and stop.
2. Pick the one open question: the argument if given, else the question the user is stuck on. If it is unclear which, ask.
3. Write the child's first message. Keep it short and self-contained, with no transcript:

   ```text
   /handoff-t3 child
   Question: <the question, word for word>
   Context: <the constraints and decisions so far that bear on it, a few lines>
   Options: <each option on the table, one line each>
   Look at: <path:line>, ...
   Reply to: <your thread id>
   ```

   A skill run as a slash command expands only on Claude. If the child's model isn't a Claude model, put the **Child** steps in the message instead of `/handoff-t3 child`.

4. Call `t3_thread_launch` with the message and a `title` (`Detour: <short question>`). The child inherits this thread's model: omit `modelSelection`. If the arguments hold a `model:<provider>/<model>[@<effort>]` token (T3's composer syntax), pass it instead: `instanceId` is the provider, `model` the model, `options` `[{ id: <effort key>, value: <effort> }]` (effort key per provider: "Models" in `<jjx>/SKILL.md`). If you work in a worktree, also pass `workspaceStrategy` `{ type: "existing_worktree", worktreePath }` so the child sees the same code and uncommitted edits. Reply with the child's `link`. Don't use `t3_thread_wait`: the child stays open for the user.
5. Keep grilling the rest of the frontier; ask nothing that depends on this question. When a note with a decision arrives, treat it as the user's answer, say "Settled from the handoff-t3 note" in one line so they can correct it, and carry on. On `Decision: none yet`, keep the question, and anything that depends on it, open.

## Child

1. Read the message. Don't change files.
2. Talk the question through with the user, scoped to this one question, and answer their follow-ups. Explain with the `teach` skill. Also:
   - Define each term the options use, in plain words, before comparing them.
   - Prefer Mermaid diagrams and tables over walls of text; plain words, minimal jargon, without dropping any of the point.
   - Label each option's trade-offs: what it gives, what it costs, when it wins.
   - For anything interactive, build one self-contained HTML page, check it with `html_preview`, then show it with `html_render` (`title`, and `height` from the preview's `contentHeight`).
3. Give your recommended answer, then let the user decide. The decision is theirs.
4. The user triggers the return. When they decide, show the note and ask once: "Send this back?" Send only on yes, to the `Reply to` thread with `t3_thread_send` (`threadId`, `message`, `mode: "queue"`, so it runs after the parent's current turn and interrupts nothing). Tell the user you sent it. If the user asks to send without deciding, use `Decision: none yet`. If `Reply to` is missing or `t3_thread_send` fails, print the note for the user to paste.
5. Stay open for follow-ups. After a changed decision, offer an updated note the same way.

## The note

Five lines, one per field, each a single line. Agent-to-agent messages stay terse and structured.

```text
Question: <the question>
Decision: <what the user chose>
Why: <their reason>
Trade-off accepted: <what they gave up>
Open: <what is still unsettled, or none>
```
