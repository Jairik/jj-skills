// End to end: render.ts + check.ts on tiny scenes. Skipped when Chromium/ffmpeg (or Kokoro) are missing.
import { afterAll, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { captureAll, findChromium, launch } from "./chromium.ts";
import { expand, type LayoutFields } from "./layout.ts";

const chromium = findChromium();
const hasRenderer = !!chromium && !!Bun.which("ffmpeg");
const kokoro = process.env.JJX_KOKORO_DIR || join(homedir(), ".cache/jjx/kokoro");
const hasVoice = hasRenderer && !!Bun.which("uv") && existsSync(join(kokoro, "kokoro-v1.0.onnx"));
const phonon = process.env.JJX_PHONON_DIR || join(homedir(), ".cache/jjx/phonon");
const hasPhonon = hasVoice && existsSync(join(phonon, "align.onnx"));
const base = mkdtempSync(join(tmpdir(), "jjx-video-test-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const run = (script: string, dir: string, env = process.env, args: string[] = []) => {
  const r = Bun.spawnSync(["bun", join(import.meta.dir, script), dir, ...args], { env });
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
  expect(existsSync(join(dir, "build/check/contact.png"))).toBe(true);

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

test.skipIf(!hasRenderer)("a changed screenshot is recaptured and saturated edges match the encoded hold", () => {
  const dir = join(base, "screenshot-change");
  mkdirSync(dir);
  const slides = [
    { layout: "title", title: "A stable title", subtitle: "Stable." },
    { layout: "columns", columns: [{ src: "screen.png" }], subtitle: "A real screen." },
    { html: "custom.html", subtitle: "A custom slide." },
  ];
  writeFileSync(join(dir, "scene.json"), JSON.stringify({ slides }));
  const render = (color: string) => {
    // Replace both assets in place while keeping the scene and filenames unchanged.
    ffmpeg("-f", "lavfi", "-i", `color=c=${color}:s=640x360`, "-frames:v", "1", join(dir, "screen.png"));
    writeFileSync(join(dir, "custom.html"), `<body><div class="box">${color} capture</div></body>`);
    expect(run("render.ts", dir).code).toBe(0);
    expect(run("check.ts", dir).out).toContain("PASS");
    return manifest(dir).slides.map(({ still }: { still: string }) => Bun.hash(readFileSync(join(dir, "build", still))));
  };
  const first = render("red");
  const next = render("green");
  expect(first[0]).toBe(next[0]);
  expect(first[1]).not.toBe(next[1]);
  expect(first[2]).not.toBe(next[2]);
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
  const ok = (r: number, g: number, b: number) => g > 220 && r > 170 && b < 130;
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

test.skipIf(!hasRenderer)("text or an arrow label with no room fails the slide, naming it", async () => {
  const flow = (columns: number, text: string, label?: string): LayoutFields => ({
    layout: "flow", grid: [columns, 1], nodes: [{ text, at: [1, 1] }, { text: "layout.ts", at: [2, 1] }], edges: [{ from: text, to: "layout.ts", label }],
  });
  await expect(still("no-text-room", flow(12, "scene.json"))).rejects.toThrow('too much text: "scene.json" does not fit');
  await expect(still("no-label-room", flow(6, "plan", "a label far longer than its arrow"))).rejects.toThrow('no room for the label "a label far longer than its arrow"');
  const items = Array.from({ length: 24 }, (_, i) => `a line that takes room number ${i}`);
  await expect(still("too-long", { layout: "compare", sides: [{ items }, { text: "x" }] })).rejects.toThrow("too much text");
}, 30_000);

test.skipIf(!hasRenderer)("every layout draws, and its text grows to use the slide", async () => {
  const lit = (r: number, g: number, b: number) => r + g + b > 420; // text and bars, not cards or background
  const short = { text: "Short", at: [1, 1] as [number, number] };
  const slides: LayoutFields[] = [
    { layout: "title", title: "Short", points: ["One", "Two"] },
    { layout: "number", stats: [{ value: "42" }] },
    { layout: "compare", sides: [{ text: "One" }, { text: "Two" }], arrow: true },
    { layout: "steps", steps: Array.from({ length: 6 }, (_, i) => ({ text: `Step ${i}` })) },
    { layout: "timeline", events: [{ at: "1 s", text: "One" }, { at: "2 s", text: "Two" }] },
    { layout: "chart", bars: [{ label: "One", value: 1 }, { label: "Two", value: 2 }] },
    { layout: "flow", nodes: [short, { text: "Next", at: [2, 1] }], edges: [{ from: "Short", to: "Next", label: "then" }] },
    { layout: "columns", columns: [{ text: "One" }, { lines: ["two"] }] },
  ];
  for (const f of slides) {
    const box = bounds(await still(`grow-${f.layout}`, f), lit)!;
    expect(box[2] - box[0]).toBeGreaterThan(f.layout === "number" ? 100 : 600);
    expect(Math.min(...box)).toBeGreaterThan(0);
  }
}, 60_000);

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

test.skipIf(!hasVoice)("layout narration groups duplicate reveals, retries on CPU and reuses complete clips", () => {
  const dir = join(base, "layout-voice");
  const build = join(dir, "build");
  const bin = join(dir, ".cache/jjx/kokoro-cuda/bin");
  mkdirSync(bin, { recursive: true });
  const slides = [{ layout: "columns", narration: "Start here. Look closer. Now we are done.", columns: [
    { text: "start" }, { text: "done", cue: 3, badge: { text: "ready", cue: 3 } },
  ] }];
  writeFileSync(join(dir, "scene.json"), JSON.stringify({ slides }));
  // Simulate a broken GPU environment and driver, regardless of the host's hardware.
  const fake = (name: string, body: string) => {
    const file = join(bin, name);
    writeFileSync(file, `#!/bin/sh\n${body}\n`);
    chmodSync(file, 0o755);
  };
  const ff = Bun.which("ffmpeg");
  fake("python", "exit 1");
  fake("nvidia-smi", "exit 0");
  fake("ffmpeg", `case " $* " in *" h264_nvenc "*) exit 1;; esac\nexec "${ff}" "$@"`);
  const env = { ...process.env, HOME: dir, JJX_KOKORO_DIR: kokoro, JJX_CHROMIUM: chromium ?? "",
    JJX_VIDEO_GPU: "1", PATH: `${bin}:${process.env.PATH}`, UV_CACHE_DIR: process.env.UV_CACHE_DIR ?? join(homedir(), ".cache/uv"),
    UV_PYTHON_INSTALL_DIR: process.env.UV_PYTHON_INSTALL_DIR ?? join(homedir(), ".local/share/uv/python") };
  const first = run("render.ts", dir, env);
  expect(first.out).toContain("retrying on CPU");
  expect(first.out).toContain("retrying with libx264");
  expect(first.code).toBe(0);
  const parts = manifest(dir).slides;
  expect(parts.map((p: { label: string }) => p.label)).toEqual(["1", "1.3"]);
  expect(parts[0].cues).toHaveLength(2);
  expect(run("check.ts", dir).out).toContain("PASS");
  const pixels = (name: string) => ffmpeg("-i", join(build, "check", name), "-f", "rawvideo", "-pix_fmt", "rgb24", "-");
  expect(pixels("contact.png").equals(pixels("s01.3-1.png"))).toBe(true);
  const cached = run("render.ts", dir, { ...env, JJX_VIDEO_GPU: "0" });
  expect(cached.code).toBe(0);
  expect(cached.out).toContain("encoder: libx264");
  expect(cached.out).not.toMatch(/Kokoro:|retrying/);

  // Losing one WAV should regenerate just that clip even when its cue file survived.
  const job = () => JSON.parse(readFileSync(join(build, "tts-job.json"), "utf8"));
  const lost = job().items[0];
  rmSync(lost.out);
  expect(run("render.ts", dir, { ...env, JJX_VIDEO_GPU: "0" }).code).toBe(0);
  expect(job().items).toEqual([lost]);
  expect(existsSync(lost.out)).toBe(true);
}, 180_000);

test.skipIf(!hasVoice)("a random voice is chosen once per build; explicit voices win", () => {
  const dir = scene("voice-pick", [
    { body: '<div class="box">one</div>', narration: "One short line." },
    { body: '<div class="box ok">two</div>', narration: "Another short line." },
  ]);
  const voices = ["am_adam", "am_liam", "af_heart", "am_santa", "bm_george", "bm_lewis"];
  const first = run("render.ts", dir, process.env, ["--random-voice"]);
  expect(first.code).toBe(0);
  const picked = manifest(dir).voice;
  expect(voices).toContain(picked);
  expect(first.out).toContain(`voice: ${picked}`);
  expect(readFileSync(join(dir, "build/voice.txt"), "utf8").trim()).toBe(picked);
  const again = run("render.ts", dir, process.env, ["--random-voice"]);
  expect(again.code).toBe(0);
  expect(again.out).not.toContain("Kokoro:");
  expect(manifest(dir).voice).toBe(picked);

  // If the first pick was George, the override below will use a cached clip.
  const job = () => JSON.parse(readFileSync(join(dir, "build/tts-job.json"), "utf8"));
  const initialJob = job();
  const edit = (voice?: string) => {
    const raw = JSON.parse(readFileSync(join(dir, "scene.json"), "utf8"));
    if (voice) raw.voice = voice;
    else delete raw.voice;
    writeFileSync(join(dir, "scene.json"), JSON.stringify(raw));
  };
  edit("am_adam");
  expect(run("render.ts", dir, process.env, ["--random-voice"]).code).toBe(0);
  expect(manifest(dir).voice).toBe("am_adam");

  const british = run("render.ts", dir, process.env, ["--voice", "bm_george", "--random-voice"]);
  expect(british.code).toBe(0);
  expect(manifest(dir).voice).toBe("bm_george");
  expect(british.out).toContain("voice: bm_george (en-gb)");
  expect(picked === "bm_george" ? initialJob : job()).toMatchObject({ voice: "bm_george", lang: "en-gb" });

  expect(run("render.ts", dir, process.env, ["--voice", "af_bella"]).code).toBe(0);
  expect(manifest(dir).voice).toBe("af_bella");

  edit();
  expect(run("render.ts", dir).code).toBe(0);
  expect(manifest(dir).voice).toBe(hasPhonon ? "Preston" : "af_heart");
}, 180_000);

test.skipIf(!hasVoice)("without Phonon, Kokoro voices the whole video and the manifest says so", () => {
  const dir = scene("voice-fallback", [{ body: '<div class="box">one</div>', narration: "One short line. Then another." }]);
  const env = { ...process.env, JJX_PHONON_DIR: join(base, "no-phonon") };
  const r = run("render.ts", dir, env);
  expect(r.out).toContain("Kokoro's af_heart speaks instead of Preston");
  expect(r.code).toBe(0);
  expect(manifest(dir).voice).toBe("af_heart");

  // Broken files are the same as none.
  mkdirSync(join(base, "no-phonon"));
  writeFileSync(join(base, "no-phonon/align.onnx"), "not the model");
  const broken = run("render.ts", dir, env);
  expect(broken.out).toContain("does not match its SHA-256");
  expect(broken.code).toBe(0);
  expect(manifest(dir).voice).toBe("af_heart");
}, 180_000);

test.skipIf(!hasPhonon)("Phonon speaks by default, with a time for every spoken word", () => {
  const dir = scene("voice-phonon", [{ body: '<div class="box">one</div>', narration: "The median was 46 milliseconds, and the A P I kept 99% \u2014 of it." }]);
  const r = run("render.ts", dir);
  expect(r.out).toContain("Phonon: cpu");
  expect(r.code).toBe(0);
  expect(manifest(dir).voice).toBe("Preston");
  const [item] = JSON.parse(readFileSync(join(dir, "build/tts-job.json"), "utf8")).items;
  const { duration, cues } = JSON.parse(readFileSync(`${item.out}.json`, "utf8"));
  const { words } = cues[0];
  expect(words).toHaveLength(item.spoken[0].split(/\s+/).length);
  expect(words).toEqual([...words].sort((a: number, b: number) => a - b));
  expect(words[0]).toBeLessThan(0.3);
  expect(words.at(-1)).toBeGreaterThan(duration * 0.7);
  expect(words.at(-1)).toBeLessThan(duration);
  expect(run("check.ts", dir).out).toContain("PASS");

  // A misspelled voice is an error, not a reason to use another one.
  const typo = run("render.ts", dir, process.env, ["--voice", "Prestn"]);
  expect(typo.code).toBe(1);
  expect(typo.out).toContain("no Phonon voice called Prestn; there are: Zoey");
}, 180_000);

test.skipIf(!hasVoice)("identical narration reuses one clip across slides, rerenders and reorders", () => {
  const dir = scene("voice-reuse", [
    { body: '<div class="box">one</div>', narration: "The same line here." },
    { body: '<div class="box new">two</div>', narration: "The same line here." },
    { body: '<div class="box ok">three</div>', narration: "A different line." },
  ]);
  const build = join(dir, "build");
  const wavs = () => readdirSync(build).filter((f) => /^narr-.*\.wav$/.test(f)).sort();
  const job = () => JSON.parse(readFileSync(join(build, "tts-job.json"), "utf8"));
  expect(run("render.ts", dir, process.env, ["--random-voice"]).code).toBe(0);
  const picked = manifest(dir).voice;
  expect(wavs()).toHaveLength(2);
  expect(job().items).toHaveLength(2);
  expect(new Set(job().items.map((i: { out: string }) => i.out)).size).toBe(2);
  const before = wavs();

  const rerun = run("render.ts", dir, process.env, ["--random-voice"]);
  expect(rerun.code).toBe(0);
  expect(rerun.out).not.toContain("Kokoro:");
  expect(manifest(dir).voice).toBe(picked);
  expect(wavs()).toEqual(before);

  const raw = JSON.parse(readFileSync(join(dir, "scene.json"), "utf8"));
  raw.slides.reverse();
  writeFileSync(join(dir, "scene.json"), JSON.stringify(raw));
  const reordered = run("render.ts", dir, process.env, ["--random-voice"]);
  expect(reordered.code).toBe(0);
  expect(reordered.out).not.toContain("Kokoro:");
  expect(manifest(dir).voice).toBe(picked);
  expect(wavs()).toEqual(before);

  // A missing WAV or cue file regenerates just that clip, and the job lists it once.
  for (const suffix of ["", ".json"]) {
    rmSync(join(build, before[0] + suffix));
    const r = run("render.ts", dir, process.env, ["--random-voice"]);
    expect(r.code).toBe(0);
    expect(job().items).toHaveLength(1);
    expect(job().items[0].out).toBe(join(build, before[0]));
    expect(existsSync(join(build, before[0]))).toBe(true);
    expect(existsSync(join(build, `${before[0]}.json`))).toBe(true);
  }
}, 180_000);

test.skipIf(!hasRenderer)("voice flags leave a silent scene alone", () => {
  const dir = scene("voice-silent", [{ body: '<div class="box">quiet</div>', subtitle: "No voice." }]);
  const r = run("render.ts", dir, process.env, ["--random-voice"]);
  expect(r.code).toBe(0);
  expect(manifest(dir).voice).toBeUndefined();
  expect(existsSync(join(dir, "build/voice.txt"))).toBe(false);
  expect(run("render.ts", dir, process.env, ["--bogus"]).out).toContain("unknown argument");
  expect(run("render.ts", dir, process.env, ["--voice"]).out).toContain("--voice needs");
}, 60_000);

test.skipIf(!hasVoice)("a locked script and its visuals render, reusing the voice script.ts made", () => {
  const dir = join(base, "locked");
  mkdirSync(dir);
  const script = { facts: { F1: "The queue answers at once.", F2: "14 files." }, skip: { F2: "trivia" }, slides: [{ facts: ["F1"], narration: "A job arrives. The queue answers at once." }] };
  const visuals = (cue: number, extra = {}) => [{ layout: "compare", sides: [{ text: "Job" }, { text: "Answer in 9 ms", cue }], ...extra }];
  const write = (name: string, v: unknown) => writeFileSync(join(dir, name), JSON.stringify(v));
  write("script.json", script);
  const voiced = run("script.ts", dir);
  expect(voiced.out).toContain("script ok: 1 slides, 2 sentences, 1 facts used, 1 skipped");
  expect(voiced.code).toBe(0);
  expect(run("render.ts", dir).out).toContain("visuals.json");

  write("visuals.json", visuals(3, { nodes: [] }));
  expect(run("render.ts", dir, process.env, ["--slides"]).out).toContain('compare: "nodes" is not shown here');
  write("visuals.json", visuals(3));
  expect(run("render.ts", dir, process.env, ["--slides"]).out).toContain('data-cue="3" must be a sentence number from 2 to 2');
  write("visuals.json", visuals(2));
  const slides = run("render.ts", dir, process.env, ["--slides"]);
  expect(slides.out).toContain("note: slide 1 shows 9, which no fact contains");
  expect(slides.out).toContain("slides ok: 1 slides, 1 reveals");
  expect(existsSync(`${dir}.mp4`)).toBe(false);

  const r = run("render.ts", dir);
  expect(r.code).toBe(0);
  expect(r.out).not.toContain("Kokoro:");
  expect(run("check.ts", dir).out).toContain("PASS");

  write("script.json", { ...script, skip: {} });
  expect(run("render.ts", dir).out).toContain("fact F2 is never used");
}, 180_000);

test("doctor lists missing tools and rejects arguments", () => {
  const doctor = (...args: string[]) => {
    const r = Bun.spawnSync(["bun", join(import.meta.dir, "doctor.ts"), ...args], { env: { ...process.env, HOME: base, JJX_KOKORO_DIR: base } });
    return { code: r.exitCode, out: r.stdout.toString() + r.stderr.toString() };
  };
  const { code, out } = doctor();
  expect(code).toBe(1);
  expect(out).toContain("missing kokoro model");
  expect(out).toContain("missing mermaid");
  expect(out).toContain("note phonon model not set up");
  expect(doctor("--skill")).toMatchObject({ code: 1, out: expect.stringContaining("usage") });
});

for (const motion of ["spotlight", "camera", "live", "map"])
  test.skipIf(!hasVoice)(`the ${motion} style renders and passes the check`, () => {
    const dir = join(base, `motion-${motion}`);
    mkdirSync(dir, { recursive: true });
    const slides = [
      { layout: "sequence", actors: ["a", "b"], messages: [{ from: "a", to: "b", text: "ask" }, { from: "b", to: "a", text: "answer", cue: 2 }], narration: "One side asks. The other one answers." },
      { layout: "diff", lines: ["-old()", "+fresh()"], notes: [{ on: "+fresh", text: "new", cue: 2 }], narration: "This was the old call. Here is the new one." },
    ];
    writeFileSync(join(dir, "scene.json"), JSON.stringify({ motion, slides }));
    const made = run("render.ts", dir);
    expect(made.out).toContain("2 reveals");
    const checked = run("check.ts", dir);
    expect(checked.out).toContain("PASS");
    const m = manifest(dir);
    // The voice talks over the motion instead of waiting for it.
    expect(m.slides[1].narration.start).toBeLessThan(m.slides[1].holdStart);
    expect(m.slides[2].start - m.slides[1].holdEnd).toBeCloseTo(motion === "map" ? 34 / 30 : 0.5, 2);
  }, 120_000);
