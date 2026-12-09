---
name: braindump
description: Turn a ramble (text or pasted transcript) into a numbered table of actionable items, each with a suggested level and a one-line prompt, then launch a new T3 thread running /jjx for each one the user picks. Use for /braindump.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/SKILL.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

1. Take the ramble from the argument or the conversation. If there is none, ask the user to paste it. Don't edit anything.
2. Split it into actionable items: merge repeats, and split a note that holds two tasks. A thought, question, or maybe that isn't a task is parked, not dropped.
3. For each item, suggest a level and write a one-line prompt:
   - L0: tiny tweak
   - L1: one targeted change
   - L2: larger or sensitive
   - L3: largest or riskiest
4. Print a table numbered from 1 with the columns `#`, `Item`, `Level`, `Prompt`. Below it, print the parked notes as a list inside a collapsed `<details>` block with the summary "Parked" (a plain list if `<details>` won't render, as in a plain terminal). Then ask "Which ones? (e.g. 1,3,4 or all)" and wait. Nothing is launched until the user picks.
5. For each pick, refine the prompt. The new thread can't see the ramble, so include what it needs from it. The level is only a suggestion, so leave it out unless the user named one for that pick; `/jjx` may revise it.
6. In T3, call `create_threads` with a `threads` entry per pick (at most 20 per call; use more calls for more): `title` is the item, `prompt` is `/jjx <refined prompt>` (a slash command expands only on Claude, so on a non-Claude model use `Read <jjx>/SKILL.md and run it on: <refined prompt>`), and `interactionMode` is `"default"`, so a braindump from plan mode doesn't launch read-only threads. Return each new thread's `link` verbatim. Elsewhere, print each `/jjx <refined prompt>` for the user to paste.
7. New threads open in this checkout: project, branch and worktree are inherited. `/jjx` at L0 edits in place, so threads running together would edit the same files. Launch the L0 picks one at a time, or tell the user.
