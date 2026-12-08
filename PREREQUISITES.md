# Prerequisites

Install catalog for skills and tools that `jjx` calls at runtime without bundling. Skills copied or adapted into this repo are credited in [`NOTICE.md`](NOTICE.md) and tracked in [`forks.toml`](forks.toml).

## Upstream skills

Add `-a '*'` to any `npx skills add` command to target every installed agent. For `pstack-claude`, you can alternatively install the Claude Code plugin via `/plugin marketplace add michael-denyer/pstack-claude` followed by `/plugin install pstack@pstack-claude`.

| Skill | Source | Install command |
| --- | --- | --- |
| `poteto-mode` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s poteto-mode -g` |
| `in-your-own-words` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s in-your-own-words -g` |
| `ponytail` | `dietrichgebert/ponytail` | `npx skills add dietrichgebert/ponytail -g` |
| `grilling` | `mattpocock/skills` | `npx skills add mattpocock/skills -s grilling -g` |
| `sharpen` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s sharpen -g` |
| `how` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s how -g` |
| `why` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s why -g` |
| `architect` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s architect -g` |
| `unslop` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s unslop -g` |
| `statechart` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s statechart -g` |
| `blast-radius` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s blast-radius -g` |
| `interrogate` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s interrogate -g` |
| `arena` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s arena -g` |
| `swarm` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s swarm -g` |
| `thermo-nuclear-review` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s thermo-nuclear-review -g` |
| `technical-writing` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s technical-writing -g` |
| `no-prose` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s no-prose -g` |
| `benchmark-checklist` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s benchmark-checklist -g` |
| `maintain-formal-verification-skill` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s maintain-formal-verification-skill -g` |
| `show-me-your-work` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s show-me-your-work -g` |
| `ketchup` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s ketchup -g` |
| `figure-it-out` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s figure-it-out -g` |
| `recall` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s recall -g` |
| `tdd` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s tdd -g` |
| `principle-build-the-lever` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-build-the-lever -g` |
| `principle-encode-lessons-in-structure` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-encode-lessons-in-structure -g` |
| `principle-foundational-thinking` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-foundational-thinking -g` |
| `principle-guard-the-context-window` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-guard-the-context-window -g` |
| `principle-laziness-protocol` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-laziness-protocol -g` |
| `principle-migrate-callers-then-delete-legacy-apis` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-migrate-callers-then-delete-legacy-apis -g` |
| `principle-minimize-reader-load` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-minimize-reader-load -g` |
| `principle-model-the-domain` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-model-the-domain -g` |
| `principle-prove-it-works` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-prove-it-works -g` |
| `principle-redesign-from-first-principles` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-redesign-from-first-principles -g` |
| `principle-separate-before-serializing-shared-state` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-separate-before-serializing-shared-state -g` |
| `principle-subtract-before-you-add` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-subtract-before-you-add -g` |
| `prototype` | `mattpocock/skills` | `npx skills add mattpocock/skills -s prototype -g` |
| `code-review` | `mattpocock/skills` | `npx skills add mattpocock/skills -s code-review -g` |
| `wayfinder` | `mattpocock/skills` | `npx skills add mattpocock/skills -s wayfinder -g` |

## Tools

| Tool | Scope | Purpose |
| --- | --- | --- |
| Bun | required | Runs `jjx` scripts (`config.ts`, `risk.ts`, `index-playbooks.ts`, `check-playbooks.mjs`) with native TOML parsing |
| Kokoro | video skills only | Local TTS narration |
| ffmpeg | video skills only | Video encoding and muxing |
| Chromium | video skills only | Headless frame capture and rendering |
