// Headless Chromium over the DevTools protocol (Bun's WebSocket; no npm deps).
// Captures a slide's build-in animation frame by frame: every animation is paused,
// then seeked, so frames are deterministic and the last frame is the still slide.
// A slide loads files only from the scene root: no network, no other files.
import { linkSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Playwright's Chromium first (no system package needed), then PATH. $JJX_CHROMIUM overrides.
export function findChromium(): string | null {
  const env = process.env.JJX_CHROMIUM;
  if (env) return existsSync(env) ? env : null;
  const base = join(process.env.HOME || homedir(), ".cache/ms-playwright");
  const builds: [string, string][] = [
    ["chromium_headless_shell-", "chrome-headless-shell-linux64/chrome-headless-shell"],
    ["chromium-", "chrome-linux64/chrome"],
  ];
  if (existsSync(base)) {
    for (const [prefix, rel] of builds) {
      const dirs = readdirSync(base).filter((d) => d.startsWith(prefix)).sort().reverse();
      for (const d of dirs) if (existsSync(join(base, d, rel))) return join(base, d, rel);
    }
  }
  for (const name of ["chromium", "chromium-browser", "google-chrome-stable", "google-chrome"]) {
    const p = Bun.which(name);
    if (p) return p;
  }
  return null;
}

// Whether a file: URL names a file inside root (after symlinks).
export function insideRoot(url: string, root: string): boolean {
  if (!url.startsWith("file:")) return false;
  try {
    return realpathSync(fileURLToPath(url)).startsWith(root + sep);
  } catch {
    return false;
  }
}

type Msg = { id?: number; method?: string; sessionId?: string; params?: any; result?: any; error?: { message: string } };

// One part per reveal: part 0 is the slide as it loads, then one per `data-cue` value,
// whose elements appear when that narration sentence starts. Frames go to <outDir>/<k>/.
export interface Part {
  cue: number; // the sentence it starts at (1 = the slide's first)
  frames: number; // captured frames; the last one is the still
  text: string; // the slide's words at this part's still
}
export type CaptureOpts = { width: number; height: number; fps: number; css: string; maxAnim: number; root: string };
export interface Browser {
  capture(html: string, outDir: string, opts: CaptureOpts): Promise<Part[]>;
  close(): Promise<void>;
}

// Captures each page on up to `n` browsers at once. Each page has a browser to itself while it
// is captured, so its frames don't depend on `n`. On a failure, starts no more pages and throws
// the first failing page's error, prefixed with its name; every browser is closed either way.
export async function captureAll(
  bin: string, pages: { name: string; html: string; outDir: string }[], opts: CaptureOpts, n: number, timeout?: number,
): Promise<Part[][]> {
  const parts: Part[][] = [];
  const failed: { i: number; e: Error }[] = [];
  const started = await Promise.allSettled(Array.from({ length: Math.max(1, Math.min(n, pages.length)) }, () => launch(bin, timeout)));
  const browsers = started.flatMap((b) => (b.status === "fulfilled" ? [b.value] : []));
  try {
    const down = started.find((b) => b.status === "rejected");
    if (down) throw down.reason;
    let next = 0;
    await Promise.all(
      browsers.map(async (b) => {
        while (!failed.length && next < pages.length) {
          const i = next++;
          await b.capture(pages[i].html, pages[i].outDir, opts).then((p) => {
            parts[i] = p;
          }, (e) => {
            failed.push({ i, e });
          });
        }
      }),
    );
  } finally {
    await Promise.all(browsers.map((b) => b.close()));
  }
  if (failed.length) {
    const { i, e } = failed.sort((a, b) => a.i - b.i)[0];
    throw new Error(`${pages[i].name}: ${e.message}`);
  }
  return parts;
}

// Chromium now and then returns one frame of a slide with an alpha channel. FFmpeg restarts its filters when the
// pixel format changes inside a sequence, and the slide's hold is lost, so every frame is stored as plain RGB.
export function opaque(png: Buffer): Buffer {
  if (png[25] === 2) return png; // the PNG header's color type: 2 is RGB
  const r = Bun.spawnSync(["ffmpeg", "-v", "error", "-f", "png_pipe", "-i", "-", "-pix_fmt", "rgb24", "-f", "image2pipe", "-c:v", "png", "-"], { stdin: png });
  if (r.exitCode !== 0) throw new Error(`could not convert a frame: ${r.stderr.toString()}`);
  return Buffer.from(r.stdout);
}

// In-page helpers. Each part seeks only the animations that started with it.
const HELPERS = `window.__jjx = {
  seen: new Set(), anims: [], spans: [],
  start() {
    this.anims = document.getAnimations().filter((a) => !this.seen.has(a));
    let end = 0;
    this.spans = [];
    for (const a of this.anims) {
      this.seen.add(a);
      a.pause();
      const c = a.effect?.getComputedTiming();
      const t = c?.endTime;
      if (Number.isFinite(t)) end = Math.max(end, t);
      if (c) this.spans.push([c.delay, t]);
    }
    return end / 1000;
  },
  seek(ms) {
    for (const a of this.anims) a.currentTime = ms;
    return new Promise((r) => requestAnimationFrame(() => r(0)));
  },
  // Whether anything moves between two times. Motion waits for its word, so a sentence has long still stretches.
  moves(from, to) { return this.spans.some(([a, b]) => a < to && b > from); },
  frame: () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  // The sentences on which something happens: reveals, or the beats of another motion style (motion.ts).
  cues: () => window.jjxBeats ?? [...new Set([...document.querySelectorAll("[data-cue]")].map((e) => Number(e.dataset.cue)))].sort((a, b) => a - b),
  async reveal(n) {
    document.querySelectorAll('[data-cue="' + n + '"]').forEach((e) => (e.dataset.on = ""));
    window.jjxBeat?.(n);
    await this.frame();
    return this.start();
  },
};`;

// `timeout` (ms) bounds startup and every DevTools call, including a slide's load and `window.slideReady`.
export async function launch(bin: string, timeout = 30_000): Promise<Browser> {
  const profile = mkdtempSync(join(tmpdir(), `jjx-chromium-${process.pid}-`));
  let proc: Bun.Subprocess<"ignore", "ignore", "pipe"> | undefined;
  let ws: WebSocket | undefined;
  const close = async () => {
    ws?.close();
    proc?.kill();
    await proc?.exited;
    rmSync(profile, { recursive: true, force: true });
  };
  const timed = <T>(p: Promise<T>, what: string): Promise<T> => {
    let timer: Timer;
    const late = new Promise<never>((_, fail) => {
      timer = setTimeout(() => fail(new Error(`timed out after ${timeout} ms: ${what}`)), timeout);
    });
    return Promise.race([p, late]).finally(() => clearTimeout(timer));
  };

  try {
    proc = Bun.spawn(
      [
        bin, "--headless", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--hide-scrollbars", "--no-first-run", "--mute-audio",
        "--host-resolver-rules=MAP * ~NOTFOUND", // no DNS: blocks the network for anything the Fetch jail below misses
        "about:blank",
      ],
      { stdout: "ignore", stderr: "pipe" },
    );
    const reader = proc.stderr.getReader();
    let log = "";
    const url = await timed(
      (async () => {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) throw new Error(`chromium exited before DevTools came up:\n${log}`);
          log += new TextDecoder().decode(value);
          const m = log.match(/DevTools listening on (ws:\/\/\S+)/);
          if (m) return m[1];
        }
      })(),
      "chromium startup",
    );
    reader.releaseLock();
    proc.stderr.cancel().catch(() => {});
    const socket = new WebSocket(url);
    ws = socket;
    await timed(
      new Promise((ok, fail) => {
        socket.onopen = ok;
        socket.onerror = fail;
      }),
      "DevTools connection",
    );
  } catch (e) {
    await close();
    throw e;
  }
  const socket = ws!;

  let nextId = 0;
  let gone: Error | undefined;
  const pending = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void }>();
  const waiters: { method: string; sessionId?: string; ok: () => void; fail: (e: Error) => void }[] = [];
  const roots = new Map<string, string>(); // sessionId -> scene root
  socket.onclose = () => {
    gone = new Error("chromium disconnected");
    for (const p of pending.values()) p.fail(gone);
    pending.clear();
    for (const w of waiters.splice(0)) w.fail(gone);
  };
  const send = (method: string, params: object = {}, sessionId?: string): Promise<any> => {
    if (gone) return Promise.reject(gone);
    const id = ++nextId;
    const reply = new Promise((ok, fail) => pending.set(id, { ok, fail }));
    socket.send(JSON.stringify({ id, method, params, sessionId }));
    return timed(reply, method).finally(() => pending.delete(id));
  };
  socket.onmessage = (e) => {
    const msg: Msg = JSON.parse(String(e.data));
    if (msg.id !== undefined) {
      const p = pending.get(msg.id);
      msg.error ? p?.fail(new Error(msg.error.message)) : p?.ok(msg.result);
    } else if (msg.method === "Fetch.requestPaused") {
      const { requestId, request } = msg.params;
      const ok = insideRoot(request.url, roots.get(msg.sessionId!) ?? "\0");
      send(ok ? "Fetch.continueRequest" : "Fetch.failRequest", ok ? { requestId } : { requestId, errorReason: "AccessDenied" }, msg.sessionId).catch(() => {});
    } else if (msg.method) {
      const i = waiters.findIndex((w) => w.method === msg.method && w.sessionId === msg.sessionId);
      if (i >= 0) waiters.splice(i, 1)[0].ok();
    }
  };
  const once = (method: string, sessionId: string) =>
    timed(new Promise<void>((ok, fail) => waiters.push({ method, sessionId, ok, fail })), method);
  const evaluate = async (sessionId: string, expression: string) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };

  return {
    async capture(html, outDir, { width, height, fps, css, maxAnim, root }) {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      roots.set(sessionId, realpathSync(root));
      try {
        await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] }, sessionId);
        await send("Page.enable", {}, sessionId);
        await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
        await Promise.all([once("Page.loadEventFired", sessionId), send("Page.navigate", { url: pathToFileURL(html).href }, sessionId)]);
        let end: number = await evaluate(
          sessionId,
          `(async () => {
            ${HELPERS}
            const base = document.createElement("style"); // first in <head>, so the slide's own styles win
            base.textContent = ${JSON.stringify(css)};
            document.head.prepend(base);
            await document.fonts.ready;
            if (window.slideReady) await window.slideReady;
            await __jjx.frame();
            return __jjx.start();
          })()`,
        );
        const cues: number[] = await evaluate(sessionId, "__jjx.cues()");
        rmSync(outDir, { recursive: true, force: true });
        const parts: Part[] = [];
        for (const [k, cue] of [1, ...cues].entries()) {
          if (k > 0) end = await evaluate(sessionId, `__jjx.reveal(${cue})`);
          const animSeconds = Math.min(end, maxAnim);
          const frames = Math.max(1, Math.ceil(animSeconds * fps) + 1);
          mkdirSync(join(outDir, String(k)), { recursive: true });
          const file = (f: number) => join(outDir, String(k), `${String(f).padStart(4, "0")}.png`);
          for (let f = 0; f < frames; f++) {
            const [was, now] = [((f - 1) / fps) * 1000, Math.min(f / fps, animSeconds) * 1000];
            if (f && !(await evaluate(sessionId, `__jjx.moves(${was}, ${now})`))) {
              linkSync(file(f - 1), file(f));
              continue;
            }
            await evaluate(sessionId, `__jjx.seek(${now})`);
            // These PNGs are transient, so favor capture speed over compression.
            const { data } = await send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true }, sessionId);
            writeFileSync(file(f), opaque(Buffer.from(data, "base64")));
          }
          // An <img>'s words aren't text, so a screenshot never counts toward the hold.
          parts.push({ cue, frames, text: await evaluate(sessionId, "document.body ? document.body.innerText : ''") });
        }
        return parts;
      } finally {
        roots.delete(sessionId);
        for (const w of waiters.filter((w) => w.sessionId === sessionId)) waiters.splice(waiters.indexOf(w), 1)[0].fail(new Error("slide closed"));
        await send("Target.closeTarget", { targetId }).catch(() => {});
      }
    },
    close,
  };
}
