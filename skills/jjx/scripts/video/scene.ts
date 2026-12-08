// Pure parts of the video renderer: scene validation, word counts, timeline, captions,
// and hold measurement. render.ts and check.ts do the I/O. See SCENE.md.
import { LAYOUTS, type LayoutFields } from "./layout.ts";

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const STRIP = 120; // caption strip under the slide
export const SLIDE_HEIGHT = HEIGHT - STRIP;
export const STRIP_COLOR = "0x0b0c0f";
export const FADE = 0.5; // transition between slides, seconds
export const MAX_SLIDES = 10;
export const MAX_ANIM = 3; // build-in animation cap, seconds
export const MIN_HOLD = 1.5;
export const HOLD_PAD = 0.5; // margin over the reading rule, so the check isn't on a knife edge
export const NARRATION_DELAY = 0.3; // hold starts, then the voice
export const NARRATION_TAIL = 0.5; // silence after the voice before the slide moves on
export const MAX_SENTENCE_WORDS = 20; // one narration sentence = one caption cue (2 lines max)
export const TRANSITIONS = ["fade", "fadeblack", "dissolve", "slideleft", "slideright", "slideup", "slidedown", "smoothleft", "smoothright", "smoothup", "smoothdown", "wipeleft", "wiperight", "circleopen", "zoomin"];

export interface Slide extends Partial<LayoutFields> {
  html?: string; // or `layout` and its fields (layout.ts)
  subtitle?: string;
  narration?: string;
  transition?: string; // into this slide
}
export interface Scene {
  voice: string;
  slides: Slide[];
  narrated: boolean;
}

export function parseScene(raw: unknown): Scene {
  const errors: string[] = [];
  const obj = (raw ?? {}) as { voice?: unknown; slides?: unknown };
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
  if (errors.length) throw new Error(errors.join("\n"));
  return { voice: (obj.voice as string) ?? "af_heart", slides, narrated };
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
}
export interface SlidePlan {
  lead: number; // incoming fade (frames)
  anim: number; // build-in before the still (frames)
  hold: number; // still slide (frames)
  tail: number; // outgoing fade (frames)
  start: number; // clip start in the output (frames)
  holdStart: number;
  holdEnd: number;
  required: number; // seconds: added words / 3, or the voice if longer
}

// Everything on the frame grid so xfade offsets and check timings line up exactly.
export function plan(inputs: PlanInput[]): { slides: SlidePlan[]; total: number } {
  const fade = Math.round(FADE * FPS);
  let start = 0;
  const slides = inputs.map((inp, i) => {
    const lead = i > 0 && !inp.cut ? fade : 0;
    const tail = i < inputs.length - 1 && !inputs[i + 1].cut ? fade : 0;
    const anim = inp.frames - 1;
    const read = inp.added / 3;
    const voice = inp.narration === undefined ? 0 : NARRATION_DELAY + inp.narration + NARRATION_TAIL;
    const hold = Math.ceil(Math.max(MIN_HOLD, read + HOLD_PAD, voice) * FPS);
    const s: SlidePlan = {
      lead, anim, hold, tail, start,
      holdStart: start + lead + anim,
      holdEnd: start + lead + anim + hold,
      required: Math.max(read, inp.narration ?? 0),
    };
    start += lead + anim + hold + tail - (tail ? fade : 0);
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
export function assFile(cues: Cue[]): string {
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
    "Style: Default,Noto Sans,44,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,160,160,0,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...cues.map((c) => `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Default,,0,0,0,,{\\pos(${WIDTH / 2},${y})}${assText(c.text)}`),
    "",
  ].join("\n");
}

// Per-slide caption cues relative to the slide's clip. A subtitle stays up for the whole
// clip; narration cues follow the voice, each held until the next one starts.
export function slideCues(p: SlidePlan, caption: string | { start: number; end: number; text: string }[]): Cue[] {
  const clipEnd = (p.holdEnd + p.tail - p.start) / FPS;
  if (typeof caption === "string") return [{ start: 0, end: clipEnd, text: caption }];
  const offset = (p.holdStart - p.start) / FPS + NARRATION_DELAY;
  return caption.map((c, i) => ({
    start: offset + c.start,
    end: i + 1 < caption.length ? offset + caption[i + 1].start : clipEnd,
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

// Each slide's measured hold: the longest run of frames that match its still, looked for
// only within its planned hold (± slack frames). So build-in and fade frames, and a later
// slide that repeats this one, never count. [start, end) in frames, or null.
export function measureHolds(frames: Uint8Array[], refs: Uint8Array[], planned: [number, number][], slack = 2): ([number, number] | null)[] {
  return refs.map((ref, s) => {
    let best: [number, number] | null = null;
    let from = -1;
    const [a, b] = [Math.max(0, planned[s][0] - slack), Math.min(frames.length, planned[s][1] + slack)];
    for (let f = a; f <= b; f++) {
      const match = f < b && frameDistance(frames[f], ref) < MATCH;
      if (match && from < 0) from = f;
      if (!match && from >= 0) {
        if (!best || f - from > best[1] - best[0]) best = [from, f];
        from = -1;
      }
    }
    return best;
  });
}

// A caption strip (gray) shows text: mostly one plain color, with some bright pixels.
// A two-letter caption like "No." lights about 90.
export function hasCaption(px: Uint8Array): boolean {
  const bg = Uint8Array.from(px).sort()[px.length >> 1];
  let plain = 0;
  let text = 0;
  for (const v of px) {
    if (Math.abs(v - bg) <= 8) plain++;
    if (v > bg + 80) text++;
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
