// How a video moves. The slides and their cues stay the same in every style; only what a cue does changes.
// `reveal` hides a cued element until its sentence. In the others everything is on screen from the start.
// The page gets each sentence's length, so motion can last as long as the words it goes with.

import { esc } from "./parts.ts";

export const MOTIONS: Record<string, string> = {
  reveal: "each part appears when it is said",
  spotlight: "everything is there; what is being said is lit and the rest dims",
  camera: "everything is there; the view moves in on what is being said",
  live: "the picture acts it out: code changes from old to new, messages travel, bars grow; other templates get the spotlight",
  map: "a spotlight, and the slides lie on one canvas the view flies across",
};

const CSS = `.dotted { position: absolute; width: 26px; height: 26px; margin: -13px; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 8px color-mix(in srgb, currentColor 30%, transparent); opacity: 0; }
body { overflow: hidden; } .layout { transform-origin: -64px -64px; }`;

// Runs once the slide's own layout is final. window.jjxBeat(n) starts sentence n's motion; chromium.ts calls it
// where a reveal would happen. Only script-made animations are used, so each beat's can be stepped on their own.
// A beat is a sentence, 2, or a phrase inside one, 2.01; `times` says when in its sentence a phrase is reached.
function page(motion: string, say: number[], times: Record<string, number>) {
  const layout = document.querySelector<HTMLElement>(".layout")!;
  const main = layout.querySelector<HTMLElement>(".main")!;
  type El = HTMLElement & { o?: number };
  const own = (e: Element) => Number((e as HTMLElement).dataset.beat ?? 0);
  const beats = [...new Set([...layout.querySelectorAll("[data-beat]")].map(own))].sort((a, b) => a - b);
  const PARTS = ".box:not(.actor), .code, .patch .line, .event, .bar-row, .file, .check, tr, .item, .tag, .msg, .badge, .band, .edge-label, .arrow, .val, .spot, .io, .layout > svg path";
  const live = motion === "live";
  const morph = live && main.classList.contains("diff");
  // What lights up or dims as one piece. Something inside a cued part, or inside a part that holds no cues, follows it.
  const units = [...layout.querySelectorAll<El>(`[data-beat], ${PARTS}`)].filter((e) => {
    if (morph && e.closest(".code")) return false;
    if (e.dataset.beat) return true;
    const outer = e.parentElement?.closest(`[data-beat], ${PARTS}`);
    return !outer || (!outer.matches("[data-beat]") && !!outer.querySelector("[data-beat]"));
  });
  // A sentence's phrases light up one after another and stay lit until it ends.
  const now = (b: number, n: number) => b > 0 && Math.floor(b) === Math.floor(n) && b <= n;
  const lit = (e: Element, n: number) => now(own(e), n) || [...e.querySelectorAll("[data-beat]")].some((x) => now(own(x), n)) || (n < 2 && !own(e));
  const run = (e: Element, frames: Keyframe[], seconds: number, delay = 0, easing = "cubic-bezier(0.45, 0, 0.2, 1)") =>
    e.animate(frames, { duration: seconds * 1000, delay: delay * 1000, fill: delay ? "forwards" : "both", easing });
  // Waiting parts stay readable: the viewer may look ahead. A traced value isn't known until its line has run.
  const traced = main.classList.contains("trace");
  const level = (e: Element, n: number) => (lit(e, n) ? 1 : own(e) > n ? (traced ? 0 : 0.6) : traced ? 1 : 0.75);
  const light = (n: number, delay: number) => {
    for (const e of units) {
      const to = level(e, n);
      if (e.o !== to) run(e, [{ opacity: e.o ?? 1 }, { opacity: to }], 0.45, delay);
      e.o = to;
    }
  };

  // The camera: scale and move the whole slide so the lit parts fill the view, never past the slide's edge.
  let view = { x: 0, y: 0, s: 1 };
  const place = (e: Element) => {
    if (e instanceof SVGElement) return null;
    let b = e as HTMLElement | null;
    const r = { x: 64, y: 64, w: (e as HTMLElement).offsetWidth, h: (e as HTMLElement).offsetHeight };
    for (; b && b !== layout; b = b.offsetParent as HTMLElement | null) {
      r.x += b.offsetLeft;
      r.y += b.offsetTop;
    }
    return r;
  };
  const aim = (next: typeof view, delay: number) => {
    const css = (v: typeof view) => `translate(${v.x}px, ${v.y}px) scale(${v.s})`;
    run(layout, [{ transform: css(view) }, { transform: css(next) }], 1.1, delay);
    view = next;
  };
  const move = (n: number, delay: number) => {
    const at = [...layout.querySelectorAll(`[data-beat="${n}"]`)].map(place).filter((r) => r !== null);
    if (!at.length) return aim({ x: 0, y: 0, s: 1 }, delay);
    const [x0, y0] = [Math.min(...at.map((r) => r.x)), Math.min(...at.map((r) => r.y))];
    const [x1, y1] = [Math.max(...at.map((r) => r.x + r.w)), Math.max(...at.map((r) => r.y + r.h))];
    const s = Math.min(1920 / (x1 - x0 + 220), 960 / (y1 - y0 + 200), 1.9);
    // A slight zoom only crops the heading, so what fills most of the slide is shown whole.
    if (s < 1.25) return aim({ x: 0, y: 0, s: 1 }, delay);
    const hold = (v: number, size: number) => Math.min(0, Math.max(size - size * s, v));
    aim({ s, x: hold(960 - ((x0 + x1) / 2) * s, 1920), y: hold(480 - ((y0 + y1) / 2) * s, 960) }, delay);
  };

  // Old code first. On its sentence the removed lines redden and close up while the new ones open.
  const lines = morph ? [...main.querySelectorAll<HTMLElement>(".line.add, .line.del")] : [];
  // The sentence that first speaks of new code, by the note on it; without one, the first cue.
  const fresh = [...main.querySelectorAll(".line.add .spot[data-beat]")].map(own);
  const change = fresh.length ? Math.min(...fresh) : (beats[0] ?? 1);
  if (morph) {
    const pane = main.querySelector<HTMLElement>(".code")!;
    pane.style.height = `${pane.offsetHeight}px`;
    for (const l of lines) {
      l.dataset.h = String(l.offsetHeight);
      l.dataset.bg = getComputedStyle(l).backgroundColor;
      l.style.overflow = "hidden";
      l.style.minHeight = "0";
      if (l.classList.contains("add")) l.style.height = "0";
      else l.style.backgroundColor = "transparent";
    }
  }
  const morphCode = (delay: number) => {
    for (const l of lines) {
      const h = `${l.dataset.h}px`;
      if (l.classList.contains("del")) run(l, [{ height: h, backgroundColor: "transparent" }, { height: h, backgroundColor: l.dataset.bg, offset: 0.3 }, { height: h, backgroundColor: l.dataset.bg, offset: 0.5 }, { height: 0, backgroundColor: l.dataset.bg }], 1.5, delay);
      else run(l, [{ height: 0, opacity: 0 }, { height: h, opacity: 1 }], 0.7, delay + 0.9);
    }
  };

  // A dot runs from sender to receiver, one message after another, over the length of the sentence.
  const dot = (into: Element) => {
    const d = document.createElement("i");
    d.className = "dotted";
    into.append(d);
    return d;
  };
  const travel = (n: number, delay: number) => {
    // A beat lasts until the next one in its sentence.
    const length = Math.max(0.6, (beats.filter((b) => b > n && Math.floor(b) === Math.floor(n)).map((b) => times[b])[0] ?? say[Math.floor(n) - 1] ?? 2) - (times[n] ?? 0));
    const sent = [...main.querySelectorAll<El>(".msg")].filter((m) => own(m) === n || (n === 1 && !own(m)));
    const slot = Math.max(0.5, length / Math.max(1, sent.length));
    sent.forEach((m, i) => {
      const [at, back] = [delay + (n === 1 ? 0.3 : 0) + i * slot, m.classList.contains("back")];
      run(m, [{ opacity: 0.35 }, { opacity: 1 }], 0.25, at);
      const wire = m.querySelector<HTMLElement>(".wire");
      if (!wire) {
        run(m.querySelector(".said")!, [{ transform: "scale(1)" }, { transform: "scale(1.09)", offset: 0.4 }, { transform: "scale(1)" }], Math.min(0.7, slot), at);
        return;
      }
      const d = dot(wire);
      d.style.top = "50%";
      const [a, b] = back ? ["100%", "0%"] : ["0%", "100%"];
      run(d, [{ left: a, opacity: 1 }, { left: b, opacity: 1, offset: 0.92 }, { left: b, opacity: 0 }], slot * 0.95, at, "ease-in-out");
    });
    for (const p of layout.querySelectorAll<SVGPathElement>(":scope > svg path[data-from]")) {
      if (own(p) !== n && !(n === 1 && !own(p))) continue;
      const [x0, y0, x1, y1] = p.getAttribute("d")!.match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number);
      const d = dot(layout);
      d.style.color = getComputedStyle(p).color;
      const go = [{ left: `${x0}px`, top: `${y0}px`, opacity: 1 }, { left: `${x1}px`, top: `${y1}px`, opacity: 1, offset: 0.9 }, { left: `${x1}px`, top: `${y1}px`, opacity: 0 }];
      for (let k = 0; k < Math.max(1, Math.floor(length / 0.9)); k++) run(k ? d.parentElement!.appendChild(d.cloneNode() as Element) : d, go, 0.8, delay + 0.3 + k * 0.9, "ease-in-out");
    }
    for (const b of main.querySelectorAll<HTMLElement>(".bar-row")) {
      const holder = b.closest<HTMLElement>("[data-beat]");
      if (n > 1 && holder && own(holder) === n) run(b.querySelector(".fill")!, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 1, delay);
    }
  };
  if (live) {
    // A waiting bar is empty until its sentence.
    for (const b of main.querySelectorAll<HTMLElement>("[data-beat] .fill")) {
      b.style.animation = "none";
      b.style.transform = "scaleX(0)";
    }
  }

  for (const e of units) {
    e.o = level(e, 1);
    if (e.o < 1) e.style.opacity = String(e.o);
  }
  const w = window as unknown as { jjxBeats: number[]; jjxBeat: (n: number) => void };
  const beat = (n: number) => {
    const delay = times[n] ?? 0;
    light(n, delay);
    if (motion === "camera") move(n, delay);
    if (live) travel(n, delay);
    if (morph && n === change) morphCode(delay + 0.1);
  };
  const inside = (n: number) => beats.filter((b) => Math.floor(b) === n);
  w.jjxBeats = [...new Set(beats.map(Math.floor))].filter((n) => n > 1);
  w.jjxBeat = (n) => inside(n).forEach(beat);
  if (live) travel(1, 0);
  if (morph && change === 1) morphCode(1);
  inside(1).forEach(beat);
}

// Turns each cue that quotes the narration into its beat. The words must be there exactly once, so a cue can't
// land on the wrong sentence. `whole` (reveal) keeps only the sentence.
export function placeCues(html: string, lines: string[], wordAt: (line: string, word: number) => number, whole: boolean): { page: string; times: Record<string, number> } {
  const escaped = lines.map(esc);
  const found = new Map<string, { n: number; word: number }>();
  for (const [, cue] of html.matchAll(/ data-cue="([^"]+)"/g)) {
    if (/^\d+$/.test(cue) || found.has(cue)) continue;
    const hits = escaped.flatMap((l, i) => l.split(cue).slice(0, -1).map((_, k, all) => ({ n: i + 1, word: all.slice(0, k + 1).join(cue).split(/\s+/).length - 1 })));
    if (hits.length !== 1) throw new Error(`cue "${cue}" is in the narration ${hits.length} times; quote words that are there exactly once`);
    found.set(cue, hits[0]);
  }
  const times: Record<string, number> = {};
  const keys = new Map<string, string>();
  for (const n of new Set([...found.values()].map((f) => f.n))) {
    const order = [...new Set([...found.values()].filter((f) => f.n === n).map((f) => f.word))].sort((a, b) => a - b);
    for (const [cue, f] of found) {
      if (f.n !== n) continue;
      const key = whole || (n > 1 && f.word === 0) ? String(n) : String(+(n + (order.indexOf(f.word) + 1) / 100).toFixed(2));
      keys.set(cue, key);
      if (key.includes(".")) times[key] = +wordAt(lines[n - 1], f.word).toFixed(3);
    }
  }
  const page = html.replace(/ data-cue="([^"]+)"/g, (all, cue) => {
    const key = keys.get(cue);
    return key === undefined ? all : key === "1" ? "" : ` data-cue="${key}"`;
  });
  return { page, times };
}

// The page of a layout slide, set in motion. A `reveal` page is returned as it is.
export function animate(html: string, motion: string, say: number[], times: Record<string, number> = {}): string {
  if (motion === "reveal") return html;
  const run = `<script>window.slideReady = window.slideReady.then(() => (${page.toString()})(${JSON.stringify(motion)}, ${JSON.stringify(say.map((t) => +t.toFixed(3)))}, ${JSON.stringify(times)}));</script>`;
  // The map lands on a finished slide, so nothing builds in there.
  const still = motion === "map" ? ".layout * { animation: none !important; } .layout path { stroke-dashoffset: 0 !important; }" : "";
  return html.replaceAll(' data-cue="', ' data-beat="').replace("</head>", `<style>${CSS}${still}</style></head>`).replace("</body>", `${run}</body>`);
}

// A flight from slide `from` to slide `to` over a canvas of every slide's picture.
export const FLIGHT = 1.1; // seconds
export function flight(stills: string[], from: number, to: number): string {
  const cols = Math.ceil(Math.sqrt(stills.length));
  const at = (i: number) => ({ x: (i % cols) * 2160, y: Math.floor(i / cols) * 1200 });
  const css = (x: number, y: number, s: number) => `translate(${960 - (x + 960) * s}px, ${480 - (y + 480) * s}px) scale(${s})`;
  const [a, b] = [at(from), at(to)];
  const imgs = stills.map((src, i) => `<img src="${src}" style="left: ${at(i).x}px; top: ${at(i).y}px">`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
body { display: block; padding: 0; } .world { position: absolute; left: 0; top: 0; transform-origin: 0 0; animation: fly ${FLIGHT}s cubic-bezier(0.5, 0, 0.3, 1) both; }
.world img { position: absolute; width: 1920px; height: 960px; outline: 4px solid var(--line); }
@keyframes fly { from { transform: ${css(a.x, a.y, 1)}; } 50% { transform: ${css((a.x + b.x) / 2, (a.y + b.y) / 2, 0.42)}; } to { transform: ${css(b.x, b.y, 1)}; } }
</style></head><body><div class="world">${imgs}</div></body></html>`;
}
