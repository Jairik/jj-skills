#!/usr/bin/env bun
// Renders <dir>/scene.json and its slides (HTML files or layouts) into <dir>.mp4 (dir is usually .jjx/videos/<slug>).
// Usage: bun render.ts <dir>        Then: bun check.ts <dir>
// Pipeline: Chromium captures each slide's build-in frames (and each data-cue reveal) -> Kokoro voices the narration
// (if any) -> ffmpeg holds each still, burns captions into the strip, fades between slides,
// and mixes the voice. Intermediate files and build/manifest.json go to <dir>/build/.
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { availableParallelism } from "node:os";
import { captureAll, findChromium, type Part } from "./chromium.ts";
import { expand, type LayoutFields } from "./layout.ts";
import {
  assFile, FADE, FPS, HEIGHT, MAX_ANIM, NARRATION_DELAY, parseScene, plan, sentences, SLIDE_HEIGHT, slideCues,
  STRIP, STRIP_COLOR, WIDTH, wordsAdded, type Cue,
} from "./scene.ts";

const die = (msg: string): never => {
  console.error(msg);
  process.exit(1);
};

const arg = process.argv[2];
if (!arg || process.argv.length > 3) die("usage: bun render.ts <dir>");
const dir = resolve(arg);
const out = join(dirname(dir), `${basename(dir)}.mp4`);

let scene: ReturnType<typeof parseScene> | undefined;
try {
  scene = parseScene(JSON.parse(readFileSync(join(dir, "scene.json"), "utf8")));
} catch (e) {
  die(`scene.json: ${(e as Error).message}`);
}
const { slides, narrated, voice } = scene!;
const id = (i: number) => `s${String(i + 1).padStart(2, "0")}`;
const root = realpathSync(dir);
const inside = (file: string, what: string) => {
  const path = resolve(dir, file);
  if (!existsSync(path)) die(`missing ${what}: ${file}`);
  if (!realpathSync(path).startsWith(root + sep)) die(`${what} outside the scene folder: ${file}`);
  return realpathSync(path);
};
mkdirSync(join(dir, "build"), { recursive: true });
const build = inside("build", "build folder");
// Replaces a file in build/, never writing through a link at its name.
const put = (file: string, data: string) => {
  const tmp = `${file}.tmp`;
  rmSync(tmp, { force: true });
  writeFileSync(tmp, data, { flag: "wx" });
  renameSync(tmp, file);
};
// A layout slide's page is written to build/ (layout.ts); `name` labels it in errors and the manifest.
const css = readFileSync(join(import.meta.dir, "slide.css"), "utf8");
const names = slides.map((s, i) => s.html ?? `${id(i)} (${s.layout})`);
const pages = slides.map((s, i) => {
  if (s.html) return inside(s.html, "slide file");
  let page: string | undefined;
  try {
    page = expand(s as LayoutFields, css, (f) => pathToFileURL(inside(f, "image")).href);
  } catch (e) {
    die(`scene.json: slide ${i + 1}: ${(e as Error).message}`);
  }
  const out = join(build, `${id(i)}.html`);
  put(out, page!);
  return out;
});

// 1. Frames, captured on several browsers at once. A slide with `data-cue` elements becomes one
// part per reveal; each part is timed, voiced, and checked like a slide of its own, and cuts in without a fade.
const chromium = findChromium() ?? die("no Chromium found: see PREREQUISITES.md (or set JJX_CHROMIUM)");
const jobs = pages.map((html, i) => ({ name: names[i], html, outDir: join(build, id(i)) }));
const opts = { width: WIDTH, height: SLIDE_HEIGHT, fps: FPS, css, maxAnim: MAX_ANIM, root };
let captured: Part[][] = [];
try {
  captured = await captureAll(chromium, jobs, opts, Math.floor(availableParallelism() / 2));
} catch (e) {
  die((e as Error).message);
}

type Unit = Part & { slide: number; k: number; uid: string; sentences: string[] };
const units: Unit[] = captured.flatMap((parts, i) => {
  const all = narrated ? sentences(slides[i].narration!) : [];
  return parts.map((p, k) => {
    if (k > 0 && !narrated) die(`${names[i]}: data-cue needs narration`);
    if (k > 0 && !(Number.isInteger(p.cue) && p.cue >= 2 && p.cue <= all.length))
      die(`${names[i]}: data-cue="${p.cue}" must be a sentence number from 2 to ${all.length}`);
    const next = parts[k + 1]?.cue ?? all.length + 1;
    return { ...p, slide: i, k, uid: k ? `${id(i)}.${p.cue}` : id(i), sentences: all.slice(p.cue - 1, next - 1) };
  });
});
const label = (u: Unit) => (u.k ? `${u.slide + 1}.${u.cue}` : String(u.slide + 1));

// 2. Voice (cached by text + voice, so re-rendering after a slide fix skips Kokoro)
type Voiced = { wav: string; duration: number; cues: Cue[] };
let voiced: Voiced[] | undefined;
if (narrated) {
  const items = units.map((u) => ({
    out: join(build, `${u.uid}-${Bun.hash(voice + u.sentences.join(" ")).toString(16).slice(0, 10)}.wav`),
    sentences: u.sentences,
  }));
  const todo = items.filter((it) => !existsSync(`${it.out}.json`));
  if (todo.length) {
    const job = join(build, "tts-job.json");
    put(job, JSON.stringify({ voice, items: todo }));
    const uv = Bun.which("uv") ?? die("narration needs uv: see PREREQUISITES.md");
    const r = Bun.spawnSync([uv, "run", "--quiet", "--script", join(import.meta.dir, "tts.py"), job], { stdout: "inherit", stderr: "inherit" });
    if (r.exitCode !== 0) die("narration failed (tts.py)");
  }
  voiced = items.map((it) => ({ wav: it.out, ...JSON.parse(readFileSync(`${it.out}.json`, "utf8")) }));
}

// 3. Timeline + captions
const added = units.map((u, n) => wordsAdded(n ? units[n - 1].text : "", u.text, narrated ? "" : slides[u.slide].subtitle!));
const timeline = plan(units.map((u, n) => ({ frames: u.frames, added: added[n], narration: voiced?.[n].duration, cut: u.k > 0 })));
const sec = (f: number) => +(f / FPS).toFixed(4);
const cues = timeline.slides.map((p, n) => slideCues(p, voiced ? voiced[n].cues : slides[units[n].slide].subtitle!));
cues.forEach((c, n) => {
  put(join(build, `${units[n].uid}.ass`), assFile(c));
});

// 4. Encode (cwd = build, so filter args use plain relative names)
const args = ["-y", "-hide_banner", "-loglevel", "error"];
units.forEach((u) => {
  args.push("-framerate", String(FPS), "-i", `${id(u.slide)}/${u.k}/%04d.png`);
});
voiced?.forEach((v) => {
  args.push("-i", basename(v.wav));
});
const graph: string[] = [];
timeline.slides.forEach((p, n) => {
  graph.push(
    `[${n}:v]tpad=start_mode=clone:start_duration=${sec(p.lead)}:stop_mode=clone:stop_duration=${sec(p.hold - 1 + p.tail)},` +
      `pad=${WIDTH}:${HEIGHT}:0:0:color=${STRIP_COLOR},subtitles=${units[n].uid}.ass,format=yuv420p,settb=AVTB,fps=${FPS}[v${n}]`,
  );
});
let last = "v0";
for (let n = 1; n < units.length; n++) {
  const t = slides[units[n].slide].transition ?? "fade";
  graph.push(
    units[n].k
      ? `[${last}][v${n}]concat=n=2:v=1:a=0,fps=${FPS}[x${n}]`
      : `[${last}][v${n}]xfade=transition=${t}:duration=${FADE}:offset=${sec(timeline.slides[n].start)}[x${n}]`,
  );
  last = `x${n}`;
}
const total = sec(timeline.total);
if (voiced) {
  voiced.forEach((_, n) => {
    const ms = Math.round((timeline.slides[n].holdStart / FPS + NARRATION_DELAY) * 1000);
    graph.push(`[${units.length + n}:a]adelay=${ms}:all=1[a${n}]`);
  });
  const mix = voiced.length > 1 ? `${voiced.map((_, n) => `[a${n}]`).join("")}amix=inputs=${voiced.length}:normalize=0,` : "[a0]";
  graph.push(`${mix}apad=whole_dur=${total}[aout]`);
}
args.push("-filter_complex", graph.join(";\n"), "-map", `[${last}]`);
if (voiced) args.push("-map", "[aout]", "-c:a", "aac", "-b:a", "160k");
args.push("-t", String(total), "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(FPS), "-movflags", "+faststart", out);
const ff = Bun.spawnSync(["ffmpeg", ...args], { cwd: build, stdout: "inherit", stderr: "inherit" });
if (ff.exitCode !== 0) die("ffmpeg failed");

// 5. Manifest for check.ts
const manifest = {
  video: out,
  fps: FPS,
  strip: STRIP,
  narrated,
  total,
  slides: timeline.slides.map((p, i) => ({
    slide: units[i].slide + 1,
    label: label(units[i]),
    html: names[units[i].slide],
    still: join(id(units[i].slide), String(units[i].k), `${String(units[i].frames - 1).padStart(4, "0")}.png`),
    added: added[i],
    required: +p.required.toFixed(2),
    holdStart: sec(p.holdStart),
    holdEnd: sec(p.holdEnd),
    narration: voiced ? { start: sec(p.holdStart) + NARRATION_DELAY, end: sec(p.holdStart) + NARRATION_DELAY + voiced[i].duration } : null,
    cues: cues[i].map((c) => ({ start: sec(p.start) + c.start, end: sec(p.start) + c.end, text: c.text })),
  })),
};
put(join(build, "manifest.json"), JSON.stringify(manifest, null, 2));
const reveals = units.length - slides.length;
console.log(`wrote ${out} (${total}s, ${slides.length} slides${reveals ? `, ${reveals} reveals` : ""}${narrated ? ", narrated" : ""})`);
