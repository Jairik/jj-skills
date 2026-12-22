#!/usr/bin/env bun
// Checks the tools visualize-this-shi-lab needs. Usage: bun doctor.ts
// Prints `ok <tool>` or `missing <tool>: <fix>` per line; exit 1 if anything is missing or on bad usage.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { hasPhonon } from "./acceleration.ts";
import { findChromium } from "./chromium.ts";

if (process.argv.length > 2) {
  console.error("usage: bun doctor.ts");
  process.exit(1);
}
const fix = "see PREREQUISITES.md (Video skills)";
const lines: [boolean, string, string][] = [];

const ffmpeg = Bun.which("ffmpeg");
const filters = ffmpeg ? Bun.spawnSync([ffmpeg, "-hide_banner", "-filters"]).stdout.toString() : "";
const encoders = ffmpeg ? Bun.spawnSync([ffmpeg, "-hide_banner", "-encoders"]).stdout.toString() : "";
const need = ["subtitles", "xfade", "tpad"].filter((f) => !new RegExp(`\\s${f}\\s`).test(filters));
if (!encoders.includes("libx264")) need.push("libx264");
lines.push([!!ffmpeg && need.length === 0, "ffmpeg", ffmpeg ? `needs ${need.join(", ")}; ${fix}` : fix]);
lines.push([!!Bun.which("ffprobe"), "ffprobe", fix]);
const chromium = findChromium();
lines.push([!!chromium, chromium ? `chromium (${chromium})` : "chromium", `${fix}, or set JJX_CHROMIUM`]);
const cache = join(process.env.HOME || homedir(), ".cache/jjx");
lines.push([!!Bun.which("uv"), "uv (narration)", fix]);
const kokoro = process.env.JJX_KOKORO_DIR || join(cache, "kokoro");
const models = ["kokoro-v1.0.onnx", "voices-v1.0.bin"].every((f) => existsSync(join(kokoro, f)));
lines.push([models, `kokoro model (${kokoro})`, fix]);
lines.push([existsSync(join(cache, "mermaid.min.js")), `mermaid (${join(cache, "mermaid.min.js")})`, fix]);

for (const [ok, name, how] of lines) console.log(ok ? `ok ${name}` : `missing ${name}: ${how}`);
// Optional: without it, Kokoro speaks.
console.log(hasPhonon() ? "ok phonon model" : `note phonon model not set up, so Kokoro speaks instead: uv run --script ${join(import.meta.dir, "phonon.py")} --setup`);
process.exit(lines.every(([ok]) => ok) ? 0 : 1);
