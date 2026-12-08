# NOTICE

`jjx` bundles, copies, or adapts MIT-licensed work from two upstream sources (`pstack` and Matt Pocock's skills), and calls additional upstream skills (including `ponytail`) at runtime without bundling them. Each copied skill or playbook folder carries its own `LICENSE` file, and [`forks.toml`](forks.toml) tracks every copied or adapted path with its upstream commit and exact edits.

## Upstream credits

| Upstream | Original / Port | License | What jjx takes |
| --- | --- | --- | --- |
| **pstack** ([michael-denyer/pstack-claude](https://github.com/michael-denyer/pstack-claude) @ `8c69e65aa1201df040c265fce32e8c39ae4be9e2`) | Port of [cursor/plugins/pstack](https://github.com/cursor/plugins) ((c) 2026 Lauren Tan) and `cursor-team-kit` ((c) 2026 Cursor); Claude port (c) 2026 Michael Denyer | MIT | **Copied verbatim:** all 22 playbooks in `skills/jjx/playbooks/*.md`. **Copied with targeted edits:** `skills/jjx/scripts/check-playbooks.mjs` (override directory paths), `skills/deslop/` (removed the "extra comments" bullet; originally from `cursor/plugins/cursor-team-kit`), `skills/create-verification-skill/`, `skills/maintain-verification-skill/`, and `skills/create-formal-verification-skill/` (`.claude/skills/` -> `.agents/skills/` + Claude Code symlink). Workflow design also draws on `poteto-mode`, `setup-pstack`, `autonomous-run`, and `show-me-your-work`. |
| **Matt Pocock skills** ([mattpocock/skills](https://github.com/mattpocock/skills)) | Matt Pocock | MIT | **Adapted:** `skills/break-this-shi/` (adapted from `skills/engineering/to-tickets/SKILL.md`: standalone, no grilling; adds `level`, `playbook`, `checks`, and tagged assumptions). **Called upstream (not copied):** `grilling`, `prototype`, `code-review`, `wayfinder` (see [`PREREQUISITES.md`](PREREQUISITES.md)). |
| **ponytail** ([dietrichgebert/ponytail](https://github.com/dietrichgebert/ponytail)) | Dietrich Gebert | MIT | **Called upstream (not copied):** used at L0 for minimal, smallest-complete-change edits (see [`PREREQUISITES.md`](PREREQUISITES.md)). |
