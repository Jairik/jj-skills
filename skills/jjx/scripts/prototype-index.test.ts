import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BASE, buildIndex, listVariants, titleOf, withBase } from "./prototype-index.ts";

const SCRIPT = join(import.meta.dir, "prototype-index.ts");
const temps: string[] = [];

function makeFolder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "jjx-proto-test-"));
  temps.push(dir);
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  return dir;
}

function page(title: string, body = "<p>hi</p>"): string {
  return `<!doctype html><html><head><title>${title}</title></head><body>${body}</body></html>`;
}

// Pulls the variants back out of the JSON block the way the page's own script does.
function embedded(html: string): { name: string; title: string; html: string }[] {
  const m = html.match(/<script type="application\/json" id="variants">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("no variants block in index.html");
  return JSON.parse(m[1] as string);
}

afterEach(() => {
  for (const t of temps.splice(0)) rmSync(t, { recursive: true, force: true });
});

describe("titleOf", () => {
  test("reads the title, trims it and decodes entities", () => {
    expect(titleOf("<title>\n  Sidebar &amp; tabs  </title>", "v1")).toBe("Sidebar & tabs");
  });
  test("falls back when there is no title or it is blank", () => {
    expect(titleOf("<p>no title</p>", "v3")).toBe("v3");
    expect(titleOf("<title>   </title>", "v4")).toBe("v4");
  });
  test("decodes numeric entities, decimal and hex", () => {
    expect(titleOf("<title>Don&#39;t &#x27;panic&#x27; &#60;now&#62;</title>", "v1")).toBe("Don't 'panic' <now>");
  });
  test("prefers the title inside <head> over an earlier one in the body", () => {
    const html = "<body><title>Wrong</title></body><head><title>Right</title></head>";
    expect(titleOf(html, "v1")).toBe("Right");
  });
  test("ignores a title inside an HTML comment", () => {
    expect(titleOf("<!-- <title>Old</title> --><head><title>New</title></head>", "v1")).toBe("New");
    expect(titleOf("<!-- <title>Old</title> --><p>x</p>", "v1")).toBe("v1");
  });
  test("ignores a title inside an <svg>", () => {
    const svg = '<svg viewBox="0 0 1 1"><title>Icon</title></svg>';
    expect(titleOf(`<body>${svg}</body>`, "v2")).toBe("v2");
    expect(titleOf(`<head><title>Page</title></head><body>${svg}</body>`, "v2")).toBe("Page");
    expect(titleOf(`<body>${svg}<title>Page</title></body>`, "v2")).toBe("Page");
  });
});

describe("withBase", () => {
  test("goes inside <head> when there is one", () => {
    expect(withBase('<html><head lang="x"><title>T</title></head></html>')).toBe(
      `<html><head lang="x">${BASE}<title>T</title></head></html>`,
    );
  });
  test("does not mistake <header> for <head>", () => {
    expect(withBase("<header>h</header>")).toBe(`${BASE}<header>h</header>`);
  });
  test("ignores a <head> inside a leading HTML comment, so the real <head> gets the <base>", () => {
    expect(withBase("<!-- the <head> goes below --><html><head><title>T</title></head></html>")).toBe(
      `<!-- the <head> goes below --><html><head>${BASE}<title>T</title></head></html>`,
    );
    expect(withBase("<!doctype html>\n<!-- <head> -->\n<p>hi</p>")).toBe(`<!doctype html>\n${BASE}<!-- <head> -->\n<p>hi</p>`);
  });
  test("goes at the start when there is no <head>", () => {
    expect(withBase("<p>hi</p>")).toBe(`${BASE}<p>hi</p>`);
  });
  test("goes after a leading doctype, so the page stays out of quirks mode", () => {
    expect(withBase("<!doctype html>\n<p>hi</p>")).toBe(`<!doctype html>\n${BASE}<p>hi</p>`);
  });
});

describe("listVariants", () => {
  test("orders v<N>.html numerically and ignores everything else", () => {
    const dir = makeFolder({
      "v10.html": page("ten"),
      "v2.html": page("two"),
      "v1.html": page("one"),
      "index.html": "old",
      "v1.html.bak": "x",
      "notes.md": "x",
      "va.html": "x",
    });
    expect(listVariants(dir).map((v) => v.name)).toEqual(["v1", "v2", "v10"]);
  });
  test("returns the title of each variant, falling back to its name", () => {
    const dir = makeFolder({ "v1.html": page("Dense table"), "v2.html": "<p>untitled</p>" });
    expect(listVariants(dir).map((v) => v.title)).toEqual(["Dense table", "v2"]);
  });
});

describe("buildIndex", () => {
  test("is self-contained: no network references", () => {
    const html = buildIndex([{ name: "v1", title: "One", html: page("One") }]);
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/<link\b/i);
    expect(html).not.toMatch(/<script[^>]*\bsrc=/i);
  });
  test("round-trips each variant, even one containing </script>", () => {
    const tricky = page("Tricky", "<script>const s = '</script><b>';</script>");
    const variants = [
      { name: "v1", title: "One", html: page("One") },
      { name: "v2", title: "Tricky", html: tricky },
    ];
    // Each variant comes back whole, with only the <base> added.
    expect(embedded(buildIndex(variants))).toEqual(variants.map((v) => ({ ...v, html: withBase(v.html) })));
  });
  test("embeds every variant with <base href=about:srcdoc>, so its #anchors stay in the frame", () => {
    const variants = [
      { name: "v1", title: "One", html: page("One", '<a href="#sec">go</a>') },
      { name: "v2", title: "Two", html: "<p>no head</p>" },
    ];
    for (const v of embedded(buildIndex(variants))) expect(v.html).toContain(BASE);
  });
  test("has no height:100%, vh units or html/body background, so html_render accepts it", () => {
    const html = buildIndex([{ name: "v1", title: "One", html: page("One") }]);
    expect(html).not.toMatch(/height:\s*100%/);
    expect(html).not.toMatch(/\d\s*(?:vh|dvh|svh|lvh)\b/);
    const css = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
    const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)];
    const onRoot = rules.filter((r) => (r[1] as string).split(",").some((s) => ["html", "body"].includes(s.trim())));
    expect(onRoot.length).toBeGreaterThan(0);
    for (const r of onRoot) expect(r[2]).not.toMatch(/background|height/);
  });
  test("gives the variant frame a fixed pixel height", () => {
    const html = buildIndex([{ name: "v1", title: "One", html: page("One") }]);
    expect(html).toMatch(/iframe\s*\{[^}]*\bheight:\s*\d+px/);
  });
  test("switches when the hash changes", () => {
    const html = buildIndex([{ name: "v1", title: "One", html: page("One") }]);
    expect(html).toContain('addEventListener("hashchange"');
  });
  test("binds keys 1-9 and the arrow keys", () => {
    const html = buildIndex([{ name: "v1", title: "One", html: page("One") }]);
    expect(html).toContain("ArrowLeft");
    expect(html).toContain("ArrowRight");
    expect(html).toMatch(/\[1-9\]/);
  });
});

describe("CLI", () => {
  test("writes index.html next to the variants and lists them", () => {
    const dir = makeFolder({ "v2.html": page("Two"), "v1.html": page("One") });
    const r = Bun.spawnSync(["bun", SCRIPT, dir]);
    expect(r.exitCode).toBe(0);
    const out = r.stdout.toString();
    expect(out).toContain(join(dir, "index.html"));
    expect(out).toContain("1  v1  One");
    expect(out).toContain("2  v2  Two");
    expect(embedded(readFileSync(join(dir, "index.html"), "utf8")).map((v) => v.name)).toEqual(["v1", "v2"]);
  });
  test("rebuilds over an old index.html without embedding it", () => {
    const dir = makeFolder({ "v1.html": page("One") });
    Bun.spawnSync(["bun", SCRIPT, dir]);
    Bun.spawnSync(["bun", SCRIPT, dir]);
    expect(embedded(readFileSync(join(dir, "index.html"), "utf8"))).toHaveLength(1);
  });
  test("exits 1 with a message when there are no variants", () => {
    const dir = makeFolder({ "notes.md": "x" });
    const r = Bun.spawnSync(["bun", SCRIPT, dir]);
    expect(r.exitCode).toBe(1);
    expect(r.stderr.toString()).toContain("no v<N>.html");
  });
  test("exits 1 when the folder is missing or no argument is given", () => {
    expect(Bun.spawnSync(["bun", SCRIPT, join(tmpdir(), "jjx-proto-missing-dir")]).exitCode).toBe(1);
    expect(Bun.spawnSync(["bun", SCRIPT]).exitCode).toBe(1);
  });
});
