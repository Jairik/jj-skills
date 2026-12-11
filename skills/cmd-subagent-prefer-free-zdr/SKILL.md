---
name: cmd-subagent-prefer-free-zdr
description: Runs a Command Code task on the first free ZDR-capable model, falling back to the cmd-subagent default. Use when the user asks for a free Command Code run or wants to avoid spending credits.
---

# Cmd Subagent: Prefer Free ZDR

Follow the sibling `cmd-subagent` skill with one change: pick the model first.

1. Candidates: `cmd --list-models | awk '$1 ~ /:free$/ {print $1}'`.
2. Probe each candidate with `CMD_ZDR=1 cmd -p "Reply with exactly: ok" -m <candidate> --skip-onboarding --max-turns 1`. The first exit 0 wins.
3. Run the task on the winner. If none passes, run it on the default model (omit `-m`).

Keep `CMD_ZDR=1` on every call, and never fall back to a non-ZDR run.
