// Capture cache: hits, partial edits, invalidation and misses, against a real Chromium.
// A marker wrapper around the browser proves whether a run launched one.
import { afterAll, expect, test } from "bun:test";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { captureLayouts, type CacheJob } from "./capture-cache.ts";
import { findChromium, type CaptureOpts, opaque } from "./chromium.ts";

const chromium = findChromium();
const base = mkdtempSync(join(tmpdir(), "jjx-capture-cache-test-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));

// Fit the animation inside the small test viewport so its captured frames actually differ.
const css = `${readFileSync(join(import.meta.dir, "slide.css"), "utf8")}\nhtml, body { width: 100%; height: 100%; padding: 0; }`;
const opts = (root: string): CaptureOpts => ({ width: 320, height: 160, fps: 10, css, maxAnim: 1, root });
const page = (text: string) => `<!doctype html><html><head></head><body><div class="box pop">${text}</div></body></html>`;
const shot = (job: CacheJob, k = 0, f = 0) => join(job.outDir, String(k), `${String(f).padStart(4, "0")}.png`);
const entryOf = (job: CacheJob) => `${job.outDir}.cache.json`;
let seq = 0;

// One scene root with a browser wrapper that touches `launched` whenever it is started.
function scene(texts: string[]) {
  const dir = join(base, `scene${++seq}`);
  mkdirSync(join(dir, "build"), { recursive: true });
  const marker = join(dir, "launched");
  const bin = join(dir, "chromium-marker");
  writeFileSync(bin, `#!/bin/sh\ntouch "${marker}"\nexec "${chromium}" "$@"\n`);
  chmodSync(bin, 0o755);
  const jobs: CacheJob[] = texts.map((text, i) => {
    const id = `s${i + 1}`;
    const html = join(dir, `${id}.html`);
    writeFileSync(html, page(text));
    return { name: `${id}.html`, html, outDir: join(dir, "build", id), cacheable: true };
  });
  return { dir, bin, marker, opts: opts(dir), jobs };
}

const capture = (s: ReturnType<typeof scene>, n = 2) => captureLayouts(s.bin, s.jobs, s.opts, n, 20_000);
const texts = (parts: { text: string }[][]) => parts.map((p) => p[0].text.trim());

test.skipIf(!chromium)("an unchanged slide is served from build/ without launching a browser", async () => {
  const s = scene(["alpha", "beta"]);
  const first = await capture(s);
  expect(texts(first)).toEqual(["alpha", "beta"]);
  expect(existsSync(s.marker)).toBe(true);
  const before = s.jobs.map((job) => statSync(shot(job)).mtimeMs);

  rmSync(s.marker);
  const again = await capture(s);
  expect(again).toEqual(first);
  expect(existsSync(s.marker)).toBe(false); // no browser at all
  expect(s.jobs.map((job) => statSync(shot(job)).mtimeMs)).toEqual(before); // frames untouched
}, 60_000);

test.skipIf(!chromium)("only the edited slide is recaptured, and it keeps its place", async () => {
  const s = scene(["one", "two", "three"]);
  await capture(s, 3);
  const before = s.jobs.map((job) => statSync(shot(job)).mtimeMs);
  writeFileSync(s.jobs[1].html, page("edited"));

  rmSync(s.marker);
  const parts = await capture(s, 3);
  expect(texts(parts)).toEqual(["one", "edited", "three"]);
  expect(existsSync(s.marker)).toBe(true); // one miss still needs a browser
  expect(statSync(shot(s.jobs[0])).mtimeMs).toBe(before[0]);
  expect(statSync(shot(s.jobs[2])).mtimeMs).toBe(before[2]);
  expect(statSync(shot(s.jobs[1])).mtimeMs).not.toBe(before[1]);
}, 60_000);

test.skipIf(!chromium)("a non-cacheable job is captured even when an entry exists", async () => {
  const s = scene(["same"]);
  await capture(s, 1);
  const before = statSync(shot(s.jobs[0])).mtimeMs;

  s.jobs[0].cacheable = false;
  rmSync(s.marker);
  await capture(s, 1);
  expect(existsSync(s.marker)).toBe(true);
  expect(statSync(shot(s.jobs[0])).mtimeMs).not.toBe(before);
  expect(existsSync(entryOf(s.jobs[0]))).toBe(false); // a capture it can't trust is not cached

  rmSync(s.marker);
  s.jobs[0].cacheable = true;
  await capture(s, 1);
  expect(existsSync(s.marker)).toBe(true); // no entry: capture once more
  rmSync(s.marker);
  await capture(s, 1);
  expect(existsSync(s.marker)).toBe(false); // then it hits
}, 90_000);

test.skipIf(!chromium)("a changed setting or browser invalidates the entry", async () => {
  const s = scene(["alpha"]);
  await capture(s, 1);

  await Bun.sleep(20);
  writeFileSync(s.bin, `#!/bin/sh\ntouch "${s.marker}"\nexec "${chromium}" "$@"\n`); // same browser, new identity
  rmSync(s.marker);
  await capture(s, 1);
  expect(existsSync(s.marker)).toBe(true);

  rmSync(s.marker);
  expect((await captureLayouts(s.bin, s.jobs, { ...s.opts, fps: 30 }, 1, 20_000))[0][0].text.trim()).toBe("alpha");
  expect(existsSync(s.marker)).toBe(true); // fps is part of the key
}, 90_000);

// Warms one slide, breaks its entry, and expects a full recapture that restores the frames and then hits.
async function damaged(damage: (s: ReturnType<typeof scene>) => void) {
  const s = scene(["alpha"]);
  await capture(s, 1);
  const good = readFileSync(shot(s.jobs[0]));
  damage(s);
  rmSync(s.marker);
  const parts = await capture(s, 1);
  expect(existsSync(s.marker)).toBe(true);
  expect(readFileSync(shot(s.jobs[0]))).toEqual(good);
  expect(texts(parts)).toEqual(["alpha"]);
  rmSync(s.marker);
  await capture(s, 1);
  expect(existsSync(s.marker)).toBe(false); // the rebuilt entry is trusted again
}

test.skipIf(!chromium)("a missing, corrupt, swapped, extra or linked frame is recaptured", async () => {
  await damaged((s) => rmSync(shot(s.jobs[0], 0, 3)));
  await damaged((s) => writeFileSync(shot(s.jobs[0], 0, 3), "not a png"));
  await damaged((s) => {
    const file = shot(s.jobs[0], 0, 3);
    writeFileSync(file, readFileSync(file).subarray(0, 100)); // truncated
  });
  await damaged((s) => {
    // A valid PNG from the wrong animation frame must also invalidate the cache.
    const first = shot(s.jobs[0]);
    const later = shot(s.jobs[0], 0, 3);
    const saved = readFileSync(first);
    expect(saved.equals(readFileSync(later))).toBe(false);
    writeFileSync(first, readFileSync(later));
    writeFileSync(later, saved);
  });
  await damaged((s) => writeFileSync(join(s.jobs[0].outDir, "0", "0099.png"), readFileSync(shot(s.jobs[0])))); // extra frame
  await damaged((s) => mkdirSync(join(s.jobs[0].outDir, "9"))); // extra part
  await damaged((s) => rmSync(`${s.jobs[0].outDir}.cache.json`)); // no entry
  await damaged((s) => writeFileSync(`${s.jobs[0].outDir}.cache.json`, "{oops")); // no entry
  await damaged((s) => {
    // Stale text would change the reading time despite an identical frame.
    const file = entryOf(s.jobs[0]);
    const data = JSON.parse(readFileSync(file, "utf8"));
    data.parts[0].text = "wrong";
    writeFileSync(file, JSON.stringify(data));
  });
}, 180_000);

test.skipIf(!chromium)("a link is never trusted or written through", async () => {
  const s = scene(["alpha"]);
  await capture(s, 1);
  const good = readFileSync(shot(s.jobs[0]));
  const target = join(s.dir, "target.png");
  writeFileSync(target, good);
  const link = shot(s.jobs[0], 0, 2);
  rmSync(link);
  symlinkSync(target, link);
  const kept = statSync(target).mtimeMs;

  rmSync(s.marker);
  await capture(s, 1);
  expect(existsSync(s.marker)).toBe(true); // a linked frame is a miss
  expect(lstatSync(link).isSymbolicLink()).toBe(false); // recaptured over, not written through
  expect(readFileSync(target)).toEqual(good);
  expect(statSync(target).mtimeMs).toBe(kept);

  const file = entryOf(s.jobs[0]);
  const copy = join(s.dir, "entry.json");
  writeFileSync(copy, readFileSync(file));
  rmSync(file);
  symlinkSync(copy, file);
  rmSync(s.marker);
  await capture(s, 1);
  expect(existsSync(s.marker)).toBe(true); // a linked entry is not followed
  expect(lstatSync(file).isSymbolicLink()).toBe(false);
}, 90_000);

test("a frame with an alpha channel is stored as RGB, and an RGB frame is left alone", () => {
  const png = (format: string) => Buffer.from(Bun.spawnSync(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=0x3366aa:s=32x16", "-frames:v", "1", "-pix_fmt", format, "-f", "image2pipe", "-c:v", "png", "-"]).stdout);
  const [rgb, rgba] = [png("rgb24"), png("rgba")];
  expect([rgb[25], rgba[25]]).toEqual([2, 6]);
  expect(opaque(rgb)).toBe(rgb);
  const fixed = opaque(rgba);
  expect([fixed[25], fixed.readUInt32BE(16), fixed.readUInt32BE(20)]).toEqual([2, 32, 16]);
});
