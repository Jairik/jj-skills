---
name: cmd-subagent
description: Run a task on a Command Code model headlessly through the cmd CLI. Use when the user asks for Command Code or cmd, names a model to run through it, or wants work delegated to one. Always runs with CMD_ZDR=1.
---

# Cmd Subagent

Run:

```bash
CMD_ZDR=1 cmd -p "<prompt>" -m <model> --skip-onboarding
```

- Headless mode is read-only by default. Add `--yolo` only when the task must edit files or run commands, and only in a trusted workspace.
- `--output-format json` emits NDJSON ending in a `{"type":"result",...}` line with `subtype`, `finalText`, and `usage`.
- Omit `-m` to use `deepseek/deepseek-v4.1-flash`. Exact IDs come from `cmd --list-models`: `provider/model` for open models, bare for Anthropic. Never invent one.
- Long prompts: `CMD_ZDR=1 cmd -p --skip-onboarding < prompt.md`.
- Multi-turn: `--continue`; `--verbose` prints the session id for `--resume <id>`.

## ZDR

`CMD_ZDR=1` is mandatory: each request routes only to a zero-retention upstream or fails. Never retry without it. If a model reports no zero-data-retention upstream, say so and use another model.

`cmd status` checks auth. Exit 3 means the user must run `cmd login`, or set `COMMAND_CODE_API_KEY` in CI.
