import { describe, expect, test } from "bun:test";
import { esc, expand, type LayoutFields } from "./layout.ts";
import { parseScene } from "./scene.ts";

const page = (f: LayoutFields) => expand(f, "/*base*/", (src) => `file:///scene/${src}`);
const body = (f: LayoutFields) => page(f).split("<body>")[1];

describe("layouts", () => {
  test("text and classes are escaped, never markup", () => {
    const evil = `<img src=x onerror=alert(1)> & "q" 'a'`;
    const html = body({
      layout: "columns",
      heading: evil,
      columns: [
        { text: evil, note: evil, class: `ok" onclick="x`, label: { text: evil, class: "><b>" }, badge: evil },
        { title: evil, lines: [evil, { text: "</div>", class: "add" }] },
      ],
    });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain(`onclick="x`);
    expect(html).not.toContain("<b>");
    expect(html).toContain(esc(evil));
    expect(html).toContain('<span class="line add">&lt;/div&gt;</span>');
    expect(esc(`<>&"'`)).toBe("&lt;&gt;&amp;&quot;&#39;");
  });

  test("a cue must be a sentence number from 2", () => {
    expect(() => page({ layout: "title", title: { text: "x", cue: '2"><script>' as any } })).toThrow("cue must be a sentence number from 2");
    expect(() => page({ layout: "title", title: { text: "x", cue: 1 } })).toThrow("title: cue must be a sentence number from 2");
    expect(body({ layout: "title", title: "Hi", text: { text: "there", class: "muted new", cue: 2 } })).toContain(
      '<div class="sub muted new" data-cue="2">there</div>',
    );
  });

  test("flow places boxes on the grid and joins them by text or id", () => {
    const html = body({
      layout: "flow",
      grid: [3, 2],
      nodes: [{ text: "plan", at: [1, 1] }, { text: "code", note: "one file", id: "c", at: [2, 2], class: "ok pop", cue: 2 }],
      edges: [{ from: "plan", to: "c", class: "draw", cue: 2 }],
    });
    expect(html).toContain("repeat(2, minmax(0, 1fr)) / repeat(3, minmax(0, 1fr))");
    expect(html).toContain('<div id="n1" class="box ok pop" style="grid-area: 2 / 2" data-cue="2">code<span class="note">one file</span></div>');
    expect(html).toContain('<path class="draw" data-from="n0" data-to="n1" data-cue="2"/>');
    expect(html).toContain("window.slideReady");
  });

  test("flow rejects unknown, duplicate, and misplaced nodes", () => {
    const flow = (nodes: any[], edges: any[] = []) => () => page({ layout: "flow", nodes, edges });
    expect(flow([{ text: "a", at: [1, 1] }], [{ from: "a", to: "b" }])).toThrow('edges[0].to: no node named "b"');
    expect(flow([{ text: "a", at: [1, 1] }, { text: "a", at: [2, 1] }])).toThrow('two nodes named "a"');
    expect(flow([{ text: "a", at: [0, 1] }])).toThrow("at must be [column, row]");
    expect(flow([])).toThrow("flow: needs nodes");
    expect(flow([{ text: "a", at: [1, 1] }], [{ from: "a", to: "a" }])).toThrow("edges[0]: from and to are at the same place");
    expect(flow([{ text: "a", at: [1, 1] }, { text: "b", at: [1, 1] }], [{ from: "a", to: "b" }])).toThrow("at the same place");
  });

  test("flow draws arrows only when it has edges", () => {
    const html = body({ layout: "flow", nodes: [{ text: "a", at: [1, 1] }] });
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("<script");
  });

  test("a column's cue reaches each of its parts, and a screenshot loads from the URL it's given", () => {
    const files: string[] = [];
    const html = expand(
      {
        layout: "columns",
        arrow: true,
        columns: [
          { text: "before" },
          { src: "shots/after.png", class: "zoom", cue: 2, badge: { text: "fixed", class: "ok pop" }, callouts: [{ text: "new button", x: 0.5, y: 0.25 }] },
        ],
      },
      "",
      (src) => {
        files.push(src);
        return `file:///scene/a%23b.png`;
      },
    );
    expect(files).toEqual(["shots/after.png"]);
    expect(html).toContain('<div class="frame zoom" data-cue="2"><img class="shot" src="file:///scene/a%23b.png">');
    expect(html).toContain('<div class="badge ok pop" data-cue="2">fixed</div>');
    expect(html).toContain('M92 8L112 24L92 40" data-cue="2"/>'); // the arrow into it
    expect(html).toContain('style="left: 50%; top: 25%" data-cue="2"');
    expect(html).toContain('data-from="c1-0t" data-to="c1-0r" data-cue="2"');
  });

  test("columns reject bad fields", () => {
    const cols = (columns: any[]) => () => page({ layout: "columns", columns });
    expect(cols([{ src: "a.png", callouts: [{ text: "x", x: 2, y: 0 }] }])).toThrow("x and y must be fractions");
    expect(cols([{ note: "no text" }])).toThrow("needs text, lines, or src");
    expect(cols(Array(5).fill({ text: "x" }))).toThrow("at most 4");
    expect(cols([null])).toThrow("columns[0]: needs text, lines, or src");
    expect(cols([{ text: "x", label: null }])).toThrow("columns[0].label.text must be a string");
  });

  test("a code bar and a note take a class", () => {
    const html = body({ layout: "columns", columns: [
      { title: { text: "log", class: "bad" }, lines: ["x"] },
      { text: "card", note: { text: "why", class: "ok" } },
    ] });
    expect(html).toContain('<span class="bar bad">log</span>');
    expect(html).toContain('<span class="note ok">why</span>');
  });
});

describe("parseScene with layouts", () => {
  test("a slide gives html or a layout, not both", () => {
    expect(parseScene({ slides: [{ layout: "title", title: "Hi", subtitle: "x" }] }).slides[0].layout).toBe("title");
    expect(() => parseScene({ slides: [{ html: "a.html", layout: "title", subtitle: "x" }] })).toThrow("both html and layout");
    expect(() => parseScene({ slides: [{ layout: "grid", subtitle: "x" }] })).toThrow("layout must be one of title, flow, columns");
    expect(() => parseScene({ slides: [{ subtitle: "x" }] })).toThrow("html must be a .html path, or give a layout");
  });
});
