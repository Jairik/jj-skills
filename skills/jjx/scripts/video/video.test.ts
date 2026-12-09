// End to end: render.ts + check.ts on tiny scenes. Skipped when Chromium/ffmpeg (or Kokoro) are missing.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { captureAll, findChromium, launch } from "./chromium.ts";
import { expand, type LayoutFields } from "./layout.ts";

const chromium = findChromium();
const hasRenderer = !!chromium && !!Bun.which("ffmpeg");
const kokoro = process.env.JJX_KOKORO_DIR || join(homedir(), ".cache/jjx/kokoro");
const hasVoice = hasRenderer && !!Bun.which("uv") && existsSync(join(kokoro, "kokoro-v1.0.onnx"));
const base = mkdtempSync(join(tmpdir(), "jjx-video-test-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const run = (script: string, dir: string) => {
  const r = Bun.spawnSync(["bun", join(import.meta.dir, script), dir]);
  return { code: r.exitCode, out: r.stdout.toString() + r.stderr.toString() };
};
const ffmpeg = (...args: string[]) => {
  const r = Bun.spawnSync(["ffmpeg", "-v", "error", "-y", ...args]);
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout;
};
const manifest = (dir: string) => JSON.parse(readFileSync(join(dir, "build/manifest.json"), "utf8"));

function scene(name: string, slides: { body: string; subtitle?: string; narration?: string }[]) {
  const dir = join(base, name);
  mkdirSync(dir, { recursive: true });
  slides.forEach((s, i) => {
    writeFileSync(join(dir, `${i + 1}.html`), `<!doctype html><html><head></head><body>${s.body}</body></html>`);
  });
  const json = slides.map((s, i) => ({ html: `${i + 1}.html`, subtitle: s.subtitle, narration: s.narration }));
  writeFileSync(join(dir, "scene.json"), JSON.stringify({ slides: json }));
  return dir;
}

test.skipIf(!hasRenderer)("a rendered silent video passes the check, and a short hold fails it", () => {
  const dir = scene("silent", [
    { body: '<div class="box new">before</div>', subtitle: "This is where it started." },
    { body: '<div class="box">before</div><div class="box ok pop">after</div>', subtitle: "Now it works." },
  ]);
  const r = run("render.ts", dir);
  expect(r.code).toBe(0);
  expect(existsSync(`${dir}.mp4`)).toBe(true);
  const ok = run("check.ts", dir);
  expect(ok.out).toContain("PASS");
  expect(ok.code).toBe(0);
  expect(existsSync(join(dir, "build/check/s02-1.png"))).toBe(true);

  const m = manifest(dir);
  m.slides[0].added = 60; // pretend slide 1 adds 60 words: needs 20 s
  writeFileSync(join(dir, "build/manifest.json"), JSON.stringify(m));
  const bad = run("check.ts", dir);
  expect(bad.code).toBe(1);
  expect(bad.out).toContain("FAIL slide 1: hold");
}, 60_000);

test.skipIf(!hasRenderer)("two slides that look the same fail the check", () => {
  const dir = scene("same", [
    { body: '<div class="box">same</div>', subtitle: "One." },
    { body: '<div class="box">same</div>', subtitle: "Two." },
  ]);
  expect(run("render.ts", dir).code).toBe(0);
  const r = run("check.ts", dir);
  expect(r.code).toBe(1);
  expect(r.out).toContain("slides 1 and 2 look the same");
}, 60_000);

test.skipIf(!hasRenderer)("slides that differ only in color, a repeated slide, and a short caption all pass", () => {
  const dir = scene("color", [
    { body: '<div class="box accent">state</div>', subtitle: "No." },
    { body: '<div class="box ok">state</div>', subtitle: "Yes." },
    { body: '<div class="box accent">state</div>', subtitle: "Back." },
  ]);
  expect(run("render.ts", dir).code).toBe(0);
  const r = run("check.ts", dir);
  expect(r.out).not.toContain("look the same");
  expect(r.out).toContain("PASS");
}, 60_000);

test.skipIf(!hasRenderer)("text styled as a screenshot still counts toward the hold", () => {
  const dir = scene("shot", [{ body: '<div class="code shot">one two three four five six</div>', subtitle: "Six words." }]);
  expect(run("render.ts", dir).code).toBe(0);
  expect(manifest(dir).slides[0].added).toBe(6 + 2);
}, 60_000);

test.skipIf(!hasRenderer)("slides load nothing from outside the scene folder", () => {
  const dir = join(base, "jail");
  mkdirSync(dir, { recursive: true });
  ffmpeg("-f", "lavfi", "-i", "color=c=0x00ff00:s=64x64", "-frames:v", "1", join(dir, "green.png"));
  ffmpeg("-f", "lavfi", "-i", "color=c=0xff0000:s=64x64", "-frames:v", "1", join(base, "red.png"));
  const img = (src: string) => `<img src="${src}" style="width:960px;height:960px">`;
  writeFileSync(join(dir, "1.html"), `<body style="padding:0;gap:0">${img("green.png")}${img(`file://${join(base, "red.png")}`)}</body>`);
  writeFileSync(join(dir, "scene.json"), JSON.stringify({ slides: [{ html: "1.html", subtitle: "Two pictures." }] }));
  expect(run("render.ts", dir).code).toBe(0);
  const px = (x: number) => [...ffmpeg("-i", join(dir, "build", manifest(dir).slides[0].still), "-vf", `crop=1:1:${x}:480`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-")];
  const green = ([r, g, b]: number[]) => g > 200 && r < 50 && b < 50;
  const red = ([r, g, b]: number[]) => r > 200 && g < 50 && b < 50;
  expect(green(px(480))).toBe(true);
  expect(red(px(1440))).toBe(false);

  writeFileSync(join(base, "outside.html"), "<body>secret</body>");
  writeFileSync(join(dir, "scene.json"), JSON.stringify({ slides: [{ html: "../outside.html", subtitle: "x" }] }));
  expect(run("render.ts", dir).out).toContain("outside the scene folder");
  symlinkSync(join(base, "outside.html"), join(dir, "link.html"));
  writeFileSync(join(dir, "scene.json"), JSON.stringify({ slides: [{ html: "link.html", subtitle: "x" }] }));
  expect(run("render.ts", dir).out).toContain("outside the scene folder");
}, 60_000);

test.skipIf(!hasRenderer)("layout slides render and pass the check; a layout's image stays inside the scene folder", () => {
  const dir = join(base, "layouts");
  mkdirSync(dir, { recursive: true });
  ffmpeg("-f", "lavfi", "-i", "color=c=0x3366aa:s=800x450", "-frames:v", "1", join(dir, "app#1.png"));
  const slides = [
    { layout: "title", title: { text: "<b>v1</b>", class: "accent pop" }, text: "One command sizes every task.", subtitle: "What shipped." },
    { layout: "flow", nodes: [{ text: "plan", at: [1, 1] }, { text: "code", at: [2, 1], class: "ok pop" }], edges: [{ from: "plan", to: "code", class: "draw" }], subtitle: "Plan, then code." },
    { layout: "columns", arrow: true, subtitle: "The button moved.", columns: [
      { title: "diff", lines: [{ text: "- old", class: "del" }, { text: "+ new", class: "add" }] },
      { src: "app#1.png", callouts: [{ text: "moved here", x: 0.8, y: 0.2, class: "wait" }] },
    ] },
  ];
  writeFileSync(join(dir, "scene.json"), JSON.stringify({ slides }));
  const r = run("render.ts", dir);
  expect(r.out).not.toContain("error");
  expect(r.code).toBe(0);
  expect(manifest(dir).slides.map((s: any) => s.html)).toEqual(["s01 (title)", "s02 (flow)", "s03 (columns)"]);
  expect(readFileSync(join(dir, "build/s01.html"), "utf8")).toContain("&lt;b&gt;v1&lt;/b&gt;");
  expect(readFileSync(join(dir, "build/s03.html"), "utf8")).toContain(`src="${pathToFileURL(join(realpathSync(dir), "app#1.png")).href}"`);
  const ok = run("check.ts", dir);
  expect(ok.out).toContain("PASS");

  writeFileSync(join(base, "secret.png"), "");
  (slides[2] as any).columns[1].src = "../secret.png";
  writeFileSync(join(dir, "scene.json"), JSON.stringify({ slides }));
  expect(run("render.ts", dir).out).toContain("image outside the scene folder: ../secret.png");
}, 60_000);

test("render writes nothing through a link out of the scene folder", () => {
  const dir = join(base, "links");
  const away = join(base, "away");
  mkdirSync(dir, { recursive: true });
  mkdirSync(away, { recursive: true });
  writeFileSync(join(dir, "scene.json"), JSON.stringify({ slides: [{ layout: "title", title: "Hi", subtitle: "Hi." }] }));
  symlinkSync(away, join(dir, "build"));
  expect(run("render.ts", dir).out).toContain("build folder outside the scene folder");
  expect(readdirSync(away)).toEqual([]);

  rmSync(join(dir, "build"));
  mkdirSync(join(dir, "build"));
  writeFileSync(join(away, "keep.txt"), "keep");
  symlinkSync(join(away, "keep.txt"), join(dir, "build/s01.html"));
  run("render.ts", dir);
  expect(readFileSync(join(away, "keep.txt"), "utf8")).toBe("keep");
}, 60_000);

// The last frame of a layout slide, as 1920x960 RGB pixels.
const css = readFileSync(join(import.meta.dir, "slide.css"), "utf8");
async function still(name: string, f: LayoutFields) {
  const dir = join(base, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "1.html"), expand(f, css, (src) => pathToFileURL(join(dir, src)).href));
  const opts = { width: 1920, height: 960, fps: 30, css, maxAnim: 3, root: dir };
  const [parts] = await captureAll(chromium!, [{ name, html: join(dir, "1.html"), outDir: join(dir, "out") }], opts, 1);
  const png = join(dir, "out", String(parts.length - 1), `${String(parts.at(-1)!.frames - 1).padStart(4, "0")}.png`);
  return ffmpeg("-i", png, "-f", "rawvideo", "-pix_fmt", "rgb24", "-");
}
// The box [left, top, right, bottom] around the pixels that match, or null.
function bounds(px: Uint8Array, match: (r: number, g: number, b: number) => boolean) {
  let box: number[] | null = null;
  for (let i = 0; i < px.length; i += 3) {
    if (!match(px[i], px[i + 1], px[i + 2])) continue;
    const [x, y] = [(i / 3) % 1920, Math.floor(i / 3 / 1920)];
    box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)] : [x, y, x, y];
  }
  return box;
}
const red = (r: number, g: number, b: number) => r > 200 && g < 130 && b < 130;

test.skipIf(!hasRenderer)("a color class wins over a layout's own colors", async () => {
  expect(bounds(await still("color-label", { layout: "columns", columns: [{ label: { text: "label", class: "bad" }, text: "x" }] }), red)).not.toBeNull();
  expect(bounds(await still("color-badge", { layout: "columns", columns: [{ text: "x", badge: { text: "\u00a0", class: "bad" } }] }), red)).not.toBeNull();
}, 60_000);

test.skipIf(!hasRenderer)("a screenshot shrinks to fit beside its callouts and under its heading", async () => {
  const blue = (r: number, g: number, b: number) => b > 150 && r < 80 && g < 130;
  const ok = (r: number, g: number, b: number) => g > 180 && r < 100 && b > 100 && b < 180;
  const dir = join(base, "fit-wide");
  mkdirSync(dir, { recursive: true });
  ffmpeg("-f", "lavfi", "-i", "color=c=0x3366aa:s=1200x750", "-frames:v", "1", join(dir, "app.png"));
  const wide = await still("fit-wide", { layout: "columns", heading: "App preview with callouts", columns: [
    { label: "dashboard", src: "app.png", badge: "live build", callouts: [{ text: "Deploy button", x: 0.86, y: 0.17 }, { text: "Status bar", x: 0.15, y: 0.89 }] },
    { label: "result", text: "Ship faster", note: "Callouts pin directly to relative coordinates on the screenshot.", badge: "verified" },
  ] });
  expect(bounds(wide, blue)![0]).toBeGreaterThan(0);

  mkdirSync(join(base, "fit-tall"), { recursive: true });
  ffmpeg("-f", "lavfi", "-i", "color=c=0x3366aa:s=600x1200", "-frames:v", "1", join(base, "fit-tall", "tall.png"));
  const tall = await still("fit-tall", { layout: "columns", heading: "A tall screenshot", columns: [
    { label: "phone", src: "tall.png", badge: { text: "fixed", class: "ok" }, callouts: [{ text: "top", x: 0.5, y: 0.1 }] },
    { text: "Ship", note: "a note" },
  ] });
  const [shot, badge] = [bounds(tall, blue)!, bounds(tall, ok)!];
  expect(badge[3]).toBeLessThan(959);
  expect(shot[3]).toBeLessThan(badge[1]);
}, 60_000);

test.skipIf(!hasRenderer)("an arrow between boxes too close for it fails the slide", async () => {
  const nodes = [{ text: "scene.json", at: [1, 1] }, { text: "layout.ts", at: [2, 1] }] as any;
  await expect(still("no-room", { layout: "flow", grid: [12, 1], nodes, edges: [{ from: "scene.json", to: "layout.ts" }] })).rejects.toThrow(
    'no room for the arrow from "scene.json"',
  );
}, 30_000);

test.skipIf(!chromium)("parallel capture writes the same frames as one at a time", async () => {
  const dir = join(base, "parallel");
  mkdirSync(dir, { recursive: true });
  const bodies = ['<div class="box pop">one</div>', '<div class="box new">two</div><div class="box ok pop d2">three</div>', '<svg width="300" height="40"><path class="draw" style="stroke:#fff;stroke-width:4" d="M0 20H290"/></svg>'];
  const css = readFileSync(join(import.meta.dir, "slide.css"), "utf8");
  const opts = { width: 640, height: 320, fps: 30, css, maxAnim: 3, root: dir };
  const shots = async (n: number) => {
    const pages = bodies.map((b, i) => {
      writeFileSync(join(dir, `${i}.html`), `<body>${b}</body>`);
      return { name: `${i}.html`, html: join(dir, `${i}.html`), outDir: join(dir, `n${n}`, String(i)) };
    });
    const parts = await captureAll(chromium!, pages, opts, n);
    const files = pages.flatMap((p) => readdirSync(join(p.outDir, "0")).map((f) => readFileSync(join(p.outDir, "0", f))));
    return { parts, files };
  };
  const [one, three] = [await shots(1), await shots(3)];
  expect(three.parts).toEqual(one.parts);
  expect(three.files.length).toBeGreaterThan(30);
  expect(three.files.every((f, i) => f.equals(one.files[i]))).toBe(true);
}, 60_000);

const profiles = () => readdirSync(tmpdir()).filter((d) => d.startsWith(`jjx-chromium-${process.pid}-`)).length;

test.skipIf(!chromium)("a slide that never finishes loading times out and cleans up", async () => {
  const before = profiles();
  const dir = join(base, "hang");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "1.html"), "<script>window.slideReady = new Promise(() => {})</script>");
  const browser = await launch(chromium!, 2000);
  try {
    const opts = { width: 320, height: 160, fps: 30, css: "", maxAnim: 3, root: dir };
    await expect(browser.capture(join(dir, "1.html"), join(dir, "out"), opts)).rejects.toThrow("timed out");
  } finally {
    await browser.close();
  }
  expect(profiles()).toBe(before);
}, 30_000);

test.skipIf(!chromium)("a failing slide among parallel ones names that slide and closes every browser", async () => {
  const before = profiles();
  const dir = join(base, "hang-parallel");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "ok.html"), "<body>fine</body>");
  writeFileSync(join(dir, "hang.html"), "<script>window.slideReady = new Promise(() => {})</script>");
  const pages = ["ok", "hang", "ok"].map((n, i) => ({ name: `${n}.html`, html: join(dir, `${n}.html`), outDir: join(dir, "out", String(i)) }));
  const opts = { width: 320, height: 160, fps: 30, css: "", maxAnim: 3, root: dir };
  await expect(captureAll(chromium!, pages, opts, 3, 2000)).rejects.toThrow("hang.html: timed out");
  expect(profiles()).toBe(before);
}, 30_000);

test("a browser that never starts fails fast and cleans up", async () => {
  const before = profiles();
  const fake = join(base, "fake-chromium");
  writeFileSync(fake, "#!/bin/sh\nexec sleep 30\n", { mode: 0o755 });
  await expect(launch(fake, 500)).rejects.toThrow("timed out");
  writeFileSync(fake, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  await expect(launch(fake, 500)).rejects.toThrow("exited");
  await expect(launch(join(base, "no-such-chromium"), 500)).rejects.toThrow();
  await Bun.sleep(100);
  expect(profiles()).toBe(before);
});

test("a failed navigation fails the slide and leaves nothing waiting", async () => {
  // DevTools that answers every call, except that navigating fails.
  const fake = join(base, "fake-devtools");
  writeFileSync(fake, `#!/usr/bin/env bun
const server = Bun.serve({ port: 0, fetch: (req, s) => (s.upgrade(req) ? undefined : new Response()), websocket: { message(ws, m) {
  const { id, method } = JSON.parse(String(m));
  ws.send(JSON.stringify(method === "Page.navigate" ? { id, error: { message: "navigation failed" } } : { id, result: { targetId: "t", sessionId: "s" } }));
} } });
console.error("DevTools listening on ws://127.0.0.1:" + server.port + "/x");`, { mode: 0o755 });
  const browser = await launch(fake, 300);
  const unhandled: unknown[] = [];
  const onRejection = (e: unknown) => unhandled.push(e);
  process.on("unhandledRejection", onRejection);
  try {
    const opts = { width: 320, height: 160, fps: 30, css: "", maxAnim: 3, root: base };
    await expect(browser.capture(join(base, "1.html"), join(base, "out"), opts)).rejects.toThrow("navigation failed");
    await Bun.sleep(500);
  } finally {
    process.off("unhandledRejection", onRejection);
    await browser.close();
  }
  expect(unhandled).toEqual([]);
});

test.skipIf(!Bun.which("uv"))("tts.py refuses model files that don't match their checksums", () => {
  const dir = join(base, "kokoro");
  mkdirSync(dir, { recursive: true });
  for (const f of ["kokoro-v1.0.onnx", "voices-v1.0.bin"]) writeFileSync(join(dir, f), "not the model");
  writeFileSync(join(dir, "job.json"), JSON.stringify({ items: [] }));
  const r = Bun.spawnSync(["uv", "run", "--quiet", "--script", join(import.meta.dir, "tts.py"), join(dir, "job.json")], {
    env: { ...process.env, JJX_KOKORO_DIR: dir },
  });
  expect(r.exitCode).not.toBe(0);
  expect(r.stderr.toString()).toContain("SHA-256");
}, 120_000);

test.skipIf(!hasVoice)("a narrated video passes; a muted voice or a missing caption fails it", () => {
  const dir = scene("narrated", [
    { body: '<div class="box">one</div>', narration: "This is the first slide." },
    { body: '<div class="box ok">two</div>', narration: "And this is the second. It has two sentences." },
  ]);
  expect(run("render.ts", dir).code).toBe(0);
  const ok = run("check.ts", dir);
  expect(ok.out).toContain("PASS");
  expect(ok.code).toBe(0);

  const video = `${dir}.mp4`;
  const good = join(base, "narrated-good.mp4");
  ffmpeg("-i", video, "-c", "copy", good);
  const [voice, cue] = [manifest(dir).slides[1].narration, manifest(dir).slides[1].cues[1]];
  ffmpeg("-i", good, "-c:v", "copy", "-af", `volume=0:enable='between(t,${voice.start},${voice.end})'`, video);
  const muted = run("check.ts", dir);
  expect(muted.code).toBe(1);
  expect(muted.out).toContain("FAIL slide 2: no voice");

  ffmpeg("-i", good, "-c:a", "copy", "-vf", `drawbox=y=960:w=1920:h=120:color=0x0b0c0f:t=fill:enable='between(t,${cue.start},${cue.end})'`, video);
  const blank = run("check.ts", dir);
  expect(blank.code).toBe(1);
  expect(blank.out).toContain("FAIL slide 2: no caption 2");
}, 180_000);

test.skipIf(!hasVoice)("an element with data-cue appears when its sentence starts", () => {
  const dir = scene("cues", [
    { body: '<div class="box">plan</div><div class="box ok pop" data-cue="2">done</div>', narration: "First there is a plan. Then it gets done." },
    { body: '<div class="box accent">next</div>', narration: "Then the next slide fades in." },
  ]);
  expect(run("render.ts", dir).code).toBe(0);
  const parts = manifest(dir).slides;
  expect(parts.map((p: any) => p.label)).toEqual(["1", "1.2", "2"]);
  expect(parts[1].narration.start).toBeGreaterThan(parts[0].narration.end);
  const r = run("check.ts", dir);
  expect(r.out).toContain("PASS");
  expect(r.code).toBe(0);
}, 180_000);

test("doctor --skill checks only that skill's tools", () => {
  const doctor = (...args: string[]) => {
    const r = Bun.spawnSync(["bun", join(import.meta.dir, "doctor.ts"), ...args], { env: { ...process.env, HOME: base, JJX_KOKORO_DIR: base } });
    return { code: r.exitCode, out: r.stdout.toString() + r.stderr.toString() };
  };
  const ketchup = doctor("--skill", "ketchup").out;
  expect(ketchup).not.toMatch(/uv \(|kokoro|mermaid/);
  const narrated = doctor("--skill", "narrated").out;
  expect(narrated).toContain("missing kokoro model");
  expect(narrated).not.toContain("mermaid");
  expect(doctor("--skill", "youtube").out).toContain("missing mermaid");
  for (const bad of [["--skill"], ["--skill", "bogus"], ["--nope", "ketchup"]]) expect(doctor(...bad)).toMatchObject({ code: 1 });
});
