// What slides are built from: checked fields, escaped text, and the component library. A ready-made layout
// (layout.ts) shows one component large; a `board` slide puts several on a grid. See VISUALS.md.

// A text field is a string, or { text, class, cue } to color, move, or cue it.
export type Text = string | { text: string; class?: string; cue?: Cued };
export type Cued = number | string; // a sentence number, or words quoted from the narration
export interface Item { class?: string; cue?: Cued }
export interface Bar extends Item { label: string; value: number }
export interface FileRow extends Item { path: string; add?: number; del?: number; badge?: Text; note?: Text }
export interface Row extends Item { label: Text; cells: Text[] }
export interface Check extends Item { text: string; result: string; value?: Text; note?: Text }
export interface Parts {
  value?: string; text?: Text; note?: Text; items?: Text[]; tags?: Text[]; bars?: Bar[]; unit?: string; max?: number;
  files?: FileRow[]; head?: Text[]; rows?: Row[]; checks?: Check[]; title?: Text; lines?: Text[]; diff?: string[]; src?: string;
}

export const esc = (s: unknown): string =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const fail = (msg: string): never => {
  throw new Error(msg);
};
export const CLASSES = ["accent", "ok", "bad", "wait", "muted", "hl", "add", "del", "new", "pop", "zoom", "draw", "d1", "d2", "d3", "d4"];
export function only(o: object, keys: string[], where: string) {
  const extra = Object.keys(o).filter((k) => !keys.includes(k));
  if (extra.length) fail(`${where}: ${extra.map((k) => `"${k}"`).join(", ")} is not shown here; use ${keys.join(", ")}`);
}
export function classes(c: unknown, where: string): string {
  if (c === undefined) return "";
  const list = typeof c === "string" ? c.split(/\s+/).filter(Boolean) : fail(`${where}: class must be a string`);
  const bad = list.find((k) => !CLASSES.includes(k));
  if (bad) fail(`${where}: no class "${esc(bad)}"; use ${CLASSES.join(", ")}`);
  return list.join(" ");
}
export const cueAttr = (cue: unknown, where: string) => {
  if (cue === undefined) return "";
  if (typeof cue === "string" && cue.trim()) return ` data-cue="${esc(cue.trim())}"`; // motion.ts finds the words
  if (!(Number.isInteger(cue) && (cue as number) >= 2)) fail(`${where}: cue must be a sentence number from 2, or words quoted from the narration`);
  return ` data-cue="${cue}"`;
};
export const str = (v: unknown, where: string): string => (typeof v === "string" ? v : fail(`${where} must be a string`));
// <tag class="base cls" data-cue=N>text</tag>; N is its own cue, else the cue of what holds it.
export function el(tag: string, base: string, t: Text | undefined, where: string, cue?: Cued): string {
  if (t === undefined) return "";
  const o = t && typeof t === "object" ? t : { text: t as string };
  only(o, ["text", "class", "cue"], where);
  const cls = [base, classes(o.class, where)].filter(Boolean).join(" ");
  return `<${tag} class="${cls}"${cueAttr(o.cue ?? cue, where)}>${esc(str(o.text, `${where}.text`))}</${tag}>`;
}
// A list of 1..most objects, each with known fields only.
export function list<T extends object>(v: T[] | undefined, name: string, most: number, keys: string[], least = 1): T[] {
  const all = Array.isArray(v) && v.length >= least ? v : fail(`needs ${name}${least > 1 ? ` (at least ${least})` : ""}`);
  if (all.length > most) fail(`${name}: use at most ${most}`);
  all.forEach((o, i) => {
    if (!o || typeof o !== "object") fail(`${name}[${i}] must be an object`);
    only(o, keys, `${name}[${i}]`);
  });
  return all;
}
// The class and cue of an item, plus its place in line: items on screen from the start come in one after another.
export const attrs = (base: string, o: Item, i: number, where: string) =>
  `class="${[base, classes(o.class, where)].filter(Boolean).join(" ")}"${cueAttr(o.cue, where)}${o.cue === undefined ? ` style="--i: ${i}"` : ""}`;

// Enough coloring to scan code by: comments, strings and common keywords. Everything else stays plain.
const TOKEN = /(\/\/.*|\/\*.*?\*\/|(?<=^|\s)#\s.*|(?<=^|\s)--\s.*)|("(?:[^"\\]|\\.)*"|(?<!\w)'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(async|await|break|case|catch|class|const|continue|def|elif|else|enum|except|export|extends|fn|for|from|func|function|if|impl|import|in|interface|let|match|new|None|null|pub|raise|return|self|static|struct|switch|this|throw|true|false|True|False|try|type|undefined|use|var|while|with|yield)\b/g;
export function code(text: string): string {
  let out = "", at = 0;
  for (const m of text.matchAll(TOKEN)) {
    out += `${esc(text.slice(at, m.index))}<i class="${m[1] ? "com" : m[2] ? "str" : "key"}">${esc(m[0])}</i>`;
    at = m.index + m[0].length;
  }
  return out + esc(text.slice(at));
}
const TONES = /\b(accent|ok|bad|wait|muted)\b/;
const line = (t: Text, where: string) => {
  const html = el("span", "line", t, where);
  const o = typeof t === "object" ? t : { text: t };
  return TONES.test(o.class ?? "") ? html : html.replace(/>[\s\S]*<\/span>$/, () => `>${code(o.text)}</span>`);
};
const bar = (title: Text | undefined, where: string) => el("span", "bar", title, `${where}.title`);
export function codeLines(lines: Text[] | undefined, title: Text | undefined, where: string): string {
  if (!Array.isArray(lines)) fail(`${where}.lines must be a list`);
  return bar(title, where) + lines!.map((l, k) => line(l, `${where}.lines[${k}]`)).join("");
}

// A unified diff, colored by each line's first character. `marks` (line -> html) puts something on a line.
export function diffLines(lines: string[] | undefined, title: Text | undefined, where: string, marks = new Map<number, string>(), after = new Map<number, string>()): string {
  const all = Array.isArray(lines) && lines.length ? lines : fail(`${where} must be a list of diff lines`);
  if (all.length > 22) fail(`${where}: use at most 22 lines; show the ones that matter`);
  const kinds: Record<string, string> = { "+": " add", "-": " del", "@": " hunk" };
  return bar(title, where) + all.map((l, k) => {
    str(l, `${where}[${k}]`);
    const kind = kinds[l[0]] ?? "";
    const body = kind === " hunk" ? esc(l) : `<i class="sign">${esc(l.slice(0, 1) || " ")}</i>${code(l.slice(1))}`;
    return `<span class="line${kind}">${marks.get(k) ?? ""}${body}${after.get(k) ?? ""}</span>`;
  }).join("");
}

// Bars always start at zero, and each amount is its bar's own value, so the picture can't disagree with the number.
export function barRows(v: Bar[] | undefined, unitText: string | undefined, most: number | undefined, where: string): string {
  const bars = list(v, `${where}bars`, 8, ["label", "value", "class", "cue"], 2);
  bars.forEach((b, i) => {
    if (!(typeof b.value === "number" && Number.isFinite(b.value) && b.value >= 0)) fail(`${where}bars[${i}]: value must be a number from 0`);
  });
  const top = Math.max(...bars.map((b) => b.value));
  const max = most ?? (top || 1);
  if (!(typeof max === "number" && max > 0 && max >= top)) fail(`${where || "chart: "}max must be a number at least as large as every value`);
  const unit = unitText === undefined ? "" : str(unitText, `${where}unit`);
  return bars.map((b, i) => {
    const w = `${where}bars[${i}]`;
    const amount = `${b.value.toLocaleString("en-US", { maximumFractionDigits: 6 })}${unit && unit !== "%" ? " " : ""}${unit}`;
    return `<div ${attrs("bar-row", b, i, w)}><div class="name" data-fit>${esc(str(b.label, `${w}.label`))}</div>` +
      `<div class="track"><div class="fill" style="width: ${((b.value / max) * 76).toFixed(3)}%"></div><div class="amount">${esc(amount)}</div></div></div>`;
  }).join("");
}

// Changed files. The two-color bar is each file's added and removed lines, to one scale.
export function fileRows(v: FileRow[] | undefined, where: string): string {
  const files = list(v, `${where}files`, 10, ["path", "add", "del", "badge", "note", "class", "cue"]);
  const count = (n: unknown, w: string) => (n === undefined || (Number.isInteger(n) && (n as number) >= 0) ? ((n as number) ?? 0) : fail(`${w} must be a whole number from 0`));
  const sizes = files.map((f, i) => count(f.add, `${where}files[${i}].add`) + count(f.del, `${where}files[${i}].del`));
  const top = Math.max(...sizes, 1);
  const counted = files.some((f) => f.add !== undefined || f.del !== undefined);
  return files.map((f, i) => {
    const w = `${where}files[${i}]`;
    const path = str(f.path, `${w}.path`);
    const cut = path.replace(/\/$/, "").lastIndexOf("/") + 1;
    const half = (n: number | undefined, sign: string, cls: string) => (n === undefined ? "" : `<span class="${cls}">${sign}${n}</span>`);
    const size = `<div class="counts">${half(f.add, "+", "plus")} ${half(f.del, "\u2212", "minus")}</div>` +
      `<div class="size"><i class="plus" style="width: ${((f.add ?? 0) / top) * 100}%"></i><i class="minus" style="width: ${((f.del ?? 0) / top) * 100}%"></i></div>`;
    return `<div ${attrs("file part", f, i, w)}><div class="path" data-fit><div class="where"><span class="dir">${esc(path.slice(0, cut))}</span><b>${esc(path.slice(cut))}</b></div>` +
      `${el("span", "note", f.note, `${w}.note`)}</div>${el("div", "badge", f.badge, `${w}.badge`)}${counted ? size : ""}</div>`;
  }).join("");
}

export function table(head: Text[] | undefined, v: Row[] | undefined, where: string): string {
  const cols = Array.isArray(head) && head.length >= 2 && head.length <= 6 ? head : fail(`${where}head must list 2 to 6 column names, the first over the row labels ("" for none)`);
  const rows = list(v, `${where}rows`, 9, ["label", "cells", "class", "cue"]).map((r, i) => {
    const w = `${where}rows[${i}]`;
    if (!Array.isArray(r.cells) || r.cells.length !== cols.length - 1) fail(`${w}: give ${cols.length - 1} cells, one per column after the first`);
    return `<tr ${attrs("part", r, i, w)}>${el("th", "", r.label, `${w}.label`)}${r.cells.map((c, k) => el("td", "", c, `${w}.cells[${k}]`)).join("")}</tr>`;
  });
  return `<table><thead><tr>${cols.map((c, i) => el("th", "", c, `${where}head[${i}]`)).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

// The result sets the mark and the color, so a failure can't be drawn green.
const RESULTS: Record<string, [string, string]> = { pass: ["ok", "\u2713"], fail: ["bad", "\u2715"], untested: ["wait", "?"], pending: ["muted", "\u2026"] };
export function checkRows(v: Check[] | undefined, where: string): string {
  return list(v, `${where}checks`, 12, ["text", "result", "value", "note", "cue"]).map((c, i) => {
    const w = `${where}checks[${i}]`;
    const [tone, mark] = (Object.hasOwn(RESULTS, c.result) && RESULTS[c.result]) || fail(`${w}: result must be one of ${Object.keys(RESULTS).join(", ")}`);
    return `<div ${attrs("check part", c, i, w)}><div class="mark ${tone}">${mark}</div><div class="what" data-fit>${esc(str(c.text, `${w}.text`))}${el("span", "note", c.note, `${w}.note`)}</div>` +
      `${el("div", `result ${tone}`, c.value ?? (c.result === "untested" || c.result === "pending" ? c.result : undefined), `${w}.value`)}</div>`;
  }).join("");
}

const texts = (v: Text[] | undefined, name: string, most: number): Text[] => {
  if (!Array.isArray(v) || !v.length || v.length > most) fail(`${name} must be a list of 1 to ${most}`);
  return v!;
};

export const PART_FIELDS = ["value", "text", "note", "items", "tags", "bars", "unit", "max", "files", "head", "rows", "checks", "title", "lines", "diff", "src"];
// Everything one panel holds, top to bottom in this order.
export function parts(p: Parts, where: string, url: (file: string) => string): string {
  const w = `${where}.`;
  const out: string[] = [];
  if (p.value !== undefined) out.push(`<div class="value">${esc(str(p.value, `${w}value`))}</div>`);
  if (p.text !== undefined) out.push(el("div", "big", p.text, `${w}text`));
  if (p.items !== undefined) out.push(`<div class="items">${texts(p.items, `${w}items`, 7).map((t, k) => el("div", "item", t, `${w}items[${k}]`)).join("")}</div>`);
  if (p.tags !== undefined) out.push(`<div class="tags">${texts(p.tags, `${w}tags`, 12).map((t, k) => el("span", "tag", t, `${w}tags[${k}]`)).join("")}</div>`);
  if (p.bars !== undefined) out.push(`<div class="chart">${barRows(p.bars, p.unit, p.max, w)}</div>`);
  else if (p.unit !== undefined || p.max !== undefined) fail(`${where}: unit and max belong to bars`);
  if (p.files !== undefined) out.push(`<div class="files">${fileRows(p.files, w)}</div>`);
  if (p.rows !== undefined || p.head !== undefined) out.push(table(p.head, p.rows, w));
  if (p.checks !== undefined) out.push(`<div class="checks">${checkRows(p.checks, w)}</div>`);
  if (p.lines !== undefined && p.diff !== undefined) fail(`${where}: use lines or diff, not both`);
  if (p.diff !== undefined) out.push(`<div class="code patch" data-fit>${diffLines(p.diff, p.title, `${w}diff`)}</div>`);
  else if (p.lines !== undefined) out.push(`<div class="code" data-fit>${codeLines(p.lines, p.title, where)}</div>`);
  else if (p.title !== undefined) fail(`${where}: title is the bar of lines or diff`);
  if (p.src !== undefined) out.push(`<img class="pic" src="${esc(url(str(p.src, `${w}src`)))}">`);
  if (!out.length) fail(`${where}: is empty; give it one of ${PART_FIELDS.filter((k) => !["note", "unit", "max", "head", "title"].includes(k)).join(", ")}`);
  return out.join("") + el("div", "note", p.note, `${w}note`);
}

export const PARTS_CSS = `
:where(.value) { font-family: var(--display); font-size: 2.6em; font-weight: 900; letter-spacing: -0.05em; line-height: 1; white-space: nowrap; }
.items { display: flex; flex-direction: column; gap: 0.45em; font-size: 0.86em; font-weight: 550; }
.item { padding-left: 1.3em; position: relative; }
.item::before { content: "•"; position: absolute; left: 0.2em; }
.item.ok::before { content: "✓"; } .item.bad::before { content: "✕"; }
.item.hl { padding: 0 0.3em 0 1.3em; }
.tags { display: flex; flex-wrap: wrap; gap: 0.5em; }
.tag { font: 500 0.7em/1.2 var(--mono); padding: 0.4em 0.7em; border: 2px solid var(--line); border-radius: var(--tag-radius); }

.chart { display: flex; flex-direction: column; justify-content: safe center; gap: 0.7em; }
.bar-row { display: flex; align-items: center; gap: 28px; min-width: 0; }
.bar-row .name { flex: 0 0 25%; min-width: 0; font-size: 0.85em; font-weight: 600; text-align: right; color: var(--fg); text-wrap: balance; }
.bar-row .track { flex: 1; min-width: 0; display: flex; align-items: center; gap: 24px; }
.bar-row .fill { height: 1.7em; min-width: 6px; border-radius: var(--bar-radius); background: currentColor; transform-origin: left; animation: jjx-grow 0.7s ease-out both; animation-delay: calc(var(--i, 0) * 80ms); }
:where(.bar-row) { color: var(--accent); }
.bar-row .amount { font-size: 1.15em; font-weight: 850; letter-spacing: -0.03em; white-space: nowrap; }

.files, .checks { display: flex; flex-direction: column; min-width: 0; }
.file, .check { display: flex; align-items: center; gap: 0.8em; padding: 0.42em 0; border-top: 2px solid var(--line); min-width: 0; }
.file:first-child, .check:first-child { border-top: 0; }
.file .path { flex: 1; min-width: 0; }
.file .where { font: 500 0.82em/1.25 var(--mono); }
.file .dir { opacity: 0.6; }
.file .note, .check .note { margin-top: 0.15em; }
.file .badge { font-size: 0.6em; }
.file .counts { font: 700 0.74em/1 var(--mono); white-space: nowrap; min-width: 7.2em; text-align: right; }
.file .size { flex: 0 0 20%; height: 0.55em; display: flex; border-radius: 4px; overflow: hidden; }
.plus { color: var(--ok); } .minus { color: var(--bad); }
.size .plus { background: var(--ok); } .size .minus { background: var(--bad); }

table { width: 100%; border-collapse: collapse; font-size: 0.86em; line-height: 1.2; }
th, td { text-align: left; padding: 0.5em 0.7em; border-top: 2px solid var(--line); vertical-align: middle; }
th { font-weight: 700; }
td { font-weight: 550; }
thead th { border-top: 0; font: 500 0.7em/1.2 var(--mono); letter-spacing: 0.08em; text-transform: uppercase; }
:where(thead th) { color: var(--muted); }
:is(th, td):is(.ok, .bad, .wait, .accent) { background: color-mix(in srgb, currentColor 9%, transparent); }

.check .mark { flex: none; width: 1.5em; height: 1.5em; border-radius: var(--mark-radius); border: 2px solid currentColor; background: color-mix(in srgb, currentColor 16%, transparent); display: grid; place-items: center; font-weight: 800; font-size: 0.8em; line-height: 1; }
.check .what { flex: 1; min-width: 0; font-weight: 600; font-size: 0.9em; }
.check .result { font: 700 0.74em/1.2 var(--mono); text-align: right; }

.code i { font-style: normal; }
.code .com { color: var(--muted); } .code .str { color: var(--syn-str); } .code .key { color: var(--syn-key); }
:where(.code) .bar { display: block; margin: -1em -1.2em 0.8em; padding: 0.5em 1.2em; background: var(--bar); font-size: 1em; }
:where(.code .bar) { color: var(--muted); }
.code .line { display: block; min-height: 1.45em; }
.code .line.hl { margin: 0 -8px; }
/* A removed line is read as often as an added one, so a diff doesn't strike it through. */
/* As wide as its text and padding, so the size fitting keeps room for a note's number. */
.patch .line { margin: 0 -1.2em; padding: 0 1.2em; width: max-content; min-width: calc(100% + 2.4em); position: relative; text-decoration: none; }
.patch .sign { display: inline-block; width: 1.4em; font-weight: 700; }
.patch .add .sign { color: var(--ok); } .patch .del .sign { color: var(--bad); }
.patch .hunk { color: var(--muted); }
.pic { flex: 1 1 0; min-height: 0; width: 100%; object-fit: contain; }
`;
