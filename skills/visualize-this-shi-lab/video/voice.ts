// Narration, one clip per sentence. A sentence's sound depends only on its words and the voice, so it can be
// made before any picture exists, and moving it or changing its reveal reuses it. render.ts lays clips on the timeline.
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { hasPhonon, phonon, synthesize } from "./acceleration.ts";
import { type Cue, SENTENCE_GAP, spoken } from "./scene.ts";

// Kokoro's speed setting. 1.2 measured 14% faster speech than 1; the setting overstates the change.
export const SPEED = 1.2;
export const RATE = 24000; // tts.py writes 24 kHz mono PCM16 with a 44-byte WAV header
const HEADER = 44;

// Replaces a file in build/, never writing through a link at its name.
export function put(file: string, data: string | Uint8Array) {
  const tmp = `${file}.${process.pid}.tmp`;
  rmSync(tmp, { force: true });
  writeFileSync(tmp, data, { flag: "wx" });
  renameSync(tmp, file);
}

export function openBuild(dir: string): { root: string; build: string } {
  const root = realpathSync(dir);
  mkdirSync(join(dir, "build"), { recursive: true });
  const build = realpathSync(join(dir, "build"));
  if (!build.startsWith(root + sep)) throw new Error("build folder outside the scene folder: build");
  return { root, build };
}

export function voiceArgs(argv: string[], name: string, extra: string[] = []) {
  const usage = `usage: bun ${name} <dir> ${extra.map((f) => `[${f}] `).join("")}[--random-voice | --voice <name>]`;
  const arg = argv[0];
  if (!arg || arg.startsWith("--")) throw new Error(usage);
  let random = false;
  let flag: string | undefined;
  const on = new Set<string>();
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === "--random-voice") random = true;
    else if (argv[i] === "--voice") {
      flag = argv[++i];
      if (!flag || flag.startsWith("--")) throw new Error("--voice needs a Kokoro voice name");
    } else if (extra.includes(argv[i])) on.add(argv[i]);
    else throw new Error(`unknown argument: ${argv[i]}\n${usage}`);
  }
  return { dir: resolve(arg), random, flag, on };
}

// Phonon speaks unless the voice has a Kokoro name, such as `am_liam`. Kokoro's best voice stands in for it.
export const VOICE = "Preston";
const FALLBACK = "af_heart";
const isKokoro = (voice: string) => /^[a-z]{2}_/.test(voice);

// One random Kokoro voice per video (build/voice.txt), so script.ts, render.ts and rerenders all use the same one.
const RANDOM_VOICES = ["am_adam", "am_liam", "af_heart", "am_santa", "bm_george", "bm_lewis"];
export function pickVoice(build: string, { flag, random, set }: { flag?: string; random: boolean; set?: string }) {
  let voice = flag ?? set;
  if (!voice && random) {
    const remembered = join(build, "voice.txt");
    const saved = lstatSync(remembered, { throwIfNoEntry: false })?.isFile() ? readFileSync(remembered, "utf8").trim() : "";
    voice = RANDOM_VOICES.includes(saved) ? saved : RANDOM_VOICES[Math.floor(Math.random() * RANDOM_VOICES.length)];
    if (voice !== saved) put(remembered, `${voice}\n`);
  }
  voice ??= VOICE;
  return { voice, lang: /^b[fm]_/.test(voice) ? "en-gb" : "en-us" };
}

export interface Voiced { file: string; duration: number; words: number[]; voice: string } // words: when each word of the spoken text starts
// A clip is usable only when its cue file still lists exactly this sentence and its length matches.
function cached(file: string, sentence: string, voice: string): Voiced | null {
  try {
    const wav = lstatSync(file);
    if (!wav.isFile() || !lstatSync(`${file}.json`).isFile()) return null;
    const { duration, cues } = JSON.parse(readFileSync(`${file}.json`, "utf8")) as { duration: number; cues: (Cue & { words?: number[] })[] };
    const ok = duration > 0 && wav.size === HEADER + 2 * Math.round(duration * RATE) && cues.length === 1 && cues[0].text === sentence && Array.isArray(cues[0].words);
    return ok ? { file, duration, words: cues[0].words!, voice } : null;
  } catch {
    return null;
  }
}

// Every sentence's clip, by sentence. The model runs once, and only for what isn't in build/ yet. When Phonon can't
// speak, Kokoro voices the whole video, so it never changes voice halfway; `Voiced.voice` is the one that was used.
export async function voiceSentences(build: string, all: string[], opts: { voice: string; lang: string; say: Record<string, string> }): Promise<Map<string, Voiced>> {
  const { voice, lang, say } = opts;
  const items = [...new Set(all)].map((sentence) => {
    const said = spoken(sentence, say);
    const hash = Bun.hash(JSON.stringify([voice, lang, SPEED, sentence, said])).toString(16);
    return { out: join(build, `narr-${hash}.wav`), sentences: [sentence], spoken: [said] };
  });
  const todo = items.filter((it) => !cached(it.out, it.sentences[0], voice));
  const standIn = () => {
    console.warn(`Phonon is not set up or failed, so Kokoro's ${FALLBACK} speaks instead of ${voice}; bun doctor.ts says how to set it up`);
    return voiceSentences(build, all, { ...opts, voice: FALLBACK, lang: "en-us" });
  };
  if (todo.length) {
    if (!isKokoro(voice) && !hasPhonon()) return standIn();
    // A partial cache entry must not redirect the Python writer through a stale link.
    for (const it of todo) for (const f of [it.out, `${it.out}.json`]) rmSync(f, { force: true });
    const job = join(build, "tts-job.json");
    put(job, JSON.stringify({ voice, lang, speed: SPEED, items: todo }));
    if (isKokoro(voice)) await synthesize(job);
    else if (!(await phonon(job))) return standIn();
  }
  return new Map(items.map((it) => {
    const clip = cached(it.out, it.sentences[0], voice);
    if (!clip) throw new Error(`narration failed: ${it.sentences[0]}`);
    return [it.sentences[0], clip];
  }));
}

// Consecutive sentences as one stretch of speech, each caption timed to its own clip.
export function speech(lines: string[], voiced: Map<string, Voiced>): { duration: number; cues: Cue[] } {
  let t = 0;
  const cues = lines.map((text, i) => {
    if (i) t += SENTENCE_GAP;
    const start = t;
    t += voiced.get(text)!.duration;
    return { start, end: t, text };
  });
  return { duration: t, cues };
}

// The whole narration as one WAV: each clip copied to its place, silence elsewhere.
export function track(file: string, total: number, parts: { voice: number; cues: Cue[] }[], voiced: Map<string, Voiced>) {
  const pcm = Buffer.alloc(HEADER + 2 * Math.round(total * RATE));
  pcm.write("RIFF", 0);
  pcm.writeUInt32LE(pcm.length - 8, 4);
  pcm.write("WAVEfmt ", 8);
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20); // PCM
  pcm.writeUInt16LE(1, 22); // mono
  pcm.writeUInt32LE(RATE, 24);
  pcm.writeUInt32LE(RATE * 2, 28);
  pcm.writeUInt16LE(2, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write("data", 36);
  pcm.writeUInt32LE(pcm.length - HEADER, 40);
  for (const p of parts)
    for (const c of p.cues)
      readFileSync(voiced.get(c.text)!.file).copy(pcm, HEADER + 2 * Math.round((p.voice + c.start) * RATE), HEADER);
  put(file, pcm);
}
