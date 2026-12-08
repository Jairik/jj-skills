#!/usr/bin/env bun
// Builds the switcher page for a prototype folder: finds v1.html, v2.html, ... in numeric
// order and writes one self-contained index.html beside them (tabs; keys 1-9 and left/right
// switch). Each variant is embedded whole, so the page needs no network and still works
// when moved or rendered on its own.
// Usage: bun prototype-index.ts <folder>   (normally .jjx/prototypes/<slug>)
// Exit 1 when the folder is missing or holds no v<N>.html.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface Variant {
  name: string; // "v3", the file name without .html
  title: string; // the variant's <title>, else its name
  html: string;
}

// A variant is shown through an iframe's srcdoc, whose base URL is the parent page's. Without
// this, a variant's <a href="#x"> or href="#" navigates the frame to the parent URL and nests
// the switcher inside itself. With it, the link stays at about:srcdoc#x.
export const BASE = '<base href="about:srcdoc">';

// Puts BASE first inside <head>; with no <head>, at the start (after a leading doctype, which
// must stay first or the page drops into quirks mode). A `<head>` inside an HTML comment doesn't
// count: comments are blanked to spaces for the search, so the index still fits the original.
export function withBase(html: string): string {
  const live = html.replace(/<!--[\s\S]*?-->/g, (c) => " ".repeat(c.length));
  const head = live.match(/<head(?=[\s>])[^>]*>/i);
  if (head?.index !== undefined) {
    const end = head.index + head[0].length;
    return html.slice(0, end) + BASE + html.slice(end);
  }
  const doctype = html.match(/^\s*<!doctype[^>]*>\s*/i)?.[0] ?? "";
  return doctype + BASE + html.slice(doctype.length);
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"' };

// Decodes the named entities above and numeric ones (&#39; and &#x27;). Anything else stays as is.
function decode(text: string): string {
  return text
    .replace(/&(?:amp|lt|gt|quot);/g, (e) => ENTITIES[e] ?? e)
    .replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (e, hex?: string, dec?: string) => {
      const code = hex ? Number.parseInt(hex, 16) : Number(dec);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : e;
    });
}

// The page's own <title>, trimmed and decoded: the one inside <head> if there is a <head>, else
// the first one. A <title> in an HTML comment or an <svg> (an icon's tooltip) doesn't count.
export function titleOf(html: string, fallback: string): string {
  const page = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<svg\b[\s\S]*?<\/svg>/gi, "");
  const head = page.match(/<head(?=[\s>])[^>]*>([\s\S]*?)<\/head>/i)?.[1];
  const raw = (head ?? "").match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? page.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  return decode(raw).replace(/\s+/g, " ").trim() || fallback;
}

// v<N>.html files only (so index.html and stray files are skipped), ordered by N, not by name:
// v2 comes before v10.
export function listVariants(dir: string): Variant[] {
  return readdirSync(dir)
    .map((file) => ({ file, n: file.match(/^v(\d+)\.html$/)?.[1] }))
    .filter((f): f is { file: string; n: string } => f.n !== undefined)
    .sort((a, b) => Number(a.n) - Number(b.n))
    .map(({ file }) => {
      const html = readFileSync(join(dir, file), "utf8");
      const name = file.replace(/\.html$/, "");
      return { name, title: titleOf(html, name), html };
    });
}

// JSON that is safe inside <script type="application/json">: no "<" (so a variant holding
// "</script>" can't end the block early) and no raw line-separator characters.
function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Prototype variants</title>
<style>
  * { box-sizing: border-box; }
  /* No background and no height on html or body, and no vh: the page's height comes from its
     content (the frame below has a fixed height), which html_render needs. */
  html, body { margin: 0; }
  body { font: 14px/1.4 system-ui, sans-serif; }
  /* Dark and plain on purpose, so the bar is obviously not part of the design being judged. */
  nav { display: flex; gap: 6px; align-items: center; padding: 8px 12px; background: #1c1c1f; color: #e8e8ea; overflow-x: auto; }
  nav button { display: flex; gap: 8px; align-items: center; padding: 6px 12px; border: 1px solid #3a3a40; border-radius: 999px;
    background: transparent; color: inherit; font: inherit; cursor: pointer; white-space: nowrap; }
  nav button[aria-selected="true"] { background: #e8e8ea; color: #111; border-color: #e8e8ea; }
  kbd { font: 12px ui-monospace, monospace; opacity: 0.7; }
  .hint { margin-left: auto; padding-left: 12px; opacity: 0.6; white-space: nowrap; }
  main { background: var(--card, #fff); }
  iframe { display: none; width: 100%; height: 720px; border: 0; }
  iframe.on { display: block; }
</style>
</head>
<body>
<nav id="tabs" role="tablist"></nav>
<main id="stage"></main>
<script type="application/json" id="variants">__VARIANTS__</script>
<script>
const variants = JSON.parse(document.getElementById("variants").textContent);
const tabs = document.getElementById("tabs");
const stage = document.getElementById("stage");
const frames = [];
let current = -1;

// A variant's iframe is built the first time it is shown, then kept, so switching back
// doesn't reset what you did in it.
function show(i) {
  if (i < 0 || i >= variants.length || i === current) return;
  current = i;
  if (!frames[i]) {
    const f = document.createElement("iframe");
    f.title = variants[i].title;
    f.srcdoc = variants[i].html;
    // Keys pressed inside a variant (same origin, since it is srcdoc) switch too.
    f.addEventListener("load", () => {
      try { f.contentWindow.addEventListener("keydown", onKey); } catch (e) { /* cross-origin: use the tabs */ }
    });
    stage.appendChild(f);
    frames[i] = f;
  }
  frames.forEach((f, j) => f && f.classList.toggle("on", j === i));
  [...tabs.querySelectorAll("button")].forEach((b, j) => b.setAttribute("aria-selected", String(j === i)));
  document.title = variants[i].title + " (" + (i + 1) + "/" + variants.length + ")";
  try { history.replaceState(null, "", "#" + variants[i].name); } catch (e) { /* sandboxed: skip */ }
}

function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  // Don't steal keys from a form field.
  const t = e.target;
  if (t && t.closest && t.closest("input, textarea, select, [contenteditable]")) return;
  if (e.key === "ArrowRight") show((current + 1) % variants.length);
  else if (e.key === "ArrowLeft") show((current - 1 + variants.length) % variants.length);
  else if (/^[1-9]$/.test(e.key)) show(Number(e.key) - 1);
  else return;
  e.preventDefault();
}

variants.forEach((v, i) => {
  const b = document.createElement("button");
  b.setAttribute("role", "tab");
  b.title = v.name;
  if (i < 9) { const k = document.createElement("kbd"); k.textContent = String(i + 1); b.appendChild(k); }
  b.appendChild(document.createTextNode(v.title));
  b.addEventListener("click", () => show(i));
  tabs.appendChild(b);
});
const hint = document.createElement("span");
hint.className = "hint";
hint.textContent = "1-9 or \\u2190 \\u2192";
tabs.appendChild(hint);
document.addEventListener("keydown", onKey);

// The tab is picked from the URL hash on load, and again when it is edited (#v3).
function fromHash() {
  const i = variants.findIndex((v) => "#" + v.name === location.hash);
  show(i < 0 ? 0 : i);
}
window.addEventListener("hashchange", fromHash);
fromHash();
</script>
</body>
</html>
`;

export function buildIndex(variants: Variant[]): string {
  // A function replacer, so "$&" and friends inside a variant are not read as patterns.
  return PAGE.replace("__VARIANTS__", () => safeJson(variants.map((v) => ({ ...v, html: withBase(v.html) }))));
}

if (import.meta.main) {
  const dir = process.argv[2];
  if (!dir || process.argv.length > 3) {
    console.error("usage: bun prototype-index.ts <folder>");
    process.exit(1);
  }
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error(`not a folder: ${dir}`);
    process.exit(1);
  }
  const variants = listVariants(dir);
  if (variants.length === 0) {
    console.error(`no v<N>.html in ${dir}`);
    process.exit(1);
  }
  const out = join(dir, "index.html");
  writeFileSync(out, buildIndex(variants));
  console.log(out);
  // Key, file, title. Only the first nine variants get a number key.
  for (const [i, v] of variants.entries()) console.log(`${i < 9 ? i + 1 : "-"}  ${v.name}  ${v.title}`);
}
