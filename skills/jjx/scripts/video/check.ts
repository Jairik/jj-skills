#!/usr/bin/env bun
// Checks a rendered video against the measurable rules. Usage: bun check.ts <dir>  (after render.ts)
// - at most 10 slides, landscape, a voice track only when narrated
// - each hold, measured by matching the file's frames to the slide's still (not a still-frame
//   detector) within its planned hold, is at least one second per three added words
// - narrated: each slide's voice is heard during its narration, and plays inside its measured hold
// - every caption cue shows in the strip below the slide, at the middle of its time on the hold
// Writes one frame per cue, at those same times and at chat size, to <dir>/build/check/. Exit 1 on any failure.
// A slide with data-cue reveals has a row per part: 2, then 2.3 from its third sentence.
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { frameDistance, hasCaption, MATCH, MAX_SLIDES, measureHolds, SLIDE_HEIGHT, soundSpans, soundWithin, STRIP, WIDTH } from "./scene.ts";

const arg = process.argv[2];
if (!arg || process.argv.length > 3) {
  console.error("usage: bun check.ts <dir>");
  process.exit(1);
}
const dir = resolve(arg);
const build = join(dir, "build");
let m: any;
try {
  m = JSON.parse(readFileSync(join(build, "manifest.json"), "utf8"));
} catch {
  console.error(`no ${join(build, "manifest.json")}: run render.ts first`);
  process.exit(1);
}
const video: string = m.video;
const fps: number = m.fps;
const problems: string[] = [];

function ff(args: string[]): Buffer {
  const r = Bun.spawnSync(["ffmpeg", "-v", "error", ...args], { maxBuffer: 2 ** 31 });
  if (r.exitCode !== 0) throw new Error(`ffmpeg ${args.join(" ")}: ${r.stderr.toString()}`);
  return r.stdout;
}

// File-level facts
const probe = JSON.parse(
  Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", video]).stdout.toString() || "{}",
);
const vstream = probe.streams?.find((s: any) => s.codec_type === "video");
const hasAudio = probe.streams?.some((s: any) => s.codec_type === "audio");
const duration = Number(probe.format?.duration ?? 0);
if (!vstream) {
  console.error(`not a video: ${video}`);
  process.exit(1);
}
const slideCount = new Set(m.slides.map((s: any) => s.slide)).size;
if (vstream.width <= vstream.height) problems.push(`not landscape: ${vstream.width}x${vstream.height}`);
if (slideCount > MAX_SLIDES) problems.push(`${slideCount} slides; at most ${MAX_SLIDES}`);
if (Math.abs(duration - m.total) > 0.2) problems.push(`duration ${duration.toFixed(2)}s, expected ${m.total}s`);
if (m.narrated && !hasAudio) problems.push("narrated, but the file has no audio");
if (!m.narrated && hasAudio) problems.push("silent video has an audio track");

// Stretches of sound, for the voice checks
let sound: [number, number][] | undefined;
if (m.narrated && hasAudio) {
  const r = Bun.spawnSync(["ffmpeg", "-hide_banner", "-i", video, "-af", "silencedetect=noise=-45dB:d=0.15", "-vn", "-f", "null", "-"]);
  if (r.exitCode === 0) sound = soundSpans(r.stderr.toString(), duration);
  else problems.push(`audio analysis failed: ${r.stderr.toString().trim().split("\n").pop()}`);
}

// Holds: match every frame's slide area to each slide's still, in color
const [w, h] = [480, Math.round((480 * SLIDE_HEIGHT) / WIDTH)];
const size = w * h * 3;
const rgb = `scale=${w}:${h}:flags=area,format=rgb24`;
const raw = ff(["-i", video, "-vf", `crop=${WIDTH}:${SLIDE_HEIGHT}:0:0,${rgb}`, "-f", "rawvideo", "-"]);
const frames = Array.from({ length: Math.floor(raw.length / size) }, (_, i) => new Uint8Array(raw.buffer, raw.byteOffset + i * size, size));
// Same color path as the video (RGB -> limited-range YUV 4:2:0 -> RGB) so stills and frames compare.
const refs = m.slides.map((s: any) => new Uint8Array(ff(["-i", join(build, s.still), "-vf", `format=yuv420p,${rgb}`, "-f", "rawvideo", "-"])));
for (let i = 1; i < refs.length; i++)
  if (frameDistance(refs[i - 1], refs[i]) < MATCH) problems.push(`slides ${m.slides[i - 1].label} and ${m.slides[i].label} look the same; drop one or change the picture`);
const planned = m.slides.map((s: any): [number, number] => [Math.round(s.holdStart * fps), Math.round(s.holdEnd * fps)]);
const holds = measureHolds(frames, refs, planned);

const strip = (t: number) => ff(["-ss", String(t), "-i", video, "-frames:v", "1", "-vf", `crop=${WIDTH}:${STRIP}:0:${SLIDE_HEIGHT},format=gray`, "-f", "rawvideo", "-"]);

rmSync(join(build, "check"), { recursive: true, force: true });
mkdirSync(join(build, "check"), { recursive: true });
const rows: string[] = [];
m.slides.forEach((s: any, i: number) => {
  const run = holds[i];
  const hold = run ? (run[1] - run[0]) / fps : 0;
  const notes: string[] = [];
  if (!run) notes.push("never fully on screen");
  else if (hold + 1e-6 < s.added / 3) notes.push(`hold ${hold.toFixed(2)}s < ${(s.added / 3).toFixed(2)}s for ${s.added} words`);
  const [a, b] = run ? [run[0] / fps, run[1] / fps] : [s.holdStart, s.holdEnd];
  if (s.narration && sound) {
    const { start, end } = s.narration;
    const heard = soundWithin(sound, start, end);
    if (heard < (end - start) / 2) notes.push(`no voice in its narration ${start.toFixed(2)}-${end.toFixed(2)}s (${heard.toFixed(2)}s heard)`);
    const slack = 1 / fps;
    if (run && (start < a - slack || end > b + slack)) notes.push(`voice ${start.toFixed(2)}-${end.toFixed(2)}s outside hold ${a.toFixed(2)}-${b.toFixed(2)}s`);
  }
  const id = `s${String(s.slide).padStart(2, "0")}${s.label.includes(".") ? s.label.slice(s.label.indexOf(".")) : ""}`;
  s.cues.forEach((c: any, k: number) => {
    const [from, to] = [Math.max(c.start, a), Math.min(c.end, b)];
    if (from >= to) {
      notes.push(`caption ${k + 1} is never up during the hold`);
      return;
    }
    const t = (from + to) / 2;
    if (!hasCaption(strip(t))) notes.push(`no caption ${k + 1} in the strip at ${t.toFixed(2)}s`);
    ff(["-y", "-ss", String(t), "-i", video, "-frames:v", "1", "-vf", "scale=640:-2", join(build, "check", `${id}-${k + 1}.png`)]);
  });
  if (!s.cues.length) notes.push("no caption");
  for (const x of notes) problems.push(`slide ${s.label}: ${x}`);
  const voice = s.narration ? `${(s.narration.end - s.narration.start).toFixed(1)}s` : "-";
  rows.push(`${s.label.padStart(5)}  ${String(s.added).padStart(5)}  ${s.required.toFixed(1).padStart(5)}s  ${hold.toFixed(1).padStart(5)}s  ${voice.padStart(5)}  ${notes.length ? "FAIL" : "ok"}`);
});

// Narrated: every stretch of sound in the file falls inside some slide's measured hold
if (sound) {
  const slack = 2 / fps;
  for (const [a, b] of sound) {
    const inside = holds.some((r) => r && a >= r[0] / fps - slack && b <= r[1] / fps + slack);
    if (!inside) problems.push(`voice at ${a.toFixed(2)}-${b.toFixed(2)}s plays outside every slide's hold`);
  }
}

console.log(`${video}: ${duration.toFixed(1)}s, ${slideCount} slides${m.slides.length > slideCount ? ` (${m.slides.length} parts)` : ""}${m.narrated ? ", narrated" : ""}`);
console.log("slide  words  needs   hold  voice");
console.log(rows.join("\n"));
console.log(`frames to look at: ${join(build, "check")}/`);
if (problems.length) {
  console.log(problems.map((p) => `FAIL ${p}`).join("\n"));
  process.exit(1);
}
console.log("PASS");
