// Capture cache for built-in layout slides: an unchanged slide reuses the frames already in
// build/, so a re-render launches no browser for it. Frames are trusted only for the exact page,
// settings, capture code and browser that produced them.
import { lstatSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { captureAll, type CaptureOpts, type Part } from "./chromium.ts";

// captureAll's page plus `cacheable`: only the caller knows a slide has no image or other input
// that could change outside its HTML.
export interface CacheJob {
  name: string;
  html: string;
  outDir: string;
  cacheable: boolean;
}
type Manifest = { version: number; key: string; digest: string; parts: Part[] };

const VERSION = 1; // bump with any change to the manifest fields or to how the key is built
const SOURCE = join(import.meta.dir, "chromium.ts"); // capture code: a change can change pixels

const manifest = (job: CacheJob) => `${job.outDir}.cache.json`;
const entry = (file: string) => lstatSync(file, { throwIfNoEntry: false }); // lstat: a link is not the file

// Replace a file in one step, never writing through a link at its name.
function put(file: string, data: string) {
  const tmp = `${file}.tmp`;
  rmSync(tmp, { force: true });
  writeFileSync(tmp, data, { flag: "wx" });
  renameSync(tmp, file);
}

// The key names everything that decides the frames: this page (its CSS is inline), these settings,
// this capture code, this browser. `n` and timeouts only affect speed and failure.
function key(job: CacheJob, opts: CaptureOpts, bin: string): string {
  const browser = statSync(realpathSync(bin)); // identity: the binary's real path, size and mtime
  const h = new Bun.CryptoHasher("sha256");
  h.update(`jjx-capture-cache-${VERSION}\0`);
  h.update(readFileSync(job.html));
  h.update(`\0${JSON.stringify([opts.width, opts.height, opts.fps, opts.css, opts.maxAnim, opts.root])}`);
  h.update(`\0${readFileSync(SOURCE)}`);
  h.update(`\0${realpathSync(bin)}\0${browser.size}\0${browser.mtimeMs}`);
  return h.digest("hex");
}

// Shape of a stored part list: cues start at 1 and increase; no part has more frames than a capture
// could make.
function validParts(parts: Part[], opts: CaptureOpts): boolean {
  const most = Math.ceil(opts.maxAnim * opts.fps) + 1;
  return parts.length > 0 && parts.every((p, k) =>
    Number.isInteger(p.cue) && (k ? p.cue > parts[k - 1].cue : p.cue === 1) &&
    Number.isInteger(p.frames) && p.frames >= 1 && p.frames <= most && typeof p.text === "string");
}

// One frame: a real file (a link is not a frame) holding a complete PNG of the captured size.
function frame(file: string, opts: CaptureOpts): Buffer | null {
  const st = entry(file);
  if (!st?.isFile() || st.size < 45) return null;
  const b = readFileSync(file);
  const png = b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  const size = b.subarray(12, 16).toString() === "IHDR" && b.readUInt32BE(16) === opts.width && b.readUInt32BE(20) === opts.height;
  return png && size && b.subarray(b.length - 8, b.length - 4).toString() === "IEND" ? b : null;
}

// Digest of the output if it is exactly the parts' frames and every frame is intact; else null.
// Rejects a missing, truncated, swapped, linked or extra frame, part or folder.
function verify(job: CacheJob, parts: Part[], opts: CaptureOpts): string | null {
  if (!entry(job.outDir)?.isDirectory()) return null;
  if (readdirSync(job.outDir).length !== parts.length) return null;
  const h = new Bun.CryptoHasher("sha256");
  // The text and cues drive timing even if every PNG is intact.
  h.update(JSON.stringify(parts));
  for (const [k, part] of parts.entries()) {
    const sub = join(job.outDir, String(k));
    if (!entry(sub)?.isDirectory()) return null;
    const files = readdirSync(sub).sort();
    if (files.length !== part.frames) return null;
    for (const [f, name] of files.entries()) {
      const b = name === `${String(f).padStart(4, "0")}.png` ? frame(join(sub, name), opts) : null;
      if (!b) return null;
      h.update(`${name}\0`);
      h.update(b);
    }
  }
  return h.digest("hex");
}

// The stored parts for this exact page, or null when anything about the entry is off.
function hit(job: CacheJob, opts: CaptureOpts, bin: string): Part[] | null {
  const file = manifest(job);
  if (!entry(file)?.isFile()) return null;
  try {
    const m = JSON.parse(readFileSync(file, "utf8")) as Manifest;
    if (m.version !== VERSION || m.key !== key(job, opts, bin) || !validParts(m.parts, opts)) return null;
    const digest = verify(job, m.parts, opts);
    return digest && digest === m.digest ? m.parts : null;
  } catch {
    return null; // an unreadable or malformed entry is a miss
  }
}

// captureAll, but a cacheable job whose entry still matches is read from build/ instead of captured.
// Results follow `jobs`; the browser pool runs only the misses, and none at all on an all-hit run.
export async function captureLayouts(
  bin: string, jobs: CacheJob[], opts: CaptureOpts, n: number, timeout?: number,
): Promise<Part[][]> {
  const parts: Part[][] = new Array(jobs.length);
  const misses: number[] = [];
  jobs.forEach((job, i) => {
    const cached = job.cacheable ? hit(job, opts, bin) : null;
    if (cached) parts[i] = cached;
    else misses.push(i);
  });
  if (misses.length) {
    const got = await captureAll(bin, misses.map((i) => jobs[i]), opts, n, timeout);
    for (const [m, i] of misses.entries()) {
      const job = jobs[i];
      parts[i] = got[m];
      rmSync(manifest(job), { force: true }); // the old entry no longer describes these frames
      if (!job.cacheable) continue;
      const digest = verify(job, got[m], opts);
      if (digest) put(manifest(job), JSON.stringify({ version: VERSION, key: key(job, opts, bin), digest, parts: got[m] }));
    }
  }
  return parts;
}
