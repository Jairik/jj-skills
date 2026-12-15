#!/usr/bin/env bun
// Renders <dir>/scene.json and its slides (HTML files or layouts) into <dir>.mp4 (dir is usually .jjx/videos/<slug>).
// Usage: bun render.ts <dir> [--random-voice | --voice <name>]        Then: bun check.ts <dir>
// Chromium captures frames while Kokoro voices layout slides. Custom HTML supplies cues at capture time.
// FFmpeg holds the stills, adds captions and transitions, and mixes the voice. Intermediates go in build/.
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { availableParallelism } from "node:os";
import { encode, synthesize } from "./acceleration.ts";
import { findChromium, type Part } from "./chromium.ts";
import { captureLayouts } from "./capture-cache.ts";
import { expand, type LayoutFields } from "./layout.ts";
import {
  assFile, FADE, FPS, HEIGHT, MAX_ANIM, NARRATION_DELAY, parseScene, plan, sentences, spoken, SLIDE_HEIGHT, slideCues,
  STRIP, STRIP_COLOR, WIDTH, wordsAdded, type Cue,
} from "./scene.ts";

function die(msg: string): never {
  console.error(msg);
  process.exit(1);
}

const usage = "usage: bun render.ts <dir> [--random-voice | --voice <name>]";
const argv = process.argv.slice(2);
const arg = argv.shift();
if (!arg || arg.startsWith("--")) die(usage);
let randomVoice = false;
let voiceFlag: string | undefined;
while (argv.length) {
  const flag = argv.shift();
  if (flag === "--random-voice") randomVoice = true;
  else if (flag === "--voice") {
    voiceFlag = argv.shift();
    if (!voiceFlag || voiceFlag.startsWith("--")) die("--voice needs a Kokoro voice name");
  } else die(`unknown argument: ${flag}\n${usage}`);
}
const dir = resolve(arg);
const out = join(dirname(dir), `${basename(dir)}.mp4`);

let raw: unknown;
let scene: ReturnType<typeof parseScene> | undefined;
try {
  raw = JSON.parse(readFileSync(join(dir, "scene.json"), "utf8"));
  scene = parseScene(raw);
} catch (e) {
  die(`scene.json: ${(e as Error).message}`);
}
const { slides, narrated, say } = scene;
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
// One random voice per video (build/voice.txt), so rerenders keep the same voice.
const RANDOM_VOICES = ["am_onyx", "am_adam", "am_liam", "af_heart", "am_santa", "bm_george"];
function pickVoice() {
  const remembered = join(build, "voice.txt");
  if (lstatSync(remembered, { throwIfNoEntry: false })?.isFile()) {
    const saved = readFileSync(remembered, "utf8").trim();
    if (RANDOM_VOICES.includes(saved)) return saved;
  }
  const picked = RANDOM_VOICES[Math.floor(Math.random() * RANDOM_VOICES.length)];
  put(remembered, `${picked}\n`);
  return picked;
}
const choose = randomVoice && narrated && (raw as { voice?: string }).voice === undefined;
const voice = voiceFlag ?? (choose ? pickVoice() : scene.voice);
const lang = voice === "bm_george" ? "en-gb" : "en-us";
if (narrated) console.log(`voice: ${voice}${lang === "en-gb" ? " (en-gb)" : ""}`);

// A layout slide's page is written to build/ (layout.ts); `name` labels it in errors and the manifest.
const css = readFileSync(join(import.meta.dir, "slide.css"), "utf8");
const names = slides.map((s, i) => s.html ?? `${id(i)} (${s.layout})`);
// Only generated layouts have static, escaped markup with a known cue format.
const layoutCues: number[][] = [];
const pages = slides.map((s, i) => {
  if (s.html) return inside(s.html, "slide file");
  let page: string;
  try {
    page = expand(s as LayoutFields, css, (f) => pathToFileURL(inside(f, "image")).href);
  } catch (e) {
    die(`scene.json: slide ${i + 1}: ${(e as Error).message}`);
  }
  const out = join(build, `${id(i)}.html`);
  const reveals = Array.from(page.matchAll(/ data-cue="(\d+)"/g), (m) => Number(m[1]));
  layoutCues[i] = [1, ...new Set(reveals)].sort((a, b) => a - b);
  put(out, page);
  return out;
});

// 1. Frames, captured on several browsers at once. A slide with `data-cue` elements becomes one
// part per reveal; each part is timed, voiced, and checked like a slide of its own, and cuts in without a fade.
const chromium = findChromium() ?? die("no Chromium found: see PREREQUISITES.md (or set JJX_CHROMIUM)");
// Only generated slides without external assets can reuse a previous capture.
const jobs = pages.map((html, i) => ({
  name: names[i], html, outDir: join(build, id(i)),
  cacheable: !!slides[i].layout && !slides[i].columns?.some((column) => column.src !== undefined),
}));
const opts = { width: WIDTH, height: SLIDE_HEIGHT, fps: FPS, css, maxAnim: MAX_ANIM, root };
// A reveal starts a new clip. Sentences without a reveal share the previous clip.
function clips(i: number, cues: number[]) {
  const all = sentences(slides[i].narration ?? "");
  return cues.map((cue, k) => {
    if (k > 0 && !narrated) die(`${names[i]}: data-cue needs narration`);
    if (k > 0 && !(Number.isInteger(cue) && cue >= 2 && cue <= all.length))
      die(`${names[i]}: data-cue="${cue}" must be a sentence number from 2 to ${all.length}`);
    const uid = k ? `${id(i)}.${cue}` : id(i);
    const lines = all.slice(cue - 1, (cues[k + 1] ?? all.length + 1) - 1);
    // Content-addressed: the same voice and sentences reuse one clip wherever they appear.
    const said = lines.map((line) => spoken(line, say));
    const hash = Bun.hash(JSON.stringify([voice, lang, lines, said])).toString(16);
    return { slide: i, k, uid, out: join(build, `narr-${hash}.wav`), sentences: lines, spoken: said };
  });
}

// 2. Start narration alongside capture when every reveal is known in advance.
type Clip = ReturnType<typeof clips>[number];
// A cached clip is usable only when its cue file still lists exactly these sentences.
function cached(it: Clip) {
  try {
    const wav = lstatSync(it.out);
    if (!wav.isFile() || !lstatSync(`${it.out}.json`).isFile()) return false;
    const meta = JSON.parse(readFileSync(`${it.out}.json`, "utf8")) as { duration: number; cues: Cue[] };
    // tts.py writes 24 kHz mono PCM16 with a 44-byte WAV header.
    return wav.size === 44 + 2 * Math.round(meta.duration * 24000) && meta.duration > 0 && meta.cues.length === it.sentences.length &&
      meta.cues.every((c, k) => c.text === it.sentences[k] && c.start >= 0 && c.end > c.start && c.end <= meta.duration);
  } catch {
    return false;
  }
}
async function narrate(items: Clip[]) {
  const todo = new Map<string, Clip>();
  for (const it of items) if (!todo.has(it.out) && !cached(it)) todo.set(it.out, it);
  if (!todo.size) return;
  // A partial cache entry must not redirect the Python writer through a stale link.
  for (const item of todo.values()) {
    rmSync(item.out, { force: true });
    rmSync(`${item.out}.json`, { force: true });
  }
  const job = join(build, "tts-job.json");
  put(job, JSON.stringify({ voice, lang, items: [...todo.values()].map(({ out, sentences, spoken }) => ({ out, sentences, spoken })) }));
  await synthesize(job);
}

const early = narrated && slides.every((s) => s.layout) ? layoutCues.flatMap((cues, i) => clips(i, cues)) : [];
// Let both processes finish cleanup even if one of them fails.
const [capture, speech] = await Promise.allSettled([
  captureLayouts(chromium, jobs, opts, Math.floor(availableParallelism() / 2)),
  narrate(early),
]);
if (capture.status === "rejected") die(String(capture.reason));
if (speech.status === "rejected") die(String(speech.reason));
const units = capture.value.flatMap((parts, i) => {
  const group = clips(i, parts.map((p) => p.cue));
  return parts.map((part, k) => ({ ...part, ...group[k] }));
});
const label = (u: Clip & Part) => (u.k ? `${u.slide + 1}.${u.cue}` : String(u.slide + 1));

type Voiced = { wav: string; duration: number; cues: Cue[] };
let voiced: Voiced[] | undefined;
if (narrated) {
  // The browser is authoritative for dynamic HTML. Static clips are already cached.
  await narrate(units);
  voiced = units.map((it) => ({ ...JSON.parse(readFileSync(`${it.out}.json`, "utf8")), wav: it.out }));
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
    // Convert each source frame once before duplicating it for the hold and transitions.
    `[${n}:v]format=yuv444p,tpad=start_mode=clone:start_duration=${sec(p.lead)}:stop_mode=clone:stop_duration=${sec(p.hold - 1 + p.tail)},` +
      `pad=${WIDTH}:${HEIGHT}:0:0:color=${STRIP_COLOR},subtitles=${units[n].uid}.ass,settb=AVTB,fps=${FPS}[v${n}]`,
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
args.push("-t", String(total), "-r", String(FPS));
console.log("encoder:", encode(build, args, out));

// 5. Manifest for check.ts
const manifest = {
  video: out,
  fps: FPS,
  strip: STRIP,
  narrated,
  ...(narrated ? { voice } : {}),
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
