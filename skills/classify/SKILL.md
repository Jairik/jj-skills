---
name: classify
description: Classify a task by level (L0-L3) and playbook, then ask whether to continue with /jjx.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/playbooks/INDEX.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

1. Inspect the repo only enough to gauge scope. Don't edit anything.
2. Pick a level and a `Task` playbook from `<jjx>/playbooks/INDEX.md`, plus any project playbook whose `when` fits (`.jjx/playbooks/` in the primary checkout, `~/.config/jjx/playbooks/`):
   - L0: tiny tweak
   - L1: one targeted change
   - L2: larger or sensitive
   - L3: largest or riskiest
3. If the task is bigger than L3, recommend `/map-this` and stop.
4. Print `→ L<N> · <playbook> · <one-line reason>`, then ask "Continue with /jjx?"
