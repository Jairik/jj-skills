// Pure parts of the video renderer: scene validation, word counts, timeline, captions,
// and hold measurement. render.ts and check.ts do the I/O. See SCENE.md.
import { LAYOUTS, type LayoutFields } from "./layout.ts";
import { MOTIONS } from "./motion.ts";
import { THEMES } from "./themes.ts";

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const STRIP = 120; // caption strip under the slide
export const SLIDE_HEIGHT = HEIGHT - STRIP;
export const FADE = 0.5; // transition between slides, seconds
export const MAX_SLIDES = 24; // long-form videos; the skill keeps short ones to ten
export const MAX_ANIM = 15; // motion cap, seconds; a sentence is about 8 at most
export const STILL = 0.3; // a voiced picture rests at least this long after its motion
export const MIN_HOLD = 1.5;
export const HOLD_PAD = 0.5; // margin over the reading rule, so the check isn't on a knife edge
export const NARRATION_DELAY = 0.2; // hold starts, then the voice
export const SENTENCE_GAP = 0.25; // silence between sentences on one slide
export const NARRATION_TAIL = 0.4; // silence after the voice before the slide moves on
export const REVEAL_TAIL = 0.1; // the same, before a reveal on the same slide
export const READ_EXTRA = 1; // the longest a narrated picture waits for reading after the voice ends
export const MAX_SENTENCE_WORDS = 35;
export const MAX_CAPTION = 150; // characters; two lines in the strip. A longer sentence is captioned in pieces
export const TRANSITIONS = ["fade", "fadeblack", "dissolve", "slideleft", "slideright", "slideup", "slidedown", "smoothleft", "smoothright", "smoothup", "smoothdown", "wipeleft", "wiperight", "circleopen", "zoomin"];

export interface Slide extends Partial<LayoutFields> {
  html?: string; // or `layout` and its fields (layout.ts)
  subtitle?: string;
  narration?: string;
  transition?: string; // into this slide
  motion?: string; // instead of the video's own
  part?: string; // the section it is in, for the strip that shows where the viewer is
}
export interface Scene {
  theme: string; // a key of THEMES
  motion: string; // a key of MOTIONS
  voice: string;
  say: Record<string, string>; // written word -> how the narrator says it; captions keep the written word
  slides: Slide[];
  narrated: boolean;
}

export function parseScene(raw: unknown): Scene {
  const errors: string[] = [];
  const obj = (raw ?? {}) as { voice?: unknown; theme?: unknown; motion?: unknown; say?: unknown; slides?: unknown };
  const slides = Array.isArray(obj.slides) ? (obj.slides as Slide[]) : [];
  if (slides.length === 0) errors.push("scene.slides must be a non-empty array");
  if (slides.length > MAX_SLIDES) errors.push(`${slides.length} slides; use at most ${MAX_SLIDES}`);
  const narrated = slides.some((s) => typeof s?.narration === "string");
  slides.forEach((s, i) => {
    const n = `slide ${i + 1}`;
    if (s?.layout !== undefined) {
      if (s.html !== undefined) errors.push(`${n}: has both html and layout; use one`);
      if (!LAYOUTS.includes(s.layout)) errors.push(`${n}: layout must be one of ${LAYOUTS.join(", ")}`);
    } else if (typeof s?.html !== "string" || !s.html.endsWith(".html")) errors.push(`${n}: html must be a .html path, or give a layout`);
    if (typeof s?.subtitle === "string" && typeof s?.narration === "string") errors.push(`${n}: has both subtitle and narration; use one`);
    const text = narrated ? s?.narration : s?.subtitle;
    if (typeof text !== "string" || !text.trim()) errors.push(`${n}: needs ${narrated ? "narration (every slide, once any slide has it)" : "a subtitle"}`);
    if (narrated && typeof text === "string") {
      for (const sentence of sentences(text))
        if (words(sentence).length > MAX_SENTENCE_WORDS) errors.push(`${n}: sentence over ${MAX_SENTENCE_WORDS} words: "${sentence}"`);
    }
    if (s?.transition !== undefined && !TRANSITIONS.includes(s.transition)) errors.push(`${n}: transition must be one of ${TRANSITIONS.join(", ")}`);
  });
  if (obj.voice !== undefined && typeof obj.voice !== "string") errors.push("voice must be a string");
  const theme = obj.theme ?? "slate";
  if (typeof theme !== "string" || !Object.hasOwn(THEMES, theme)) errors.push(`theme must be one of ${Object.keys(THEMES).join(", ")}`);
  const motion = obj.motion ?? "live";
  const known = (m: unknown) => typeof m === "string" && Object.hasOwn(MOTIONS, m);
  if (!known(motion)) errors.push(`motion must be one of ${Object.keys(MOTIONS).join(", ")}`);
  slides.forEach((s, i) => {
    if (s?.motion !== undefined && !known(s.motion)) errors.push(`slide ${i + 1}: motion must be one of ${Object.keys(MOTIONS).join(", ")}`);
  });
  const say = obj.say ?? {};
  if (typeof say !== "object" || Array.isArray(say) || Object.entries(say).some(([k, v]) => !k.trim() || typeof v !== "string" || !v.trim()))
    errors.push('say must map each written word to how it is spoken, e.g. {"AWS": "A W S"}');
  if (errors.length) throw new Error(errors.join("\n"));
  return { theme: theme as string, motion: motion as string, voice: (obj.voice as string) ?? "af_heart", say: say as Record<string, string>, slides, narrated };
}

// The text the narrator reads: each `say` key, as a whole word, becomes its spoken form. Longer keys win.
export function spoken(sentence: string, say: Record<string, string>): string {
  const keys = Object.keys(say).sort((a, b) => b.length - a.length);
  if (!keys.length) return sentence;
  const literal = (k: string) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${keys.map(literal).join("|")})(?![\\p{L}\\p{N}])`, "gu");
  return sentence.replace(re, (m) => say[m]);
}

export const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu) ?? [];

// Splits after . ! ? but not after "e.g." "i.e." or "vs.".
export const sentences = (text: string): string[] =>
  text.trim().split(/(?<!\b(?:e\.g|i\.e|vs)\.)(?<=[.!?])\s+/i).map((s) => s.trim()).filter(Boolean);

// "A slide adds its subtitle and each word that was not on the slide before it,
// including a label it changes. The first slide adds all its words."
// Narrated slides pass "" as the caption: their captions follow the voice, so the
// voice's length (not the reading rate) sets their time.
export function wordsAdded(prevText: string, text: string, caption: string): number {
  const left = new Map<string, number>();
  for (const w of words(prevText)) left.set(w, (left.get(w) ?? 0) + 1);
  let added = 0;
  for (const w of words(text)) {
    const n = left.get(w) ?? 0;
    if (n > 0) left.set(w, n - 1);
    else added++;
  }
  return added + words(caption).length;
}

export interface PlanInput {
  frames: number; // captured frames; the last one is the still slide
  added: number;
  narration?: number; // seconds of voice
  cut?: boolean; // a reveal on the same slide (data-cue): no fade into it
  lead?: number; // frames of the transition into it, when it isn't a fade
}
export interface SlidePlan {
  lead: number; // incoming fade (frames)
  anim: number; // build-in before the still (frames)
  hold: number; // still slide (frames)
  tail: number; // outgoing fade (frames)
  start: number; // clip start in the output (frames)
  voice: number; // when the voice starts: right away, over the motion
  holdStart: number;
  holdEnd: number;
  required: number; // seconds: added words / 3, or the voice if longer; with a voice, at most READ_EXTRA past it
}

// Everything on the frame grid so xfade offsets and check timings line up exactly.
export function plan(inputs: PlanInput[]): { slides: SlidePlan[]; total: number } {
  const fade = Math.round(FADE * FPS);
  let start = 0;
  const slides = inputs.map((inp, i) => {
    const lead = i > 0 && !inp.cut ? (inp.lead ?? fade) : 0;
    const tail = i < inputs.length - 1 && !inputs[i + 1].cut ? (inputs[i + 1].lead ?? fade) : 0;
    const anim = inp.frames - 1;
    // Code and tables are looked up, not read through, so a dense slide follows its voice.
    const read = Math.min(inp.added / 3, (inp.narration ?? Infinity) + READ_EXTRA);
    const pad = inp.narration === undefined ? HOLD_PAD : NARRATION_DELAY; // so the wait is counted from the voice's end
    const voice = inp.narration === undefined ? 0 : NARRATION_DELAY + inp.narration + (inputs[i + 1]?.cut ? REVEAL_TAIL : NARRATION_TAIL);
    // A voiced picture is read and explained while it moves, so its motion counts.
    const hold = inp.narration === undefined
      ? Math.ceil(Math.max(MIN_HOLD, read + pad) * FPS)
      : Math.max(Math.ceil(STILL * FPS), Math.ceil(Math.max(MIN_HOLD, read + pad, voice) * FPS) - anim);
    const s: SlidePlan = {
      lead, anim, hold, tail, start,
      voice: start + lead + Math.round(NARRATION_DELAY * FPS),
      holdStart: start + lead + anim,
      holdEnd: start + lead + anim + hold,
      required: Math.max(read, inp.narration ?? 0),
    };
    start += lead + anim + hold; // the tail is the next one's lead
    return s;
  });
  const last = slides[slides.length - 1];
  return { slides, total: last ? last.holdEnd + last.tail : 0 };
}

export interface Cue {
  start: number; // seconds
  end: number;
  text: string;
}

const assTime = (t: number) => {
  const cs = Math.max(0, Math.round(t * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
};
// ASS treats { } and \ as markup; captions are plain text.
const assText = (t: string) => t.replace(/[{}]/g, (c) => (c === "{" ? "(" : ")")).replace(/\\/g, "/").replace(/\s+/g, " ").trim();

// Captions centered in the strip below the slide, at most two lines.
export function assFile(cues: Cue[], color = "#ffffff"): string {
  const bgr = `&H00${color.slice(5, 7)}${color.slice(3, 5)}${color.slice(1, 3)}`.toUpperCase();
  const y = SLIDE_HEIGHT + STRIP / 2;
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${WIDTH}`,
    `PlayResY: ${HEIGHT}`,
    "WrapStyle: 0",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,Noto Sans,44,${bgr},${bgr},&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,160,160,0,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...cues.map((c) => `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Default,,0,0,0,,{\\pos(${WIDTH / 2},${y})}${assText(c.text)}`),
    "",
  ].join("\n");
}

// A sentence as captions that each fit the strip, cut near even lengths, at punctuation where there is some.
export function captions(text: string): string[] {
  const n = Math.ceil(text.length / MAX_CAPTION);
  if (n < 2) return [text];
  const goal = text.length / n;
  const cuts = Array.from(text.matchAll(/([,;:\u2014]?) /g), (m) => ({ at: m.index + m[1].length, off: Math.abs(m.index - goal) - (m[1] ? goal / 3 : 0) })).filter((c) => c.at <= MAX_CAPTION);
  if (!cuts.length) return [text];
  const { at } = cuts.reduce((a, b) => (b.off < a.off ? b : a));
  return [text.slice(0, at), ...captions(text.slice(at + 1))];
}

// Per-slide caption cues relative to the slide's clip. A subtitle stays up for the whole
// clip; narration cues follow the voice, each held until the next one starts.
export function slideCues(p: SlidePlan, caption: string | { start: number; end: number; text: string }[]): Cue[] {
  const clipEnd = (p.holdEnd + p.tail - p.start) / FPS;
  if (typeof caption === "string") return [{ start: 0, end: clipEnd, text: caption }];
  const offset = (p.voice - p.start) / FPS;
  // Pieces of one sentence share its time by length: the voice is one clip, with no timings inside it.
  const pieces = caption.flatMap((c) => {
    let t = c.start;
    return captions(c.text).map((text, _, all) => {
      const start = t;
      t += ((c.end - c.start) * text.length) / all.reduce((sum, x) => sum + x.length, 0);
      return { start, text };
    });
  });
  return pieces.map((c, i) => ({
    start: offset + c.start,
    end: i + 1 < pieces.length ? offset + pieces[i + 1].start : clipEnd,
    text: c.text,
  }));
}

// Fraction of pixels (rgb24) whose largest channel difference is over `threshold`.
// Color counts: accent, ok, and bad text have about the same brightness.
export function frameDistance(a: Uint8Array, b: Uint8Array, threshold = 10): number {
  let n = 0;
  for (let i = 0; i < a.length; i += 3)
    if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > threshold) n++;
  return n / (a.length / 3);
}
export const MATCH = 0.002;

// frameDistance(a, b) < MATCH, without counting every pixel once the answer is known.
export function samePicture(a: Uint8Array, b: Uint8Array, threshold = 10): boolean {
  const limit = Math.ceil(MATCH * (a.length / 3));
  const words = a.length >> 2;
  let bad = 0;
  let i = 0;
  if (a.byteOffset % 4 === 0 && b.byteOffset % 4 === 0 && words >= 3) {
    const ua = new Uint32Array(a.buffer, a.byteOffset, words);
    const ub = new Uint32Array(b.buffer, b.byteOffset, words);
    // A block of three words is four whole pixels; equal words skip the channel test.
    for (let w = 0; w + 2 < words; w += 3) {
      if (ua[w] === ub[w] && ua[w + 1] === ub[w + 1] && ua[w + 2] === ub[w + 2]) {
        i += 12;
        continue;
      }
      for (const end = i + 12; i < end; i += 3) {
        const r = a[i] - b[i], g = a[i + 1] - b[i + 1], bl = a[i + 2] - b[i + 2];
        if ((r > threshold || r < -threshold || g > threshold || g < -threshold || bl > threshold || bl < -threshold) && ++bad >= limit) return false;
      }
    }
  }
  for (; i < a.length; i += 3) {
    const r = a[i] - b[i], g = a[i + 1] - b[i + 1], bl = a[i + 2] - b[i + 2];
    if ((r > threshold || r < -threshold || g > threshold || g < -threshold || bl > threshold || bl < -threshold) && ++bad >= limit) return false;
  }
  return true;
}

// Each slide's measured hold: the longest run of frames that match its still, looked for
// only within its planned hold (± slack frames). So build-in and fade frames, and a later
// slide that repeats this one, never count. [start, end) in frames, or null.
export function holdMeter(refs: Uint8Array[], planned: [number, number][], slack = 2) {
  const holds = refs.map((): [number, number] | null => null);
  const lengths = refs.map(() => 0);
  let frame = 0;
  // Overlapping slack windows can match the same frame, so track each run independently.
  function push(pixels: Uint8Array) {
    for (let i = 0; i < refs.length; i++) {
      const [start, end] = planned[i];
      if (frame < start - slack || frame >= end + slack) continue;
      lengths[i] = samePicture(pixels, refs[i]) ? lengths[i] + 1 : 0;
      const best = holds[i];
      if (lengths[i] > (best ? best[1] - best[0] : 0)) holds[i] = [frame + 1 - lengths[i], frame + 1];
    }
    frame++;
  }
  return { push, holds };
}

// A caption strip (gray) shows text: mostly one plain color, with some bright pixels.
// A two-letter caption like "No." lights about 90.
export function hasCaption(px: Uint8Array): boolean {
  const bg = Uint8Array.from(px).sort()[px.length >> 1];
  let plain = 0;
  let text = 0;
  for (const v of px) {
    if (Math.abs(v - bg) <= 8) plain++;
    if (Math.abs(v - bg) > 80) text++;
  }
  return plain / px.length > 0.8 && text >= 40;
}

// Seconds of sound inside [a, b].
export const soundWithin = (spans: [number, number][], a: number, b: number): number =>
  spans.reduce((t, [x, y]) => t + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);

// Stretches of sound, from ffmpeg silencedetect's log: the gaps between silences.
export function soundSpans(log: string, duration: number): [number, number][] {
  const spans: [number, number][] = [];
  let soundFrom = 0;
  for (const m of log.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const t = Number(m[2]);
    if (m[1] === "start") {
      if (t - soundFrom > 0.05) spans.push([soundFrom, t]);
    } else soundFrom = t;
  }
  // A trailing silence_start with no end means silence to the end of the file.
  const last = [...log.matchAll(/silence_(start|end)/g)].pop()?.[1];
  if (last !== "start" && duration - soundFrom > 0.05) spans.push([soundFrom, duration]);
  return spans;
}
