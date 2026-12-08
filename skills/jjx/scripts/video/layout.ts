// Ready-made slide layouts: a scene.json slide gives `layout` and its fields instead of `html`,
// and render.ts writes the page from them. All field text is escaped. See SCENE.md.

export const LAYOUTS = ["title", "flow", "columns"];

// A text field is a string, or { text, class, cue } to color, move, or cue it.
type Text = string | { text: string; class?: string; cue?: number };
interface Node { text: string; note?: Text; at: [number, number]; id?: string; class?: string; cue?: number }
interface Edge { from: string; to: string; class?: string; cue?: number }
interface Callout { text: string; x: number; y: number; class?: string; cue?: number }
interface Column {
  label?: Text; text?: string; note?: Text; title?: Text; lines?: Text[]; src?: string; callouts?: Callout[];
  badge?: Text; class?: string; cue?: number;
}
export interface LayoutFields {
  layout: string;
  title?: Text; text?: Text; // title
  nodes?: Node[]; edges?: Edge[]; grid?: [number, number]; // flow
  heading?: Text; columns?: Column[]; arrow?: boolean; // columns
}

export const esc = (s: unknown): string =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const fail = (msg: string): never => {
  throw new Error(msg);
};
const cueAttr = (cue: unknown, where: string) => {
  if (cue === undefined) return "";
  if (!(Number.isInteger(cue) && (cue as number) >= 2)) fail(`${where}: cue must be a sentence number from 2`);
  return ` data-cue="${cue}"`;
};
const str = (v: unknown, where: string): string => (typeof v === "string" ? v : fail(`${where} must be a string`));
// <tag class="base cls" data-cue=N>text</tag>; N is its own cue, else the cue of what holds it.
function el(tag: string, base: string, t: Text | undefined, where: string, cue?: number): string {
  if (t === undefined) return "";
  const o = t && typeof t === "object" ? t : { text: t as string };
  const cls = [base, o.class].filter(Boolean).join(" ");
  return `<${tag} class="${esc(cls)}"${cueAttr(o.cue ?? cue, where)}>${esc(str(o.text, `${where}.text`))}</${tag}>`;
}

// Once the page and its images are in, shrinks the screenshots until the slide holds them, then draws
// each arrow between the boxes it names (offsets ignore build-in transforms). Runs from window.slideReady.
const SCRIPT = `<script>window.slideReady = new Promise((r) => addEventListener("load", r)).then(() => document.fonts.ready).then(() => {
  const page = document.querySelector(".layout");
  for (let i = 0, over; i < 9 && (over = page.scrollHeight - page.clientHeight) > 0; i++)
    for (const s of document.querySelectorAll(".shot")) s.style.maxHeight = s.offsetHeight - over + "px";
  for (const p of document.querySelectorAll("path[data-from]")) {
    const box = (e) => { const b = { w: e.offsetWidth, h: e.offsetHeight, x: 0, y: 0 }; for (; e && e !== page; e = e.offsetParent) { b.x += e.offsetLeft; b.y += e.offsetTop; } b.x += b.w / 2; b.y += b.h / 2; return b; };
    const from = document.getElementById(p.dataset.from), a = box(from), b = box(document.getElementById(p.dataset.to));
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const edge = (r) => Math.min(Math.abs((r.w / 2 + 10) / dx), Math.abs((r.h / 2 + 10) / dy)) * len;
    const s = edge(a), e = len - edge(b), [x0, y0, x1, y1] = [a.x + ux * s, a.y + uy * s, a.x + ux * e, a.y + uy * e];
    if (!(s < e)) throw new Error('no room for the arrow from "' + from.firstChild.textContent + '"; move its boxes apart');
    p.setAttribute("d", "M" + x0 + " " + y0 + "L" + x1 + " " + y1 + "M" + (x1 - ux * 20 - uy * 12) + " " + (y1 - uy * 20 + ux * 12) + "L" + x1 + " " + y1 + "L" + (x1 - ux * 20 + uy * 12) + " " + (y1 - uy * 20 - ux * 12));
    p.style.setProperty("--len", Math.ceil(p.getTotalLength()));
  }
});</script>`;
const arrows = (paths: string[]) => (paths.length ? `<svg>${paths.join("")}</svg>` : "");
const arrow = (from: string, to: string, e: { class?: string; cue?: number }, where: string) =>
  `<path class="${esc(e.class ?? "")}" data-from="${from}" data-to="${to}"${cueAttr(e.cue, where)}/>`;

// Put in before the base styles, and with :where() around what holds an element, so a color class wins.
const CSS = `
.layout { position: relative; width: 100%; height: 100%; }
.layout > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; color: var(--fg); }
.layout path { fill: none; stroke: currentColor; stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; }
.statement { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 32px; text-align: center; }
.statement .title { font-size: 104px; font-weight: 800; letter-spacing: -2px; line-height: 1.1; }
:where(.statement) .sub { font-size: 48px; color: var(--muted); max-width: 1500px; }
.flow { display: grid; gap: 24px; }
.flow > .box { place-self: center; text-align: center; font-size: 32px; line-height: 1.2; padding: 12px 28px; }
.note { display: block; font-size: 0.875em; color: var(--muted); font-weight: 400; }
.cols { display: flex; flex-direction: column; align-items: center; justify-content: safe center; gap: 40px; }
.cols .heading { font-size: 88px; font-weight: 800; letter-spacing: -1px; }
.cols .row { display: flex; align-items: center; justify-content: center; gap: 48px; width: 100%; min-height: 0; }
.cols .col { display: flex; flex-direction: column; align-items: center; gap: 24px; min-width: 0; flex: 0 1 auto; }
.cols .col > .box { text-align: center; font-size: 44px; font-weight: 700; }
:where(.cols) .label { font-size: 30px; color: var(--muted); text-transform: uppercase; letter-spacing: 2px; }
.cols .code { overflow: hidden; max-width: 100%; }
.cols-2 .code { font-size: 26px; } .cols-3 .code, .cols-4 .code { font-size: 22px; }
:where(.code) .bar { display: block; margin: -24px -32px 16px; padding: 8px 20px; background: #1b1e25; color: var(--muted); font-size: 22px; }
.code .line { display: block; min-height: 1.45em; }
.code .line.hl { margin: 0 -8px; }
.badge { font-size: 34px; font-weight: 700; padding: 14px 30px; border-radius: 999px; border: 3px solid var(--line); text-align: center; }
.frame { position: relative; line-height: 0; }
.cols-2 .frame { max-width: 820px; } .cols-3 .frame, .cols-4 .frame { max-width: 520px; }
.ring { position: absolute; width: 96px; height: 96px; margin: -48px 0 0 -48px; border: 6px solid var(--wait); border-radius: 50%; }
.callouts { display: flex; flex-direction: column; gap: 32px; }
.callouts .box { font-size: 32px; max-width: 420px; }
.arrow { flex: none; color: var(--fg); }
`;

function title(f: LayoutFields): string {
  if (f.title === undefined) fail("title: needs a title");
  return `<div class="layout statement">${el("div", "title", f.title, "title")}${el("div", "sub", f.text, "text")}</div>`;
}

function flow(f: LayoutFields): string {
  const nodes = Array.isArray(f.nodes) && f.nodes.length ? f.nodes : fail("flow: needs nodes");
  const ids = new Map<string, number>();
  let [cols, rows] = Array.isArray(f.grid) ? f.grid : [1, 1];
  const boxes = nodes.map((n, i) => {
    const where = `nodes[${i}]`;
    const [c = 0, r = 0] = Array.isArray(n?.at) ? n.at : []; // a missing coordinate becomes 0, which the check below rejects
    if (![c, r].every((v) => Number.isInteger(v) && v >= 1 && v <= 12)) fail(`${where}: at must be [column, row], each 1 to 12`);
    [cols, rows] = [Math.max(cols, c), Math.max(rows, r)];
    const key = n.id ?? str(n.text, `${where}.text`);
    if (ids.has(key)) fail(`${where}: two nodes named "${key}"; give one an id`);
    ids.set(key, i);
    const inner = esc(str(n.text, `${where}.text`)) + el("span", "note", n.note, `${where}.note`);
    return `<div id="n${i}" class="box ${esc(n.class ?? "")}" style="grid-area: ${r} / ${c}"${cueAttr(n.cue, where)}>${inner}</div>`;
  });
  const node = (k: unknown, where: string) => ids.get(k as string) ?? fail(`${where}: no node named "${k}"`);
  const paths = (f.edges ?? []).map((e, i) => {
    const [a, b] = [node(e?.from, `edges[${i}].from`), node(e?.to, `edges[${i}].to`)];
    if (String(nodes[a].at) === String(nodes[b].at)) fail(`edges[${i}]: from and to are at the same place`);
    return arrow(`n${a}`, `n${b}`, e, `edges[${i}]`);
  });
  if (![cols, rows].every((v) => Number.isInteger(v) && v >= 1 && v <= 12)) fail("flow: grid must be [columns, rows], each 1 to 12");
  const grid = `grid-template: repeat(${rows}, minmax(0, 1fr)) / repeat(${cols}, minmax(0, 1fr))`;
  return `<div class="layout flow" style="${grid}">${boxes.join("")}${arrows(paths)}</div>${paths.length ? SCRIPT : ""}`;
}

function columns(f: LayoutFields, url: (file: string) => string): string {
  const cols = Array.isArray(f.columns) && f.columns.length ? f.columns : fail("columns: needs columns");
  if (cols.length > 4) fail("columns: use at most 4");
  const paths: string[] = [];
  const parts = cols.map((c, i) => {
    c ??= {};
    // A column's cue goes on each part of it, so each part's own motion plays when it's revealed.
    const where = `columns[${i}]`;
    const cls = esc(c.class ?? "");
    const cue = c.cue;
    const at = cueAttr(cue, where);
    let body: string;
    if (c.lines !== undefined) {
      if (!Array.isArray(c.lines)) fail(`${where}.lines must be a list`);
      const bar = el("span", "bar", c.title, `${where}.title`);
      const lines = c.lines.map((l, k) => el("span", "line", l, `${where}.lines[${k}]`));
      body = `<div class="code ${cls}"${at}>${bar}${lines.join("")}</div>`;
    } else if (c.src !== undefined) {
      const rings: string[] = [];
      const notes = (c.callouts ?? []).map((o, k) => {
        const w = `${where}.callouts[${k}]`;
        const oc = cueAttr(o?.cue ?? cue, w);
        if (![o?.x, o?.y].every((v) => typeof v === "number" && v >= 0 && v <= 1)) fail(`${w}: x and y must be fractions of the image, 0 to 1`);
        const id = `c${i}-${k}`;
        rings.push(`<div id="${id}r" class="ring ${esc(o.class ?? "")}" style="left: ${o.x * 100}%; top: ${o.y * 100}%"${oc}></div>`);
        paths.push(arrow(`${id}t`, `${id}r`, { class: o.class, cue: o.cue ?? cue }, w));
        return `<div id="${id}t" class="box ${esc(o.class ?? "")}"${oc}>${esc(str(o.text, `${w}.text`))}</div>`;
      });
      const frame = `<div class="frame ${cls}"${at}><img class="shot" src="${esc(url(str(c.src, `${where}.src`)))}">${rings.join("")}</div>`;
      body = notes.length ? `<div class="row">${frame}<div class="callouts">${notes.join("")}</div></div>` : frame;
    } else {
      body = `<div class="box ${cls}"${at}>${esc(str(c.text, `${where}: needs text, lines, or src; text`))}${el("span", "note", c.note, `${where}.note`)}</div>`;
    }
    const col = `<div class="col">${el("div", "label", c.label, `${where}.label`, cue)}${body}${el("div", "badge", c.badge, `${where}.badge`, cue)}</div>`;
    const point = `<svg class="arrow" width="120" height="48"><path class="draw" style="--len: 160" d="M4 24H112M92 8L112 24L92 40"${at}/></svg>`;
    return (f.arrow && i > 0 ? point : "") + col;
  });
  const row = `<div class="row">${parts.join("")}</div>`;
  return `<div class="layout cols cols-${cols.length}">${el("div", "heading", f.heading, "heading")}${row}${arrows(paths)}</div>${paths.length || cols.some((c) => c?.src !== undefined) ? SCRIPT : ""}`;
}

// The page for a layout slide. `css` is the base styles, put in up front so the arrows are drawn on the
// final layout; `url` gives the URL a screenshot's `src` loads from.
export function expand(f: LayoutFields, css: string, url: (file: string) => string): string {
  const body = f.layout === "title" ? title(f) : f.layout === "flow" ? flow(f) : f.layout === "columns" ? columns(f, url) : fail(`layout must be one of ${LAYOUTS.join(", ")}`);
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}${css}</style></head><body>${body}</body></html>`;
}
