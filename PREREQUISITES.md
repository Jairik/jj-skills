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
| `technical-writing` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s technical-writing -g` |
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
| `principle-sequence-verifiable-units` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-sequence-verifiable-units -g` |
| `principle-exhaust-the-design-space` | `michael-denyer/pstack-claude` | `npx skills add https://github.com/michael-denyer/pstack-claude/tree/main/plugins/pstack/skills -s principle-exhaust-the-design-space -g` |
| `prototype` | `mattpocock/skills` | `npx skills add mattpocock/skills -s prototype -g` |
| `domain-modeling` | `mattpocock/skills` | `npx skills add mattpocock/skills -s domain-modeling -g` |
| `research` | `mattpocock/skills` | `npx skills add mattpocock/skills -s research -g` |

## Tools

| Tool | Scope | Purpose |
| --- | --- | --- |
| Bun | required | Runs `jjx` scripts (`config.ts`, `risk.ts`, `index-playbooks.ts`, `check-playbooks.mjs`, `tickets.ts`, `prototype-index.ts`) with native TOML parsing |
| `bun install` | contributors only | Installs the pinned dev tools (`typescript`, `@types/bun`, `@biomejs/biome`) for `bun run typecheck` and `bun run lint` |
| Kokoro (via `uv`) | video skills only | Local TTS narration |
| ffmpeg | video skills only | Video encoding, captions, and muxing |
| Chromium | video skills only | Headless frame capture |

## Video skills

For `visualize-this-shi-youtube` only. Everything installs per user; nothing needs sudo except your distro's ffmpeg package. Check with `bun <jjx>/scripts/video/doctor.ts`.

| Tool | Setup |
| --- | --- |
| ffmpeg (with libass and libx264) | Your package manager, e.g. `sudo pacman -S ffmpeg`, `sudo apt install ffmpeg`, or `brew install ffmpeg` |
| Chromium | `npx -y playwright install --only-shell chromium` (into `~/.cache/ms-playwright`), or set `JJX_CHROMIUM` to any Chromium or Chrome binary |
| uv | `curl -LsSf https://astral.sh/uv/install.sh \| sh` |
| Kokoro model (~350 MB) | The commands below |
| Mermaid | The commands below |

```sh
mkdir -p ~/.cache/jjx/kokoro && cd ~/.cache/jjx/kokoro
curl -fLO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
curl -fLO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
cd ~/.cache/jjx
curl -fLO https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js
sha256sum -c <<'EOF'   # macOS: shasum -a 256 -c
7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5  kokoro/kokoro-v1.0.onnx
bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d  kokoro/voices-v1.0.bin
a43bc1afd446f9c4cc66ac5dd45d02e8d65e26fc5344ec0ef787f88d6ddb6f9e  mermaid.min.js
EOF
```

`tts.py` checks the same Kokoro sums before it loads the model. The renderer allows no network, so slides load this copy of Mermaid (see `<jjx>/scripts/video/SCENE.md`).

The first CPU narration has `uv` fetch `kokoro-onnx` (with its own eSpeak NG) and, if needed, Python 3.11–3.13 into uv's cache. Set `JJX_KOKORO_DIR` to keep the model elsewhere.

### Phonon (lab only, optional)

`visualize-this-shi-lab` speaks with [Phonon](https://huggingface.co/gradium/phonon-31m-en) and falls back to Kokoro without it. Set it up once with `uv run --script <lab>/video/phonon.py --setup`. That downloads about 170 MB into `~/.cache/jjx/phonon` (or `JJX_PHONON_DIR`) at fixed versions: the model, its English voices, and a small speech recognizer for word timings. It needs no network after that. It runs on the CPU.

### Optional NVIDIA acceleration

On Linux x86-64 with a working NVIDIA driver and CUDA 13 libraries, run `sh <jjx>/scripts/video/setup-cuda.sh` once for Kokoro. Use a recent `uv` with `uv pip install --excludes` support. This creates an isolated Python 3.12 environment under `~/.cache/jjx/kokoro-cuda`. The GPU wheels can require over a gigabyte of disk space. The CPU path remains available.

The renderer tries FFmpeg's `h264_nvenc` independently when it detects NVIDIA hardware or `nvidia-smi`. Hardware encoding can increase file size. Failed GPU stages retry on the CPU. Set `JJX_VIDEO_GPU=0` for CPU synthesis and libx264. Existing narration clips are reused across devices. The render log identifies the encoder and, when synthesizing new clips, the Kokoro provider.
