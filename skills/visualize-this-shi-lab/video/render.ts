#!/usr/bin/env bun
// Renders a scene folder (usually .jjx/videos/<slug>) into <dir>.mp4: script.json + visuals.json, or one scene.json.
// Usage: bun render.ts <dir> [--slides] [--random-voice | --voice <name>]        Then: bun check.ts <dir>
// --slides stops once every slide is drawn: it reports what is wrong with them, and a later render reuses the frames.
// Chromium captures frames while Kokoro voices any sentence script.ts hasn't. FFmpeg holds the stills and adds
// captions, transitions and the voice. Intermediates go in build/.
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { availableParallelism } from "node:os";
import { findChromium } from "./chromium.ts";
import { captureLayouts } from "./capture-cache.ts";
import { encode } from "./encode.ts";
import { expand, type LayoutFields } from "./layout.ts";
import { animate, flight, placeCues } from "./motion.ts";
import {
  assFile, FPS, MAX_ANIM, NARRATION_DELAY, parseScene, plan, sentences, spoken, SLIDE_HEIGHT, slideCues, STRIP, WIDTH, words, wordsAdded,
} from "./scene.ts";
import { loadScene } from "./script.ts";
import { THEMES } from "./themes.ts";
import { openBuild, pickVoice, put, speech, track, voiceArgs, voiceSentences } from "./voice.ts";

function die(msg: string): never {
  console.error(msg);
  process.exit(1);
}
function attempt<T>(f: () => T, prefix = ""): T {
  try {
    return f();
  } catch (e) {
    die(prefix + (e as Error).message);
  }
}

const { dir, random, flag, on } = attempt(() => voiceArgs(process.argv.slice(2), "render.ts", ["--slides"]));
const slidesOnly = on.has("--slides");
const out = join(dirname(dir), `${basename(dir)}.mp4`);
const { scene, set, notes } = attempt(() => {
  const { raw, notes } = loadScene(dir);
  return { scene: parseScene(raw), set: (raw as { voice?: string }).voice, notes };
}, "scene: ");
const { slides, narrated, say } = scene;
const id = (i: number) => `s${String(i + 1).padStart(2, "0")}`;
const { root, build } = attempt(() => openBuild(dir));
const inside = (file: string, what: string) => {
  const path = resolve(dir, file);
  if (!existsSync(path)) throw new Error(`missing ${what}: ${file}`);
  if (!realpathSync(path).startsWith(root + sep)) throw new Error(`${what} outside the scene folder: ${file}`);
  return realpathSync(path);
};

// 1. Pages. A layout slide's page is written to build/ (layout.ts); `name` labels it in errors and the manifest.
// Slides load files only from the scene folder, so the fonts are copied in.
mkdirSync(join(build, "fonts"), { recursive: true });
if (!realpathSync(join(build, "fonts")).startsWith(root + sep)) die("fonts folder outside the scene folder");
for (const f of ["inter.woff2", "jetbrains-mono.woff2", "space-grotesk.woff2", "source-serif.woff2"]) if (!existsSync(join(build, "fonts", f))) copyFileSync(join(import.meta.dir, "fonts", f), join(build, "fonts", f));
const theme = THEMES[scene.theme];
const css = `${readFileSync(join(import.meta.dir, "slide.css"), "utf8")}\n${theme.css}`.replaceAll("JJX_FONTS", pathToFileURL(join(build, "fonts")).href);
const names = slides.map((s, i) => s.html ?? `${id(i)} (${s.layout})`);
const spokenLines = slides.map((s) => sentences(s.narration ?? ""));
const cueProblem = (i: number, cue: number) => {
  if (!narrated) return `${names[i]}: data-cue needs narration`;
  if (!(Number.isInteger(cue) && cue >= 2 && cue <= spokenLines[i].length)) return `${names[i]}: data-cue="${cue}" must be a sentence number from 2 to ${spokenLines[i].length}`;
};
// Voice. Only the `live` style draws with sentence lengths, so only it waits for the voice before drawing;
// --slides estimates them.
const motions = slides.map((s) => s.motion ?? scene.motion);
const voicing = narrated && !slidesOnly;
const { voice, lang } = voicing ? pickVoice(build, { flag, random, set }) : { voice: "", lang: "" };
if (voicing) console.log(`voice: ${voice}${lang === "en-gb" ? " (en-gb)" : ""}`);
const speaking = voicing ? voiceSentences(build, spokenLines.flat(), { voice, lang, say }) : Promise.resolve(undefined);
speaking.catch(() => {}); // reported with the capture's result below
const lengths = voicing && motions.some((m) => m !== "reveal") ? await speaking.catch((e) => die(String(e))) : undefined;
const said = (line: string) => lengths?.get(line)?.duration ?? words(line).length / 2.8;
// When the voice reaches written word k of a sentence. `say` can turn one word into several.
const wordAt = (line: string, k: number) => {
  const at = k ? spoken(line.split(/\s+/).slice(0, k).join(" "), say).split(/\s+/).length : 0;
  return NARRATION_DELAY + (lengths?.get(line)?.words[at] ?? at / 2.8);
};
const sections = [...new Set(slides.map((s) => s.part).filter((p) => p !== undefined))];

// Report every bad slide at once, so one fix pass is enough.
const problems: string[] = [];
const pages = slides.map((s, i) => {
  try {
    if (s.html) return inside(s.html, "slide file");
    const drawn = expand(s as LayoutFields, css, (f) => pathToFileURL(inside(f, "image")).href, { parts: sections, at: sections.indexOf(s.part!) });
    const { page, times } = placeCues(drawn, spokenLines[i], wordAt, motions[i] === "reveal" || !narrated);
    const cues = new Set(Array.from(page.matchAll(/ data-cue="(\d+)(?:\.\d+)?"/g), (m) => Number(m[1])).filter((n) => n > 1));
    for (const cue of cues) {
      const wrong = cueProblem(i, cue);
      if (wrong) problems.push(wrong);
    }
    const still = spokenLines[i].map((_, k) => k + 1).filter((k) => k > 1 && !cues.has(k));
    if (still.length && motions[i] === "reveal") notes.push(`slide ${i + 1}: nothing appears on sentence ${still.join(", ")}`);
    put(join(build, `${id(i)}.html`), animate(page, narrated ? motions[i] : "reveal", spokenLines[i].map(said), times));
    return join(build, `${id(i)}.html`);
  } catch (e) {
    problems.push(`slide ${i + 1}: ${(e as Error).message}`);
    return "";
  }
});
if (problems.length) die(problems.join("\n"));
for (const note of notes) console.log(`note: ${note}`);

// 2. Frames and voice together, captured on several browsers at once. A slide with `data-cue` elements becomes one
// part per reveal; each part is timed, voiced, and checked like a slide of its own, and cuts in without a fade.
const chromium = findChromium() ?? die("no Chromium found: see PREREQUISITES.md (or set JJX_CHROMIUM)");
// Only generated slides without external assets can reuse a previous capture.
const jobs = pages.map((html, i) => ({
  name: names[i], html, outDir: join(build, id(i)),
  cacheable: !!slides[i].layout && ![...(slides[i].columns ?? []), ...(slides[i].panels ?? [])].some((part) => part.src !== undefined),
}));
const opts = { width: WIDTH, height: SLIDE_HEIGHT, fps: FPS, css, maxAnim: MAX_ANIM, root };
// Let both finish cleanup even if one of them fails.
const [capture, spoke] = await Promise.allSettled([
  captureLayouts(chromium, jobs, opts, Math.floor(availableParallelism() / 2)),
  speaking,
]);
if (capture.status === "rejected") die(String(capture.reason));
if (spoke.status === "rejected") die(String(spoke.reason));
const voiced = spoke.value;
const units = capture.value.flatMap((parts, slide) => parts.map((part, k) => {
  const wrong = k > 0 && cueProblem(slide, part.cue);
  if (wrong) die(wrong);
  // A reveal starts a new part. Sentences without a reveal share the part before them.
  const lines = spokenLines[slide].slice(part.cue - 1, (parts[k + 1]?.cue ?? spokenLines[slide].length + 1) - 1);
  return {
    ...part, slide, k, uid: k ? `${id(slide)}.${part.cue}` : id(slide), label: k ? `${slide + 1}.${part.cue}` : String(slide + 1),
    speech: voiced ? speech(lines, voiced) : undefined,
  };
}));
if (slidesOnly) {
  console.log(`slides ok: ${slides.length} slides, ${units.length - slides.length} reveals`);
  process.exit(0);
}

// The `map` style flies from slide to slide over a canvas of every slide's finished picture.
const last = (parts: { frames: number }[], slide: number) => join(build, id(slide), String(parts.length - 1), `${String(parts[parts.length - 1].frames - 1).padStart(4, "0")}.png`);
const stills = capture.value.map((parts, i) => pathToFileURL(last(parts, i)).href);
const flying = slides.map((_, i) => i).filter((i) => i > 0 && motions[i] === "map");
const flights = new Map<number, number>();
if (flying.length) {
  const legs = flying.map((i) => {
    // It lands on the slide as it first appears, before anything has moved.
    const html = join(build, `fly-${id(i)}.html`);
    put(html, flight(stills.map((src, k) => (k === i ? pathToFileURL(join(build, id(i), "0", "0000.png")).href : src)), i - 1, i));
    return { name: `flight to slide ${i + 1}`, html, outDir: join(build, `fly-${id(i)}`), cacheable: false };
  });
  const flown = await captureLayouts(chromium, legs, opts, Math.floor(availableParallelism() / 2)).catch((e) => die(String(e)));
  flown.forEach((parts, k) => {
    flights.set(flying[k], parts[0].frames);
  });
}

// 3. Timeline + captions
const added = units.map((u, n) => wordsAdded(n ? units[n - 1].text : "", u.text, narrated ? "" : slides[u.slide].subtitle!));
const timeline = plan(units.map((u, n) => ({ frames: u.frames, added: added[n], narration: u.speech?.duration, cut: u.k > 0, lead: u.k ? undefined : flights.get(u.slide) })));
const sec = (f: number) => +(f / FPS).toFixed(4);
const cues = timeline.slides.map((p, n) => slideCues(p, units[n].speech?.cues ?? slides[units[n].slide].subtitle!));
cues.forEach((c, n) => {
  put(join(build, `${units[n].uid}.ass`), assFile(c, theme.caption));
});
const total = sec(timeline.total);

// 4. Encode
if (voiced) track(join(build, "narration.wav"), total, units.map((u, n) => ({ voice: sec(timeline.slides[n].voice), cues: u.speech!.cues })), voiced);
const encoder = await encode(build, units.map((u, n) => ({
  uid: u.uid, frames: `${id(u.slide)}/${u.k}`, count: u.frames, plan: timeline.slides[n], cues: cues[n], transition: slides[u.slide].transition ?? "fade",
  flight: !u.k && flights.has(u.slide) ? `fly-${id(u.slide)}/0` : undefined,
})), voiced ? "narration.wav" : undefined, total, out, theme.strip).catch((e) => die(e.message));
console.log("encoder:", encoder);

// 5. Manifest for check.ts
const manifest = {
  video: out,
  fps: FPS,
  strip: STRIP,
  narrated,
  ...(voiced ? { voice: [...voiced.values()][0].voice } : {}),
  total,
  slides: timeline.slides.map((p, i) => ({
    slide: units[i].slide + 1,
    label: units[i].label,
    html: names[units[i].slide],
    still: join(id(units[i].slide), String(units[i].k), `${String(units[i].frames - 1).padStart(4, "0")}.png`),
    added: added[i],
    required: +p.required.toFixed(2),
    start: sec(p.start + p.lead),
    holdStart: sec(p.holdStart),
    holdEnd: sec(p.holdEnd),
    narration: units[i].speech ? { start: sec(p.voice), end: sec(p.voice) + units[i].speech!.duration } : null,
    cues: cues[i].map((c) => ({ start: sec(p.start) + c.start, end: sec(p.start) + c.end, text: c.text })),
  })),
};
put(join(build, "manifest.json"), JSON.stringify(manifest, null, 2));
const reveals = units.length - slides.length;
console.log(`wrote ${out} (${total}s, ${slides.length} slides${reveals ? `, ${reveals} reveals` : ""}${narrated ? ", narrated" : ""})`);
