import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { esc, expand, LAYOUTS, type LayoutFields } from "./layout.ts";
import { code } from "./parts.ts";
import { placeCues, animate, flight, MOTIONS } from "./motion.ts";
import { parseScene, plan } from "./scene.ts";
import { THEMES } from "./themes.ts";

const page = (f: LayoutFields) => expand(f, "/*base*/", (src) => `file:///scene/${src}`);
const body = (f: LayoutFields) => page(f).split("<body>")[1];

describe("layouts", () => {
  test("text and classes are escaped, never markup", () => {
    const evil = `<img src=x onerror=alert(1)> & "q" 'a'`;
    const html = body({
      layout: "columns",
      heading: evil,
      columns: [
        { text: evil, note: evil, label: { text: evil, class: "bad" }, badge: evil },
        { title: evil, lines: [evil, { text: "</div>", class: "add" }] },
      ],
    });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>");
    expect(html).toContain(esc(evil));
    expect(html).toContain('<span class="line add">&lt;/div&gt;</span>');
    for (const c of [`ok" onclick="x`, "><b>", "green"]) expect(() => page({ layout: "title", title: { text: "x", class: c } })).toThrow("title: no class");
    expect(esc(`<>&"'`)).toBe("&lt;&gt;&amp;&quot;&#39;");
  });

  test("a cue is a sentence number from 2, or quoted words, escaped", () => {
    expect(page({ layout: "title", title: { text: "x", cue: '2"><script>' } })).toContain(' data-cue="2&quot;&gt;&lt;script&gt;"');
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
    expect(html).toContain('<div id="n1" class="box ok pop" style="grid-area: 2 / 2" data-cue="2" data-fit>code<span class="note">one file</span></div>');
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
    expect(html).toContain('M42 5L58 20L42 35" data-cue="2"/>'); // the arrow into it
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

describe("strict fields", () => {
  test("a field a layout doesn't draw is an error, at every level", () => {
    const bad = (f: object) => () => page(f as LayoutFields);
    expect(bad({ layout: "title", title: "x", lines: ["y"] })).toThrow('title: "lines" is not shown here');
    expect(bad({ layout: "title", title: "x", heading: "y" })).toThrow('title: "heading" is not shown here');
    expect(bad({ layout: "number", stats: [{ value: "1", unit: "s" }] })).toThrow('stats[0]: "unit" is not shown here');
    expect(bad({ layout: "columns", columns: [{ src: "a.png", lines: undefined, title: "t" }] })).toThrow("is not shown here");
    expect(bad({ layout: "columns", columns: [{ text: "x", callouts: [] }] })).toThrow('columns[0]: "callouts" is not shown here');
    expect(bad({ layout: "flow", nodes: [{ text: "a", at: [1, 1], badge: "x" }] })).toThrow('nodes[0]: "badge" is not shown here');
    expect(bad({ layout: "chart", bars: [{ label: "a", value: 1, display: "2" }, { label: "b", value: 2 }] })).toThrow('bars[0]: "display"');
  });

  test("a note under code is drawn", () => {
    expect(body({ layout: "columns", columns: [{ lines: ["x"], note: "why" }] })).toContain('<div class="note under">why</div>');
  });

  test("bars start at zero and show their own value", () => {
    const html = body({ layout: "chart", unit: "s", bars: [{ label: "a", value: 10 }, { label: "b", value: 40, cue: 2 }] });
    expect(html).toContain('width: 19.000%"></div><div class="amount">10 s</div>');
    expect(html).toContain('width: 76.000%"></div><div class="amount">40 s</div>');
    const chart = (f: object) => () => page({ layout: "chart", bars: [{ label: "a", value: 1 }, { label: "b", value: 2 }], ...f });
    expect(chart({ max: 1 })).toThrow("max must be a number at least as large");
    expect(chart({ bars: [{ label: "a", value: "1" }, { label: "b", value: 2 }] })).toThrow("value must be a number");
    expect(chart({ bars: [{ label: "a", value: -1 }, { label: "b", value: 2 }] })).toThrow("value must be a number from 0");
  });

  test("lists keep to their limits", () => {
    expect(() => page({ layout: "steps", steps: [{ text: "one" }] })).toThrow("needs steps (at least 2)");
    expect(() => page({ layout: "timeline", events: Array(7).fill({ at: "1", text: "x" }) })).toThrow("events: use at most 6");
    expect(() => page({ layout: "compare", sides: [{ text: "a" }, { label: "b" }] })).toThrow("sides[1]: needs text or items");
  });

  test("every example in VISUALS.md is valid", () => {
    const md = readFileSync(join(import.meta.dir, "VISUALS.md"), "utf8");
    const examples = JSON.parse(md.match(/```json\n([\s\S]*?)```/)![1]) as LayoutFields[];
    expect(examples.map((e) => e.layout).sort()).toEqual([...LAYOUTS].sort());
    for (const e of examples) expect(page(e)).toContain("<body>");
  });
});

describe("dense templates", () => {
  const bad = (f: object) => () => page(f as LayoutFields);

  test("a diff note finds its line by the text on it, and lines are colored by their first character", () => {
    const lines = ["@@ f @@", "-old(1)", "+fresh(1)", " same"];
    const html = body({ layout: "diff", lines, notes: [{ on: "+fresh", text: "why", class: "ok", cue: 2 }] });
    expect(html).toContain('<span class="line add"><b class="spot ok" data-cue="2"><b class="dot"><i>1</i></b></b><i class="sign">+</i>fresh(1)</span>');
    expect(html).toContain('<span class="line del"><i class="sign">-</i>old(1)</span>');
    expect(html).toContain('<span class="line hunk">@@ f @@</span>');
    expect(bad({ layout: "diff", lines, notes: [{ on: "(1)", text: "x" }] })).toThrow('notes[0]: "(1)" is on 2 lines');
    expect(bad({ layout: "diff", lines, notes: [{ on: "gone", text: "x" }] })).toThrow("is on 0 lines");
    expect(bad({ layout: "diff", lines, notes: [{ on: "+fresh", text: "x" }, { on: "fresh(1)", text: "y" }] })).toThrow("already has a note");
    expect(bad({ layout: "diff", lines: Array(23).fill("+x") })).toThrow("at most 22 lines");
  });

  test("code coloring never changes the code", () => {
    for (const src of [`const a = "x < 1 && 'y'"; // it's <b>`, "don't can't # note", "`${a}` /* c */ return", "'open", "a \\\\ \"b\\\\\"\" c"]) {
      const text = code(src).replace(/<\/?i[^>]*>/g, "");
      expect(text).toBe(esc(src));
    }
    expect(code("don't can't")).not.toContain("<i");
  });

  test("a check's result decides its color", () => {
    const html = body({ layout: "checks", checks: [{ text: "a", result: "fail" }, { text: "b", result: "untested" }] });
    expect(html).toContain('<div class="mark bad">');
    expect(html).toContain('<div class="result wait">untested</div>');
    expect(bad({ layout: "checks", checks: [{ text: "a", result: "fail", class: "ok" }] })).toThrow('checks[0]: "class"');
    for (const result of ["ok", "toString", undefined]) expect(bad({ layout: "checks", checks: [{ text: "a", result }] })).toThrow("result must be one of pass, fail");
  });

  test("tables, sequences, layers and files reject what they can't draw", () => {
    expect(bad({ layout: "table", head: ["", "a", "b"], rows: [{ label: "x", cells: ["1"] }] })).toThrow("rows[0]: give 2 cells");
    expect(bad({ layout: "sequence", actors: ["a", "b"], messages: [{ from: "a", to: "c", text: "x" }] })).toThrow('messages[0]: no actor named "c"');
    expect(bad({ layout: "sequence", actors: ["a", "a"], messages: [] })).toThrow("same name");
    expect(bad({ layout: "layers", layers: [{ label: "x", items: ["a"] }, { label: "y", items: [] }] })).toThrow("layers[1].items");
    expect(bad({ layout: "files", files: [{ path: "a.ts", add: -1 }] })).toThrow("files[0].add must be a whole number");
  });

  test("a message runs from its sender to its receiver", () => {
    const html = body({ layout: "sequence", actors: ["a", "b", "c"], messages: [{ from: "a", to: "c", text: "go" }, { from: "c", to: "b", text: "back" }, { from: "b", to: "b", text: "self" }] });
    expect(html).toContain('<div class="msg" style="grid-row: 2; grid-column: 2 / 6;');
    expect(html).toContain('<div class="msg back" style="grid-row: 3; grid-column: 4 / 6;');
    expect(html).toContain('<div class="msg own" style="grid-row: 4; grid-column: 3 / span 2;');
  });

  test("a board keeps its panels on the grid, apart, and filled", () => {
    const b = (panels: object[], more = {}) => bad({ layout: "board", grid: [2, 2], panels, ...more });
    expect(b([{ at: [1, 1], span: [2, 1], text: "a" }, { at: [2, 1], text: "b" }])).toThrow("panels[1]: covers panels[0] at [2, 1]");
    expect(b([{ at: [2, 1], span: [2, 1], text: "a" }])).toThrow("reaches outside the 2 by 2 grid");
    expect(b([{ at: [1, 1], label: "empty" }])).toThrow("panels[0]: is empty");
    expect(b([{ at: [1, 1], unit: "s", text: "a" }])).toThrow("unit and max belong to bars");
    expect(b([{ at: [1, 1], text: "a", id: "a" }], { links: [{ from: "a", to: "b" }] })).toThrow('no panel with the id "b"');
    expect(b([{ at: [1, 1], checks: [{ text: "x", result: "maybe" }] }])).toThrow("panels[0].checks[0]: result must be");
    const html = body({ layout: "board", grid: [2, 1], panels: [{ id: "x", at: [1, 1], value: "4", note: "why" }, { id: "y", at: [2, 1], diff: ["+a"], cue: 2 }], links: [{ from: "x", to: "y", cue: 2 }] });
    expect(html).toContain('<div class="value">4</div><div class="note">why</div>');
    expect(html).toContain('data-from="p0" data-to="p1" data-cue="2"');
  });
});

describe("themes", () => {
  const tokens = (css: string) => new Map(Array.from(css.matchAll(/(--[\w-]+): (#[0-9a-f]{6})\b/g), (m) => [m[1], m[2]]));
  const base = tokens(readFileSync(join(import.meta.dir, "slide.css"), "utf8"));
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  test("every text color is readable on every surface, in every theme", () => {
    const low: string[] = [];
    for (const [name, theme] of Object.entries(THEMES)) {
      const t = new Map([...base, ...tokens(theme.css)]);
      for (const on of ["--bg", "--card", "--card-top", "--code"])
        for (const text of ["--fg", "--muted", "--accent", "--ok", "--bad", "--wait", "--syn-str", "--syn-key"]) {
          if (text.startsWith("--syn") && on !== "--code") continue;
          const c = contrast(t.get(text)!, t.get(on)!);
          if (c < 4.5) low.push(`${name}: ${text} on ${on} is ${c.toFixed(1)}`);
        }
      if (contrast(theme.caption, theme.strip) < 7) low.push(`${name}: captions`);
    }
    expect(low).toEqual([]);
  });

  test("an unknown theme is an error", () => {
    const slides = [{ html: "a.html", subtitle: "x" }];
    expect(parseScene({ slides }).theme).toBe("slate");
    expect(parseScene({ slides, theme: "neon" }).theme).toBe("neon");
    for (const theme of ["pink", "toString", 3]) expect(() => parseScene({ slides, theme })).toThrow("theme must be one of forest, slate");
  });
});

describe("parseScene with layouts", () => {
  test("a slide gives html or a layout, not both", () => {
    expect(parseScene({ slides: [{ layout: "title", title: "Hi", subtitle: "x" }] }).slides[0].layout).toBe("title");
    expect(() => parseScene({ slides: [{ html: "a.html", layout: "title", subtitle: "x" }] })).toThrow("both html and layout");
    expect(() => parseScene({ slides: [{ layout: "grid", subtitle: "x" }] })).toThrow("layout must be one of title, number, compare");
    expect(() => parseScene({ slides: [{ subtitle: "x" }] })).toThrow("html must be a .html path, or give a layout");
  });
});

describe("motion styles", () => {
  const html = page({ layout: "board", grid: [2, 1], panels: [{ at: [1, 1], text: "a" }, { at: [2, 1], text: "b", cue: 2 }] });

  test("reveal leaves the page alone; the others show everything and turn cues into beats", () => {
    expect(animate(html, "reveal", [1, 1])).toBe(html);
    for (const m of Object.keys(MOTIONS).filter((k) => k !== "reveal")) {
      const moved = animate(html, m, [1, 1.23456]);
      expect(moved).not.toContain(' data-cue="');
      expect(moved).toContain(' data-beat="2"');
      expect(moved).toContain(`("${m}", [1,1.235], {}))`);
    }
  });

  test("a cue that quotes the narration becomes a timed beat of its sentence", () => {
    const lines = ["It saves the job, then it answers.", "The worker wakes."];
    const at = (_: string, word: number) => word / 2;
    const tag = (cue: string) => `<b data-cue="${cue}"></b>`;
    const { page: p, times } = placeCues(tag("it answers") + tag("saves") + tag("The worker") + tag("wakes") + tag("2"), lines, at, false);
    expect(p).toBe(tag("1.02") + tag("1.01") + tag("2") + tag("2.02") + tag("2"));
    expect(times).toEqual({ "1.01": 0.5, "1.02": 2.5, "2.02": 1 });
    // `reveal` keeps only the sentence; the first one's parts are there from the start.
    expect(placeCues(tag("saves") + tag("wakes"), lines, at, true)).toEqual({ page: "<b></b>" + tag("2"), times: {} });
    expect(() => placeCues(tag("the"), ["the job and the worker"], at, false)).toThrow("in the narration 2 times");
    expect(() => placeCues(tag("sleeps"), lines, at, false)).toThrow("in the narration 0 times");
  });

  test("a trace puts each value on the line that makes it", () => {
    const t = { layout: "trace", given: "x = 2", lines: [" const y = x * 2;", "+return y;"], values: [{ on: "y = x", value: "4", cue: "doubled" }] };
    expect(page(t)).toMatch(/x \* 2;<b class="val accent" data-cue="doubled">4<\/b><\/span>/);
    expect(() => page({ ...t, values: [{ on: "y", value: "4" }] })).toThrow("is on 2 lines");
    expect(() => page({ ...t, given: undefined })).toThrow("needs given");
  });

  test("a flight starts on one slide and ends on the next", () => {
    const f = flight(["a.png", "b.png", "c.png"], 0, 2);
    expect(f).toContain("from { transform: translate(0px, 0px) scale(1); }");
    expect(f).toContain("to { transform: translate(0px, -1200px) scale(1); }");
  });

  test("the voice starts with the motion, and a longer flight moves everything after it", () => {
    const two = (lead?: number) => plan([{ frames: 31, added: 3, narration: 4 }, { frames: 31, added: 3, narration: 4, lead }]).slides;
    const [a, b] = two();
    expect(a.voice).toBeLessThan(a.holdStart);
    expect(a.holdEnd).toBeGreaterThanOrEqual(a.voice + 4 * 30);
    expect(two(33)[1].voice - b.voice).toBe(18);
    // Motion as long as the voice still leaves a still picture to rest on.
    expect(plan([{ frames: 200, added: 0, narration: 4 }]).slides[0].hold).toBe(9);
  });

  test("an unknown motion is an error, for the video or one slide", () => {
    const slides = [{ html: "a.html", subtitle: "x" }];
    expect(parseScene({ slides }).motion).toBe("live");
    for (const motion of ["spin", "toString"]) {
      expect(() => parseScene({ slides, motion })).toThrow("motion must be one of reveal, spotlight");
      expect(() => parseScene({ slides: [{ ...slides[0], motion }] })).toThrow("slide 1: motion must be one of");
    }
  });
});
