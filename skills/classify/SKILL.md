---
name: classify
description: Classify a task by level (L0-L3) and playbook, then ask whether to continue with /jjx.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/SKILL.md` or `<jjx>/playbooks/INDEX.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

1. Inspect the repo only enough to gauge scope. Don't edit anything.
2. Follow `## 1. Classify` in `<jjx>/SKILL.md`, skipping its config step. Stop once you print the `→ L<N> · <playbook> · <one-line reason>` line, then ask "Continue with /jjx?"
