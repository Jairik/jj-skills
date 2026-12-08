#!/usr/bin/env bun
// Checks the tools the installed visualize-this-shi-* skills need. Usage: bun doctor.ts
// Prints `ok <tool>` or `missing <tool>: <fix>` per line; exit 1 if anything is missing.
// Narration tools only when -narrated or -youtube is installed; Mermaid only with -youtube.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { findChromium } from "./chromium.ts";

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
const installed = (name: string) => existsSync(join(import.meta.dir, "../../..", `visualize-this-shi-${name}`, "SKILL.md"));
const cache = join(process.env.HOME || homedir(), ".cache/jjx");
if (installed("narrated") || installed("youtube")) {
  lines.push([!!Bun.which("uv"), "uv (narration)", fix]);
  const kokoro = process.env.JJX_KOKORO_DIR || join(cache, "kokoro");
  const models = ["kokoro-v1.0.onnx", "voices-v1.0.bin"].every((f) => existsSync(join(kokoro, f)));
  lines.push([models, `kokoro model (${kokoro})`, fix]);
}
if (installed("youtube")) lines.push([existsSync(join(cache, "mermaid.min.js")), `mermaid (${join(cache, "mermaid.min.js")})`, fix]);

for (const [ok, name, how] of lines) console.log(ok ? `ok ${name}` : `missing ${name}: ${how}`);
process.exit(lines.every(([ok]) => ok) ? 0 : 1);
