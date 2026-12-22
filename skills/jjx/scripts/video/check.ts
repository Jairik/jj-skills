#!/usr/bin/env bun
// Checks a rendered video against the measurable rules. Usage: bun check.ts <dir>  (after render.ts)
// - at most 24 slides, landscape, a voice track only when narrated
// - each hold, measured by matching the file's frames to the slide's still (not a still-frame
//   detector) within its planned hold, is at least one second per three added words (narrated: or one second past the voice)
// - narrated: each slide's voice is heard during its narration, and plays between its start and the end of its measured hold
// - every caption cue shows in the strip below the slide, at the middle of its time on the hold (the last one near its end)
// Writes every cue frame and a contact sheet of the last frame per slide to build/check/. Exit 1 on failure.
// A slide with data-cue reveals has a row per part: 2, then 2.3 from its third sentence.
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { frameDistance, hasCaption, MATCH, MAX_SLIDES, holdMeter, READ_EXTRA, SLIDE_HEIGHT, soundSpans, soundWithin, STRIP, WIDTH } from "./scene.ts";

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

function ff(args: string[], stdin?: Buffer): Buffer {
  const r = Bun.spawnSync(["ffmpeg", "-v", "error", ...args], { stdin, maxBuffer: 2 ** 31 });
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
// Match render.ts's RGB -> YUV444 -> YUV420 conversion, including saturated screenshot edges.
// H.264 frames decode with their color samples at "left"; a reference without that differs at every saturated edge.
const stills = m.slides.map((s: any) => readFileSync(join(build, s.still)));
const data = ff(["-f", "image2pipe", "-c:v", "png", "-i", "-", "-vf", `format=yuv444p,format=yuv420p,setparams=chroma_location=left,${rgb}`, "-f", "rawvideo", "-"], Buffer.concat(stills));
if (data.length !== size * stills.length) throw new Error("could not decode every reference still");
const refs = stills.map((_: Buffer, i: number) => data.subarray(i * size, (i + 1) * size));
for (let i = 1; i < refs.length; i++)
  if (frameDistance(refs[i - 1], refs[i]) < MATCH) problems.push(`slides ${m.slides[i - 1].label} and ${m.slides[i].label} look the same; drop one or change the picture`);
const planned = m.slides.map((s: any): [number, number] => [Math.round(s.holdStart * fps), Math.round(s.holdEnd * fps)]);
// Compare each frame while FFmpeg decodes the next one. Pipe chunks can split a pixel or frame.
const { push, holds } = holdMeter(refs, planned);
const decoder = Bun.spawn(["ffmpeg", "-v", "error", "-i", video,
  "-vf", `crop=${WIDTH}:${SLIDE_HEIGHT}:0:0,${rgb}`, "-f", "rawvideo", "-"], { stdout: "pipe", stderr: "inherit" });
const frame = new Uint8Array(size);
let used = 0;
for await (const chunk of decoder.stdout) {
  for (let offset = 0; offset < chunk.length;) {
    const take = Math.min(size - used, chunk.length - offset);
    frame.set(chunk.subarray(offset, offset + take), used);
    offset += take;
    used += take;
    if (used === size) {
      push(frame);
      used = 0;
    }
  }
}
if (await decoder.exited !== 0 || used) throw new Error("incomplete video decode");

rmSync(join(build, "check"), { recursive: true, force: true });
mkdirSync(join(build, "check"), { recursive: true });
const lastFrames = new Map<number, string>();
// Limit simultaneous seeks and keep reports and the contact sheet in playback order.
const rows: string[] = [];
const concurrency = Math.min(8, Math.max(1, Math.floor(availableParallelism() / 2)));
async function inspect(s: any, i: number) {
  const run = holds[i];
  // A voiced picture is explained while it moves, so its time counts from its start; its still has to show, too.
  const hold = run ? (s.narration ? run[1] / fps - s.start : (run[1] - run[0]) / fps) : 0;
  const notes: string[] = [];
  const need = Math.min(s.added / 3, s.narration ? s.narration.end - s.narration.start + READ_EXTRA : Infinity);
  if (!run) notes.push("never fully on screen");
  else if (hold + 1e-6 < need) notes.push(`hold ${hold.toFixed(2)}s < ${need.toFixed(2)}s for ${s.added} words`);
  const [a, b] = run ? [s.narration ? s.start : run[0] / fps, run[1] / fps] : [s.start, s.holdEnd];
  if (s.narration && sound) {
    const { start, end } = s.narration;
    const heard = soundWithin(sound, start, end);
    if (heard < (end - start) / 2) notes.push(`no voice in its narration ${start.toFixed(2)}-${end.toFixed(2)}s (${heard.toFixed(2)}s heard)`);
    const slack = 1 / fps;
    if (run && (start < a - slack || end > b + slack)) notes.push(`voice ${start.toFixed(2)}-${end.toFixed(2)}s outside hold ${a.toFixed(2)}-${b.toFixed(2)}s`);
  }
  const id = `s${String(s.slide).padStart(2, "0")}${s.label.includes(".") ? s.label.slice(s.label.indexOf(".")) : ""}`;
  let lastFrame: string | undefined;
  for (const [k, c] of s.cues.entries()) {
    const [from, to] = [Math.max(c.start, a), Math.min(c.end, b)];
    if (from >= to) {
      notes.push(`caption ${k + 1} is never up during the hold`);
      continue;
    }
    // Parts light up as they are said, so a part's last frame is taken at its end, when all of it shows.
    const t = k === s.cues.length - 1 ? Math.max((from + to) / 2, to - 3 / fps) : (from + to) / 2;
    // Seek once for both the full-resolution caption strip and the review PNG.
    const png = join(build, "check", `${id}-${k + 1}.png`);
    const seek = Bun.spawn(["ffmpeg", "-v", "error", "-y", "-threads", "2", "-filter_threads", "1", "-ss", String(t), "-i", video,
      "-frames:v", "1", "-vf", `crop=${WIDTH}:${STRIP}:0:${SLIDE_HEIGHT},format=gray`, "-f", "rawvideo", "-",
      "-frames:v", "1", "-vf", "scale=640:-2", "-threads", "1", png], { stdout: "pipe", stderr: "inherit" });
    const strip = await Bun.readableStreamToBytes(seek.stdout);
    if (await seek.exited !== 0) throw new Error(`caption seek failed at ${t}s`);
    if (!hasCaption(strip)) notes.push(`no caption ${k + 1} in the strip at ${t.toFixed(2)}s`);
    if (strip.length) lastFrame = png;
  }
  if (!s.cues.length) notes.push("no caption");
  const voice = s.narration ? `${(s.narration.end - s.narration.start).toFixed(1)}s` : "-";
  const row = `${s.label.padStart(5)}  ${String(s.added).padStart(5)}  ${s.required.toFixed(1).padStart(5)}s  ${hold.toFixed(1).padStart(5)}s  ${voice.padStart(5)}  ${notes.length ? "FAIL" : "ok"}`;
  return { s, row, notes, lastFrame };
}
for (let i = 0; i < m.slides.length; i += concurrency) {
  const batch = m.slides.slice(i, i + concurrency).map((s: any, k: number) => inspect(s, i + k));
  for (const { s, row, notes, lastFrame } of await Promise.all(batch)) {
    rows.push(row);
    for (const note of notes) problems.push(`slide ${s.label}: ${note}`);
    if (lastFrame) lastFrames.set(s.slide, lastFrame);
  }
}

// Narrated: every stretch of sound in the file falls inside some slide's measured hold
if (sound) {
  const slack = 2 / fps;
  for (const [a, b] of sound) {
    const inside = holds.some((r, i) => r && a >= m.slides[i].start - slack && b <= r[1] / fps + slack);
    if (!inside) problems.push(`voice at ${a.toFixed(2)}-${b.toFixed(2)}s plays outside every slide's hold`);
  }
}

console.log(`${video}: ${duration.toFixed(1)}s, ${slideCount} slides${m.slides.length > slideCount ? ` (${m.slides.length} parts)` : ""}${m.narrated ? ", narrated" : ""}`);
console.log("slide  words  needs   hold  voice");
console.log(rows.join("\n"));
// The manifest is in playback order, including multiple captions within one reveal.
if (lastFrames.size) {
  const sheet = join(build, "check", "contact.png");
  const grid = `${Math.min(2, lastFrames.size)}x${Math.ceil(lastFrames.size / 2)}`;
  const images = Array.from(lastFrames.values(), path => readFileSync(path));
  ff(["-y", "-f", "image2pipe", "-c:v", "png", "-i", "-", "-vf", `tile=${grid}:padding=2`, "-frames:v", "1", sheet], Buffer.concat(images));
  console.log(`contact sheet: ${sheet}`);
}
console.log(`frames to look at: ${join(build, "check")}/`);
if (problems.length) {
  console.log(problems.map((p) => `FAIL ${p}`).join("\n"));
  process.exit(1);
}
console.log("PASS");
