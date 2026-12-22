// Ready-made slide layouts: a slide gives `layout` and its fields instead of `html`, and render.ts
// writes the page from them. All field text is escaped, and a field or class a layout doesn't know is
// an error, so nothing a worker wrote is dropped without a word. See VISUALS.md.
import {
  attrs, type Bar, barRows, type Check, checkRows, classes, codeLines, type Cued, cueAttr, diffLines, el, esc, fail, type FileRow, fileRows,
  type Item, list, only, PART_FIELDS, type Parts, parts, PARTS_CSS, type Row, str, table, type Text,
} from "./parts.ts";
export { esc };

export const LAYOUTS = ["title", "number", "compare", "steps", "timeline", "chart", "flow", "columns", "diff", "trace", "files", "table", "sequence", "checks", "layers", "board"];

interface Stat extends Item { value: string; label?: Text; note?: Text }
interface Side extends Item { label?: Text; text?: Text; items?: Text[]; badge?: Text }
interface Step extends Item { text: string; note?: Text }
interface Event extends Step { at: string }
interface Node extends Item { text: string; note?: Text; at: [number, number]; id?: string }
interface Edge extends Item { from: string; to: string; label?: string }
interface Callout extends Item { text: string; x: number; y: number }
interface Column extends Item {
  label?: Text; text?: string; note?: Text; title?: Text; lines?: Text[]; src?: string; callouts?: Callout[]; badge?: Text;
}
interface DiffNote extends Item { on: string; text: string; note?: Text }
interface Value extends Item { on: string; value: string; note?: Text }
interface Message extends Item { from: string; to: string; text: string; note?: Text }
interface Layer extends Item { label: Text; items: (Text | { text: string; note?: Text; class?: string; cue?: Cued })[] }
export interface Panel extends Item, Parts { at: [number, number]; span?: [number, number]; id?: string; label?: Text }
export interface LayoutFields {
  layout: string;
  kicker?: Text; heading?: Text; // every layout; a title slide has no heading
  title?: Text; text?: Text; points?: Text[]; // title
  stats?: Stat[]; // number
  sides?: Side[]; // compare
  steps?: Step[]; // steps
  events?: Event[]; // timeline
  bars?: Bar[]; unit?: string; max?: number; // chart
  nodes?: Node[]; edges?: Edge[]; grid?: [number, number]; // flow
  columns?: Column[]; // columns
  arrow?: boolean; // compare, columns
  file?: Text; lines?: string[]; notes?: DiffNote[]; // diff
  given?: Text; values?: Value[]; result?: Text; // trace, with file and lines
  files?: FileRow[]; // files
  head?: Text[]; rows?: Row[]; // table
  actors?: Text[]; messages?: Message[]; // sequence
  checks?: Check[]; // checks
  layers?: Layer[]; // layers
  panels?: Panel[]; links?: Omit<Edge, "label">[]; // board, with grid
}

// Once the page and its images are in: sets the largest text size whose content fits its cards, shrinks
// screenshots until the slide holds them, then draws each arrow between the boxes it names (offsets
// ignore build-in transforms). Text that doesn't fit at the smallest size fails the slide.
const SCRIPT = `<script>window.slideReady = new Promise((r) => addEventListener("load", r)).then(() => document.fonts.ready).then(() => {
  const page = document.querySelector(".layout"), main = page.querySelector(".main");
  page.classList.add("fitting");
  const tight = [page, main, ...page.querySelectorAll("[data-fit]")];
  const over = () => tight.find((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1);
  const shots = page.querySelectorAll(".shot");
  let k = Number(page.dataset.max), bad;
  for (; ; k -= 2) {
    main.style.fontSize = k + "px";
    for (const s of shots) s.style.maxHeight = "";
    for (let i = 0, by; i < 9 && (by = main.scrollHeight - main.clientHeight) > 0; i++)
      for (const s of shots) s.style.maxHeight = s.offsetHeight - by + "px";
    if (!(bad = over()) || k <= Number(page.dataset.min)) break;
  }
  const at = (e) => { const b = { w: e.offsetWidth, h: e.offsetHeight, x: 0, y: 0 }; for (; e && e !== page; e = e.offsetParent) { b.x += e.offsetLeft; b.y += e.offsetTop; } b.x += b.w / 2; b.y += b.h / 2; return b; };
  for (const p of document.querySelectorAll("path[data-from]")) {
    const from = document.getElementById(p.dataset.from), a = at(from), b = at(document.getElementById(p.dataset.to));
    // Panels that face each other are joined by a level or upright arrow, wherever their middles are.
    if (p.closest("svg").dataset.straight) for (const [c, s] of [["y", "h"], ["x", "w"]]) {
      const lo = Math.max(a[c] - a[s] / 2, b[c] - b[s] / 2), hi = Math.min(a[c] + a[s] / 2, b[c] + b[s] / 2);
      if (hi - lo > 40) { a[c] = b[c] = (lo + hi) / 2; a[s] = b[s] = 1e6; break; }
    }
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const edge = (r) => Math.min(Math.abs((r.w / 2 + 10) / dx), Math.abs((r.h / 2 + 10) / dy)) * len;
    const s = edge(a), e = len - edge(b), [x0, y0, x1, y1] = [a.x + ux * s, a.y + uy * s, a.x + ux * e, a.y + uy * e];
    if (!(s < e)) throw new Error('no room for the arrow from "' + from.firstChild.textContent + '"; move its boxes apart');
    p.setAttribute("d", "M" + x0 + " " + y0 + "L" + x1 + " " + y1 + "M" + (x1 - ux * 20 - uy * 12) + " " + (y1 - uy * 20 + ux * 12) + "L" + x1 + " " + y1 + "L" + (x1 - ux * 20 + uy * 12) + " " + (y1 - uy * 20 - ux * 12));
    p.style.setProperty("--len", Math.ceil(p.getTotalLength()));
    const tag = p.dataset.label && document.getElementById(p.dataset.label);
    if (tag) {
      const flat = Math.abs(dy) < 1;
      if (flat && tag.offsetWidth > e - s) throw new Error('no room for the label "' + tag.textContent + '"; shorten it or move its boxes apart');
      tag.style.left = (x0 + x1) / 2 - tag.offsetWidth / 2 + "px";
      tag.style.top = (y0 + y1) / 2 - (flat ? tag.offsetHeight + 12 : tag.offsetHeight / 2) + "px";
    }
  }
  if (bad) throw new Error('too much text: "' + bad.innerText.trim().replace(/\\s+/g, " ").slice(0, 60) + '" does not fit; shorten it or split the slide');
  page.classList.remove("fitting");
});</script>`;
const arrows = (paths: string[], straight = false) => (paths.length ? `<svg${straight ? ' data-straight="1"' : ""}>${paths.join("")}</svg>` : "");
const arrow = (from: string, to: string, e: Item, where: string, label = "") =>
  `<path class="${classes(e.class, where)}" data-from="${from}" data-to="${to}"${label ? ` data-label="${label}"` : ""}${cueAttr(e.cue, where)}/>`;
const pointer = (at: string) => `<svg class="arrow" width="64" height="40"><path class="draw" style="--len: 160" d="M4 20H58M42 5L58 20L42 35"${at}/></svg>`;

// Put in before the base styles, and with :where() around what holds an element, so a color class wins.
// Sizes inside .main are in em: SCRIPT sets its font size.
const CSS = `
.layout { position: relative; width: 100%; height: 100%; display: flex; flex-direction: column; gap: 40px; }
.layout > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; color: var(--fg); }
.layout path { fill: none; stroke: currentColor; stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; }
.main { flex: 1; min-height: 0; min-width: 0; font-size: 40px; line-height: 1.2; }
.fitting * { animation: none !important; }
.kicker { font: 500 24px/1 var(--mono); letter-spacing: 4px; text-transform: uppercase; }
:where(.kicker) { color: var(--kicker); }
.heading { font-family: var(--display); font-size: 72px; font-weight: 850; letter-spacing: -2.5px; line-height: 1.05; text-wrap: balance; }
.head { display: flex; flex-direction: column; gap: 16px; }
.note { display: block; font-size: 0.68em; line-height: 1.3; font-weight: 450; letter-spacing: 0; margin-top: 0.35em; }
:where(.note) { color: var(--muted); }
.label { font: 500 0.56em/1.2 var(--mono); text-transform: uppercase; letter-spacing: 0.12em; }
:where(.label) { color: var(--muted); }
.big { font-size: 1.15em; font-weight: 750; letter-spacing: -0.02em; line-height: 1.12; }
.main .box { min-width: 0; font-weight: 650; text-wrap: balance; padding: 0.7em 0.9em; }
.badge { font-size: 0.72em; font-weight: 700; padding: 0.35em 0.9em; border-radius: 999px; border: 2px solid var(--line); text-align: center; }
.deck { display: flex; align-items: stretch; gap: 24px; }
.deck > .box { flex: 1 1 0; display: flex; flex-direction: column; justify-content: safe center; gap: 0.5em; position: relative; margin: auto 0; min-height: min(100%, 11em); max-height: 100%; }
.deck > .box::before { content: ""; position: absolute; top: -2px; left: 40px; right: 40px; height: 5px; border-radius: 0 0 5px 5px; background: var(--line); }
.deck > .box:is(.accent, .ok, .bad, .wait)::before { background: currentColor; }
.arrow { flex: none; align-self: center; }
:where(.arrow) { color: var(--muted); }
/* What has no motion class of its own still comes in, one item after another. */
:where(.main) :where(.box, .code, .badge, .frame, .ring, .label, .event, .bar-row, .item, .part) { animation: jjx-in 0.45s ease-out both; animation-delay: calc(var(--i, 0) * 80ms); }
:where(.box, .event, .file) :where(.label, .badge, .code) { animation: none; }
:where(.panel) :where(.part, .item, .bar-row) { animation: none; }
:where([data-cue]):not(.pop, .zoom, .draw, path) { animation-name: jjx-in; animation-duration: 0.45s; animation-timing-function: ease-out; animation-fill-mode: both; }
:where(.layout > svg path) { stroke-dasharray: var(--len, 1200); stroke-dashoffset: var(--len, 1200); animation: jjx-draw 0.5s ease-out forwards; }

.statement { display: flex; flex-direction: column; justify-content: safe center; gap: 0.7em; }
.statement .title { font-family: var(--display); font-size: 2.5em; font-weight: 900; letter-spacing: -0.045em; line-height: 1; text-wrap: balance; }
:where(.statement) .sub { font-size: 0.9em; text-wrap: balance; }
:where(.statement .sub) { color: var(--muted); }
.statement.solo { align-items: center; text-align: center; }
.split { display: grid; grid-template-columns: 1.1fr 1fr; gap: 80px; }
.points { display: flex; flex-direction: column; justify-content: safe center; gap: 0.6em; min-width: 0; }
.points .box { border-left-width: 8px; }

.compare .badge { align-self: flex-start; }
.steps .num { font: 700 0.8em/1 var(--mono); width: 2.1em; height: 2.1em; border-radius: 50%; border: 3px solid currentColor; display: grid; place-items: center; }
:where(.steps .box) .num { color: var(--accent); }
.steps .box:is(.ok, .bad, .wait, .muted) .num { color: inherit; }
.steps.many { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.steps.many > .box { margin: 0; min-height: 0; }

.timeline { display: flex; align-items: center; }
.event { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 0.6em; padding-right: 32px; position: relative; }
.event .when { font: 700 0.85em/1.4 var(--mono); }
:where(.event) .when { color: var(--accent); }
.event:is(.ok, .bad, .wait, .muted) .when { color: inherit; }
.event .rail { height: 6px; margin-right: -32px; background: linear-gradient(90deg, currentColor, var(--line)); border-radius: 3px; position: relative; }
.event:last-child .rail { margin-right: 0; }
:where(.event) .rail { color: var(--accent); }
.event:is(.ok, .bad, .wait, .muted) .rail { color: inherit; }
.event .rail::before { content: ""; position: absolute; left: 0; top: -11px; width: 28px; height: 28px; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 8px var(--bg); }
.event .box { margin-top: 0.4em; min-height: 6em; border-color: currentColor; }
:where(.event) .box { border-color: var(--line); }
.event .what { color: var(--fg); }

.flow { display: grid; gap: 40px; }
.flow > .box { place-self: center; text-align: center; min-width: 52%; max-width: 88%; max-height: 88%; }
.flow.labeled > .box { max-width: 66%; }
.edge-label { position: absolute; font: 500 24px/1.2 var(--mono); padding: 4px 12px; border-radius: 8px; background: var(--bg); white-space: nowrap; }

.cols .main { display: flex; align-items: safe center; }
.cols .row { display: flex; align-items: stretch; justify-content: center; gap: 28px; width: 100%; max-height: 100%; min-height: 0; }
.cols .col { display: flex; flex-direction: column; align-items: center; justify-content: safe center; gap: 0.6em; min-width: 0; flex: 1 1 0; max-height: 100%; }
.cols .col > :is(.box, .code) { flex: 1 0 auto; }
.cols .col > .box { width: 100%; min-height: 5.5em; display: flex; flex-direction: column; justify-content: safe center; text-align: center; font-size: 1.1em; }
.cols .code { width: 100%; overflow: hidden; font-size: 0.72em; padding: 1em 1.2em; }
.cols .under { font-size: 0.68em; text-align: center; margin: 0; }
.cols.shots .row { align-items: center; height: 100%; }
.cols.shots .col { flex: 0 1 auto; }
.cols.shots .col > :is(.box, .code) { flex: 0 0 auto; }
.cols.shots .col > .box { min-height: 0; }
/* Nothing here may shrink on its own: SCRIPT sees what sticks out, and shrinks the screenshots. */
.cols.shots .row, .cols.shots .col { max-height: none; }
.cols.shots .row .row { height: auto; flex: none; max-width: 100%; }
.cols.shots .frame { flex: 0 1 auto; }
.frame { position: relative; line-height: 0; }
.cols-2 .frame { max-width: 900px; } .cols-3 .frame, .cols-4 .frame { max-width: 520px; }
.ring { position: absolute; width: 96px; height: 96px; margin: -48px 0 0 -48px; border: 6px solid var(--wait); border-radius: 50%; }
.callouts { display: flex; flex-direction: column; gap: 32px; }
.main .callouts .box { font-size: 0.85em; max-width: 420px; }
.middle { display: flex; align-items: safe center; }
.middle :is(th, td) { padding: 0.75em 0.7em; }
.main.files, .main.checks { justify-content: safe center; }
.main.checks.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 80px; align-content: safe center; }
.main.checks.two .check:nth-child(2) { border-top: 0; }
.diff { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr); gap: 40px; align-items: center; }
.diff.alone { grid-template-columns: minmax(0, 1fr); }
.diff.wide { display: flex; flex-direction: column; justify-content: safe center; align-items: stretch; }
.diff.wide .code { flex: none; }
.diff.wide .notes { flex: none; flex-direction: row; align-items: stretch; }
.diff.wide .notes .box { flex: 1 1 0; }
.diff:not(.alone) .line { padding-right: 3em; } /* room for the note's number */
.diff .code { font-size: 0.8em; line-height: 1.42; max-height: 100%; overflow: hidden; padding: 1em 1.2em; }
.notes { display: flex; flex-direction: column; justify-content: safe center; gap: 0.6em; max-height: 100%; }
.main .notes .box { display: flex; gap: 0.7em; align-items: flex-start; font-size: 0.88em; padding: 0.6em 0.75em; text-wrap: wrap; }
.dot { flex: none; font: 800 0.72em/1 var(--mono); width: 1.8em; height: 1.8em; border-radius: var(--mark-radius); background: currentColor; display: inline-grid; place-items: center; }
.dot i { color: var(--card); font-style: normal; }
.spot { position: absolute; inset: 0; background: color-mix(in srgb, currentColor 13%, transparent); box-shadow: inset 5px 0 currentColor; }
.spot .dot { position: absolute; right: 0.6em; top: 50%; transform: translateY(-50%); }

/* A long line wraps under its own code, so the value stays beside it. */
.trace { display: flex; flex-direction: column; justify-content: safe center; gap: 0.6em; }
.trace .code { flex: none; font-size: 0.82em; line-height: 1.5; padding: 1em 1.2em; overflow: hidden; }
.trace .patch .line { width: auto; min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; padding-left: 5em; text-indent: -3.8em; }
.trace .line > * { text-indent: 0; }
.io { display: flex; align-items: baseline; gap: 0.9em; font-weight: 600; font-size: 0.9em; }
.io .label { flex: 0 0 6.5em; }
.val { display: inline-block; font: 700 0.95em/1.25 var(--mono); margin-left: 1em; padding: 0.02em 0.55em; border: 2px solid currentColor; border-radius: var(--tag-radius); background: color-mix(in srgb, currentColor 14%, var(--code)); white-space: normal; }
.val .why { font: 500 0.8em/1.2 var(--body); font-style: normal; margin-left: 0.6em; color: var(--fg); }
.where-am-i { position: absolute; top: 60px; right: 64px; display: flex; gap: 10px; font: 500 22px/1 var(--mono); color: var(--muted); }
.where-am-i span { padding: 8px 14px; border-radius: 999px; border: 2px solid transparent; }
.where-am-i .past { color: var(--fg); }
.where-am-i .here { color: var(--accent); border-color: currentColor; }

.sequence { display: grid; row-gap: 0.2em; }
.main .actor { margin: 0 12px; text-align: center; padding: 0.45em 0.6em; z-index: 1; }
.life { grid-row: 1 / -1; justify-self: center; width: 0; border-left: 3px dashed var(--line); }
.msg { align-self: center; position: relative; min-width: 0; text-align: center; font-weight: 600; font-size: 0.82em; line-height: 1.15; }
:where(.msg) { color: var(--fg); animation: jjx-in 0.45s ease-out both; animation-delay: calc(var(--i, 0) * 80ms); }
.msg .said { padding: 0 0.7em 0.35em; }
.msg .said { text-shadow: 0 0 8px var(--bg), 0 0 8px var(--bg), 0 0 8px var(--bg), 0 0 8px var(--bg); }
.msg .note { margin-top: 0.1em; }
.wire { height: 4px; margin: 0 6px; background: currentColor; position: relative; }
.wire::after { content: ""; position: absolute; right: -2px; top: -9px; border: 11px solid transparent; border-left: 18px solid currentColor; border-right: 0; }
.back .wire::after { right: auto; left: -2px; border-left: 0; border-right: 18px solid currentColor; }
.own .said { display: inline-block; background: var(--card); border: 2px solid currentColor; border-radius: var(--tag-radius); padding: 0.35em 0.7em; max-width: 94%; position: relative; }

.layers { display: flex; flex-direction: column; justify-content: safe center; gap: 0.55em; }
.band { display: flex; align-items: stretch; gap: 0.8em; padding: 0.55em; border: 2px solid var(--line); border-radius: var(--radius); flex: 0 1 7em; min-height: min-content; }
.band.accent, .band.ok, .band.bad, .band.wait { border-color: currentColor; }
.tier { flex: 0 0 15%; align-self: center; font: 600 0.62em/1.25 var(--mono); letter-spacing: 0.08em; text-transform: uppercase; padding-left: 0.6em; }
.units { flex: 1; display: flex; gap: 0.55em; min-width: 0; }
.main .unit { flex: 1 1 0; display: flex; flex-direction: column; justify-content: center; text-align: center; font-size: 0.86em; padding: 0.45em 0.6em; box-shadow: none; }
:where(.unit) { color: var(--fg); }

.board { display: grid; gap: 28px; }
.board.linked { gap: 76px; }
.main .panel { display: flex; flex-direction: column; justify-content: safe center; gap: 0.55em; padding: 0.7em 0.85em; text-wrap: wrap; }
.panel > .label { align-self: flex-start; }
.panel .note { margin-top: 0; }
.panel .code { font-size: 0.72em; padding: 1em 1.2em; box-shadow: none; overflow: hidden; }
.panel .value { font-size: 2.1em; }
`;

// `max` and `min` bound the text size, in pixels; dense layouts go smaller.
type Body = { cls: string; max: number; min?: number; main: string; after?: string };

function title(f: LayoutFields): Body {
  if (f.title === undefined) fail("title: needs a title");
  const words = el("div", "kicker", f.kicker, "kicker") + el("div", "title", f.title, "title") + el("div", "sub", f.text, "text");
  if (f.points === undefined) return { cls: "", max: 56, main: `<div class="main statement solo">${words}</div>` };
  if (!Array.isArray(f.points) || !f.points.length || f.points.length > 4) fail("title: points must be a list of 1 to 4");
  const points = f.points!.map((p, i) => {
    const o = typeof p === "object" && p ? p : { text: p as string };
    only(o, ["text", "class", "cue"], `points[${i}]`);
    return `<div ${attrs("box", o, i, `points[${i}]`)} data-fit>${esc(str(o.text, `points[${i}].text`))}</div>`;
  });
  return { cls: "", max: 50, main: `<div class="main split"><div class="statement" data-fit>${words}</div><div class="points" data-fit>${points.join("")}</div></div>` };
}

function number(f: LayoutFields): Body {
  const stats = list(f.stats, "stats", 4, ["value", "label", "note", "class", "cue"]).map((s, i) => {
    const w = `stats[${i}]`;
    return `<div ${attrs("box", s, i, w)} data-fit>${el("div", "label", s.label, `${w}.label`)}<div class="value">${esc(str(s.value, `${w}.value`))}</div>${el("span", "note", s.note, `${w}.note`)}</div>`;
  });
  return { cls: "number", max: 64, main: `<div class="main deck">${stats.join("")}</div>` };
}

function compare(f: LayoutFields): Body {
  const sides = list(f.sides, "sides", 2, ["label", "text", "items", "badge", "class", "cue"], 2).map((s, i) => {
    const w = `sides[${i}]`;
    if (s.text === undefined && s.items === undefined) fail(`${w}: needs text or items`);
    if (s.items !== undefined && !Array.isArray(s.items)) fail(`${w}.items must be a list`);
    const items = (s.items ?? []).map((t, k) => el("div", "item", t, `${w}.items[${k}]`));
    const card = `<div ${attrs("box", s, i, w)} data-fit>${el("div", "label", s.label, `${w}.label`)}${el("div", "big", s.text, `${w}.text`)}` +
      `${items.length ? `<div class="items">${items.join("")}</div>` : ""}${el("div", "badge", s.badge, `${w}.badge`)}</div>`;
    return (f.arrow && i ? pointer(cueAttr(s.cue, w)) : "") + card;
  });
  return { cls: "compare", max: 56, main: `<div class="main deck">${sides.join("")}</div>` };
}

function steps(f: LayoutFields): Body {
  const all = list(f.steps, "steps", 6, ["text", "note", "class", "cue"], 2);
  const cards = all.map((s, i) => {
    const w = `steps[${i}]`;
    const card = `<div ${attrs("box", s, i, w)} data-fit><div class="num">${i + 1}</div><div>${esc(str(s.text, `${w}.text`))}${el("span", "note", s.note, `${w}.note`)}</div></div>`;
    return (i && all.length <= 4 ? pointer(cueAttr(s.cue, w)) : "") + card;
  });
  return { cls: "steps-page", max: 52, main: `<div class="main deck steps${all.length > 4 ? " many" : ""}">${cards.join("")}</div>` };
}

function timeline(f: LayoutFields): Body {
  const events = list(f.events, "events", 6, ["at", "text", "note", "class", "cue"], 2).map((e, i) => {
    const w = `events[${i}]`;
    return `<div ${attrs("event", e, i, w)}><div class="when" data-fit>${esc(str(e.at, `${w}.at`))}</div><div class="rail"></div>` +
      `<div class="box" data-fit><span class="what">${esc(str(e.text, `${w}.text`))}</span>${el("span", "note", e.note, `${w}.note`)}</div></div>`;
  });
  return { cls: "", max: 48, main: `<div class="main timeline">${events.join("")}</div>` };
}

const chart = (f: LayoutFields): Body => ({ cls: "", max: 52, main: `<div class="main chart">${barRows(f.bars, f.unit, f.max, "")}</div>` });

function flow(f: LayoutFields): Body {
  const nodes = Array.isArray(f.nodes) && f.nodes.length ? f.nodes : fail("flow: needs nodes");
  const ids = new Map<string, number>();
  let [cols, rows] = Array.isArray(f.grid) ? f.grid : [1, 1];
  const boxes = nodes.map((n, i) => {
    const where = `nodes[${i}]`;
    only(n ?? {}, ["text", "note", "at", "id", "class", "cue"], where);
    const [c = 0, r = 0] = Array.isArray(n?.at) ? n.at : []; // a missing coordinate becomes 0, which the check below rejects
    if (![c, r].every((v) => Number.isInteger(v) && v >= 1 && v <= 12)) fail(`${where}: at must be [column, row], each 1 to 12`);
    [cols, rows] = [Math.max(cols, c), Math.max(rows, r)];
    const key = n.id ?? str(n.text, `${where}.text`);
    if (ids.has(key)) fail(`${where}: two nodes named "${key}"; give one an id`);
    ids.set(key, i);
    const inner = esc(str(n.text, `${where}.text`)) + el("span", "note", n.note, `${where}.note`);
    return `<div id="n${i}" class="${["box", classes(n.class, where)].filter(Boolean).join(" ")}" style="grid-area: ${r} / ${c}"${cueAttr(n.cue, where)} data-fit>${inner}</div>`;
  });
  const node = (k: unknown, where: string) => ids.get(k as string) ?? fail(`${where}: no node named "${k}"`);
  const labels: string[] = [];
  const paths = (f.edges ?? []).map((e, i) => {
    const where = `edges[${i}]`;
    only(e ?? {}, ["from", "to", "label", "class", "cue"], where);
    const [a, b] = [node(e?.from, `${where}.from`), node(e?.to, `${where}.to`)];
    if (String(nodes[a].at) === String(nodes[b].at)) fail(`${where}: from and to are at the same place`);
    if (e.label !== undefined) labels.push(`<div id="e${i}" class="edge-label ${classes(e.class, where)}"${cueAttr(e.cue, where)}>${esc(str(e.label, `${where}.label`))}</div>`);
    return arrow(`n${a}`, `n${b}`, e, where, e.label === undefined ? "" : `e${i}`);
  });
  if (![cols, rows].every((v) => Number.isInteger(v) && v >= 1 && v <= 12)) fail("flow: grid must be [columns, rows], each 1 to 12");
  const grid = `grid-template: repeat(${rows}, minmax(0, 1fr)) / repeat(${cols}, minmax(0, 1fr))`;
  return { cls: "", max: 46, main: `<div class="main flow${labels.length ? " labeled" : ""}" style="${grid}">${boxes.join("")}</div>`, after: arrows(paths) + labels.join("") };
}

function columns(f: LayoutFields, url: (file: string) => string): Body {
  const cols = Array.isArray(f.columns) && f.columns.length ? f.columns : fail("columns: needs columns");
  if (cols.length > 4) fail("columns: use at most 4");
  const paths: string[] = [];
  const parts = cols.map((c, i) => {
    c ??= {};
    // A column's cue goes on each part of it, so each part's own motion plays when it's revealed.
    const where = `columns[${i}]`;
    const cls = classes(c.class, where);
    const cue = c.cue;
    const at = cueAttr(cue, where);
    const shared = ["label", "note", "badge", "class", "cue"];
    const under = el("div", "note under", c.note, `${where}.note`, cue);
    let body: string;
    if (c.lines !== undefined) {
      only(c, ["title", "lines", ...shared], where);
      body = `<div class="code ${cls}"${at} data-fit>${codeLines(c.lines, c.title, where)}</div>${under}`;
    } else if (c.src !== undefined) {
      only(c, ["src", "callouts", ...shared], where);
      const rings: string[] = [];
      const notes = (c.callouts ?? []).map((o, k) => {
        const w = `${where}.callouts[${k}]`;
        only(o ?? {}, ["text", "x", "y", "class", "cue"], w);
        const oc = cueAttr(o?.cue ?? cue, w);
        const kind = classes(o?.class, w);
        if (![o?.x, o?.y].every((v) => typeof v === "number" && v >= 0 && v <= 1)) fail(`${w}: x and y must be fractions of the image, 0 to 1`);
        const id = `c${i}-${k}`;
        rings.push(`<div id="${id}r" class="ring ${kind}" style="left: ${o.x * 100}%; top: ${o.y * 100}%"${oc}></div>`);
        paths.push(arrow(`${id}t`, `${id}r`, { class: o.class, cue: o.cue ?? cue }, w));
        return `<div id="${id}t" class="box ${kind}"${oc}>${esc(str(o.text, `${w}.text`))}</div>`;
      });
      const frame = `<div class="frame ${cls}"${at}><img class="shot" src="${esc(url(str(c.src, `${where}.src`)))}">${rings.join("")}</div>`;
      body = (notes.length ? `<div class="row">${frame}<div class="callouts">${notes.join("")}</div></div>` : frame) + under;
    } else {
      const text = str(c.text, `${where}: needs text, lines, or src; text`);
      only(c, ["text", ...shared], where);
      body = `<div class="box ${cls}"${at} data-fit><div>${esc(text)}</div>${el("span", "note", c.note, `${where}.note`)}</div>`;
    }
    const col = `<div class="col">${el("div", "label", c.label, `${where}.label`, cue)}${body}${el("div", "badge", c.badge, `${where}.badge`, cue)}</div>`;
    return (f.arrow && i > 0 ? pointer(at) : "") + col;
  });
  const shots = cols.some((c) => c?.src !== undefined);
  return { cls: `cols cols-${cols.length}${shots ? " shots" : ""}`, max: shots ? 40 : 52, main: `<div class="main"><div class="row">${parts.join("")}</div></div>`, after: arrows(paths) };
}

// Code on the left, numbered notes on the right. A note names its line by the text on it, so a miscounted
// line number can't point at the wrong code.
function diff(f: LayoutFields): Body {
  const notes = f.notes === undefined ? [] : list(f.notes, "notes", 5, ["on", "text", "note", "class", "cue"]);
  const lines = Array.isArray(f.lines) ? f.lines : fail("diff: needs lines");
  const marks = new Map<number, string>();
  const cards = notes.map((n, i) => {
    const w = `notes[${i}]`;
    const on = str(n.on, `${w}.on`);
    const hits = lines.flatMap((l, k) => (typeof l === "string" && on.trim() && l.includes(on) ? [k] : []));
    if (hits.length !== 1) fail(`${w}: "${on}" is on ${hits.length} lines; quote text that is on exactly one, with its + or - if needed`);
    if (marks.has(hits[0])) fail(`${w}: "${on}" is on a line that already has a note; merge the two, or drop the one that isn't about this line`);
    const kind = classes(n.class, w) || "accent";
    marks.set(hits[0], `<b class="spot ${kind}"${cueAttr(n.cue, w)}><b class="dot"><i>${i + 1}</i></b></b>`);
    return `<div ${attrs("box", { ...n, class: kind }, i, w)} data-fit><b class="dot"><i>${i + 1}</i></b><div>${esc(str(n.text, `${w}.text`))}${el("span", "note", n.note, `${w}.note`)}</div></div>`;
  });
  // Long lines get the full width, with the notes in a row below.
  const wide = cards.length && Math.max(...lines.map((l) => l.length)) > 62;
  const pane = `<div class="code patch" data-fit>${diffLines(lines, f.file, "lines", marks)}</div>`;
  return { cls: "", max: 40, min: 24, main: `<div class="main diff${cards.length ? (wide ? " wide" : "") : " alone"}">${pane}${cards.length ? `<div class="notes" data-fit>${cards.join("")}</div>` : ""}</div>` };
}

// Code with one real example run through it: each value sits at the end of the line that makes it.
function trace(f: LayoutFields): Body {
  const lines = Array.isArray(f.lines) ? f.lines : fail("trace: needs lines");
  if (f.given === undefined) fail("trace: needs given, the example that is run");
  const [marks, after] = [new Map<number, string>(), new Map<number, string>()];
  list(f.values, "values", 12, ["on", "value", "note", "class", "cue"]).forEach((v, i) => {
    const w = `values[${i}]`;
    const on = str(v.on, `${w}.on`);
    const hits = lines.flatMap((l, k) => (typeof l === "string" && on.trim() && l.includes(on) ? [k] : []));
    if (hits.length !== 1) fail(`${w}: "${on}" is on ${hits.length} lines; quote text that is on exactly one, with its + or - if needed`);
    const [k, kind, at] = [hits[0], classes(v.class, w) || "accent", cueAttr(v.cue, w)];
    marks.set(k, `${marks.get(k) ?? ""}<b class="spot ${kind}"${at}></b>`);
    after.set(k, `${after.get(k) ?? ""}<b class="val ${kind}"${at}>${esc(str(v.value, `${w}.value`))}${el("i", "why", v.note, `${w}.note`)}</b>`);
  });
  const end = f.result === undefined ? "" : `<div class="io out"><span class="label">result</span>${el("div", "said", f.result, "result")}</div>`;
  return { cls: "", max: 52, min: 24, main: `<div class="main trace"><div class="io"><span class="label">example</span>${el("div", "said", f.given, "given")}</div>` +
    `<div class="code patch" data-fit>${diffLines(lines, f.file, "lines", marks, after)}</div>${end}</div>` };
}

const files = (f: LayoutFields): Body => ({ cls: "", max: 44, min: 24, main: `<div class="main files">${fileRows(f.files, "")}</div>` });
const grid = (f: LayoutFields): Body => ({ cls: "", max: 60, min: 24, main: `<div class="main middle">${table(f.head, f.rows, "")}</div>` });
const checks = (f: LayoutFields): Body =>
  ({ cls: "", max: 46, min: 24, main: `<div class="main checks${(f.checks?.length ?? 0) > 6 ? " two" : ""}">${checkRows(f.checks, "")}</div>` });

// Two grid columns per actor: a message runs from the middle of one to the middle of the other.
function sequence(f: LayoutFields): Body {
  const actors = Array.isArray(f.actors) && f.actors.length >= 2 && f.actors.length <= 6 ? f.actors : fail("sequence: actors must list 2 to 6");
  const names = actors.map((a, i) => str(typeof a === "object" && a ? a.text : a, `actors[${i}]`));
  if (new Set(names).size < names.length) fail("sequence: two actors have the same name");
  const heads = actors.map((a, i) => el("div", "box actor", a, `actors[${i}]`).replace(">", ` style="grid-area: 1 / ${2 * i + 1} / 2 / span 2" data-fit>`));
  const lives = actors.map((_, i) => `<div class="life" style="grid-column: ${2 * i + 1} / span 2"></div>`);
  const sent = list(f.messages, "messages", 9, ["from", "to", "text", "note", "class", "cue"]).map((m, i) => {
    const w = `messages[${i}]`;
    const [a, b] = [m.from, m.to].map((k) => (names.includes(k) ? names.indexOf(k) : fail(`${w}: no actor named "${k}"`)));
    const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
    const own = a === b;
    const area = `grid-row: ${i + 2}; grid-column: ${own ? `${2 * a + 1} / span 2` : `${2 * lo + 2} / ${2 * hi + 2}`}`;
    const cls = ["msg", own ? "own" : b < a ? "back" : "", classes(m.class, w)].filter(Boolean).join(" ");
    return `<div class="${cls}"${cueAttr(m.cue, w)} style="${area}; --i: ${m.cue === undefined ? i : 0}"><div class="said" data-fit>${esc(str(m.text, `${w}.text`))}${el("span", "note", m.note, `${w}.note`)}</div>${own ? "" : '<div class="wire"></div>'}</div>`;
  });
  return { cls: "", max: 40, min: 24, main: `<div class="main sequence" style="grid-template-columns: repeat(${2 * names.length}, minmax(0, 1fr)); grid-template-rows: auto repeat(${sent.length}, minmax(min-content, 1fr))">${lives.join("")}${heads.join("")}${sent.join("")}</div>` };
}

function layers(f: LayoutFields): Body {
  const bands = list(f.layers, "layers", 6, ["label", "items", "class", "cue"], 2).map((l, i) => {
    const w = `layers[${i}]`;
    if (!Array.isArray(l.items) || !l.items.length || l.items.length > 6) fail(`${w}.items must be a list of 1 to 6`);
    const items = l.items.map((t, k) => {
      const o = typeof t === "object" && t ? t : { text: t as string };
      const at = `${w}.items[${k}]`;
      only(o, ["text", "note", "class", "cue"], at);
      return `<div ${attrs("box unit", o, 0, at)} data-fit>${esc(str(o.text, `${at}.text`))}${el("span", "note", (o as { note?: Text }).note, `${at}.note`)}</div>`;
    });
    return `<div ${attrs("band part", l, i, w)}>${el("div", "tier", l.label, `${w}.label`)}<div class="units">${items.join("")}</div></div>`;
  });
  return { cls: "", max: 44, min: 24, main: `<div class="main layers">${bands.join("")}</div>` };
}

// The build-your-own layout: panels placed on a grid, each filled from the component library (parts.ts).
function board(f: LayoutFields, url: (file: string) => string): Body {
  const [cols, rows] = Array.isArray(f.grid) ? f.grid : fail("board: needs grid, [columns, rows]");
  if (![cols, rows].every((v) => Number.isInteger(v) && v >= 1 && v <= 12)) fail("board: grid must be [columns, rows], each 1 to 12");
  const taken = new Map<string, number>();
  const ids = new Map<string, number>();
  const panels = list(f.panels, "panels", 9, ["at", "span", "id", "label", "class", "cue", ...PART_FIELDS]).map((p, i) => {
    const w = `panels[${i}]`;
    const [c = 0, r = 0] = Array.isArray(p.at) ? p.at : [];
    const [cs, rs] = p.span === undefined ? [1, 1] : Array.isArray(p.span) ? p.span : [0, 0];
    if (![c, r, cs, rs].every((v) => Number.isInteger(v) && v >= 1)) fail(`${w}: at is [column, row] and span [columns, rows], each from 1`);
    if (c + cs - 1 > cols || r + rs - 1 > rows) fail(`${w}: reaches outside the ${cols} by ${rows} grid`);
    for (let x = c; x < c + cs; x++) for (let y = r; y < r + rs; y++) {
      const other = taken.get(`${x},${y}`);
      if (other !== undefined) fail(`${w}: covers panels[${other}] at [${x}, ${y}]`);
      taken.set(`${x},${y}`, i);
    }
    if (p.id !== undefined) {
      if (ids.has(p.id)) fail(`${w}: another panel has the id "${p.id}"`);
      ids.set(p.id, i);
    }
    const style = `grid-area: ${r} / ${c} / span ${rs} / span ${cs}${p.cue === undefined ? `; --i: ${i}` : ""}`;
    return `<div id="p${i}" class="${["box panel", classes(p.class, w)].filter(Boolean).join(" ")}"${cueAttr(p.cue, w)} style="${style}" data-fit>${el("div", "label", p.label, `${w}.label`)}${parts(p, w, url)}</div>`;
  });
  const node = (k: string, w: string) => ids.get(k) ?? fail(`${w}: no panel with the id "${k}"`);
  const paths = (f.links === undefined ? [] : list(f.links, "links", 12, ["from", "to", "class", "cue"])).map((e, i) => {
    const w = `links[${i}]`;
    const [a, b] = [node(e.from, w), node(e.to, w)];
    if (a === b) fail(`${w}: from and to are the same panel`);
    return arrow(`p${a}`, `p${b}`, e, w);
  });
  const template = `grid-template: repeat(${rows}, minmax(0, 1fr)) / repeat(${cols}, minmax(0, 1fr))`;
  return { cls: "", max: 48, min: 24, main: `<div class="main board${paths.length ? " linked" : ""}" style="${template}">${panels.join("")}</div>`, after: arrows(paths, true) };
}

const FIELDS: Record<string, string[]> = {
  title: ["title", "text", "points"], number: ["heading", "stats"], compare: ["heading", "sides", "arrow"], steps: ["heading", "steps"],
  timeline: ["heading", "events"], chart: ["heading", "bars", "unit", "max"], flow: ["heading", "nodes", "edges", "grid"], columns: ["heading", "columns", "arrow"],
  diff: ["heading", "file", "lines", "notes"], trace: ["heading", "file", "given", "lines", "values", "result"], files: ["heading", "files"], table: ["heading", "head", "rows"], sequence: ["heading", "actors", "messages"],
  checks: ["heading", "checks"], layers: ["heading", "layers"], board: ["heading", "grid", "panels", "links"],
};
const SLIDE = ["layout", "kicker", "transition", "motion"]; // every layout takes these
const SPOKEN = ["narration", "subtitle", "part"]; // parseScene checks these; never drawn

// The page for a layout slide. `css` is the base styles, put in up front so the arrows are drawn on the
// final layout; `url` gives the URL a screenshot's `src` loads from.
export function expand(f: LayoutFields, css: string, url: (file: string) => string, rail: { parts: string[]; at: number } = { parts: [], at: 0 }): string {
  const fields = FIELDS[f.layout] ?? fail(`layout must be one of ${LAYOUTS.join(", ")}`);
  only(Object.fromEntries(Object.entries(f).filter(([k]) => !SPOKEN.includes(k))), [...SLIDE, ...fields], f.layout);
  const make: Record<string, () => Body> = {
    title: () => title(f), number: () => number(f), compare: () => compare(f), steps: () => steps(f),
    timeline: () => timeline(f), chart: () => chart(f), flow: () => flow(f), columns: () => columns(f, url),
    diff: () => diff(f), trace: () => trace(f), files: () => files(f), table: () => grid(f), sequence: () => sequence(f), checks: () => checks(f), layers: () => layers(f),
    board: () => board(f, url),
  };
  if (rail.parts.length > 1) f = { ...f, kicker: undefined }; // the strip already names the section
  const b = make[f.layout]();
  const words = f.layout === "title" ? "" : el("div", "kicker", f.kicker, "kicker") + el("div", "heading", f.heading, "heading");
  const where = rail.parts.length < 2 ? "" : `<div class="where-am-i">${rail.parts.map((p, i) => `<span class="${i === rail.at ? "here" : i < rail.at ? "past" : ""}">${esc(p)}</span>`).join("")}</div>`;
  const page = `<div class="layout ${b.cls}" data-max="${b.max}" data-min="${b.min ?? 26}">${words ? `<div class="head">${words}</div>` : ""}${b.main}${b.after ?? ""}</div>${where}`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}${PARTS_CSS}${css}</style></head><body>${page}${SCRIPT}</body></html>`;
}
