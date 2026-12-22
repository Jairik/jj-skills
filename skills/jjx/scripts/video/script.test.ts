import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { merge, parseScript, strayNumbers } from "./script.ts";
import { sentences } from "./scene.ts";
import { RATE, speech, track } from "./voice.ts";

const good = () => ({
  facts: { F1: "The queue holds 1,200 jobs.", F2: "A full disk is untested.", F3: "14 files changed." } as Record<string, string>,
  skip: { F3: "trivia" } as Record<string, string>,
  slides: [{ facts: ["F1"], narration: "The queue holds twelve hundred jobs." }, { facts: ["F2"], narration: "A full disk is untested." }] as any[],
});
const broken = (edit: (s: ReturnType<typeof good>) => void) => () => {
  const s = good();
  edit(s);
  return parseScript(s);
};

describe("parseScript", () => {
  test("accepts a script whose facts are all used or skipped", () => {
    expect(parseScript(good()).slides).toHaveLength(2);
  });

  test("a fact can't go missing", () => {
    expect(broken((s) => { s.facts.F4 = "Retries stop after 3."; })).toThrow('fact F4 is never used: "Retries stop after 3."');
    expect(broken((s) => { s.skip.F3 = " "; })).toThrow("skip F3: say why");
    expect(broken((s) => { s.skip.F1 = "x"; })).toThrow("fact F1 is both skipped and used on slide 1");
    expect(broken((s) => { s.skip.F9 = "x"; })).toThrow("skip: no fact F9");
  });

  test("a slide can't speak without a fact", () => {
    expect(broken((s) => { s.slides[0].facts = []; })).toThrow("slide 1: list the facts it states");
    expect(broken((s) => { s.slides[0].facts = ["F1", "toString"]; })).toThrow("slide 1: no fact toString");
  });

  test("reports every problem at once, including the renderer's own rules", () => {
    const long = `${"word ".repeat(36)}end.`;
    expect(broken((s) => { s.facts.F4 = "x"; s.slides[1].narration = long; s.slides[0].layout = "title"; })).toThrow(
      /slide 1: unknown field "layout"[\s\S]*fact F4 is never used[\s\S]*slide 2: sentence over 35 words/,
    );
    for (const raw of [null, [], {}, { facts: {}, slides: [null] }]) expect(() => parseScript(raw)).toThrow();
  });

  test("the example in the skill is valid", () => {
    const md = readFileSync(join(import.meta.dir, "../../../visualize-this-shi-youtube/SKILL.md"), "utf8");
    expect(parseScript(JSON.parse(md.match(/```json\n([\s\S]*?)```/)![1])).slides).toHaveLength(2);
  });
});

describe("merge", () => {
  const script = parseScript(good());
  const visuals = () => [{ id: 1, layout: "title", title: "a" }, { layout: "title", title: "b" }] as any[];

  test("puts the script's words on the worker's pictures", () => {
    expect(merge(script, visuals()).slides[1]).toEqual({ layout: "title", title: "b", narration: "A full disk is untested." });
  });

  test("rejects words, missing slides and a changed order", () => {
    expect(() => merge(script, [{ ...visuals()[0], narration: "Mine." }, visuals()[1]])).toThrow('visual 1: the script is locked; remove "narration"');
    expect(() => merge(script, visuals().slice(1))).toThrow("1 visuals for 2 slides");
    expect(() => merge(script, [{ ...visuals()[0], id: 2 }, visuals()[1]])).toThrow("visual 1 has id 2");
    expect(() => merge(script, { slides: [] })).toThrow("must be a list");
  });

  test("notes numbers no fact contains, but not code or grid positions", () => {
    const stats = [{ layout: "number", stats: [{ value: "1200 jobs" }, { value: "95%" }] }, { layout: "flow", nodes: [{ text: "a", at: [7, 8] }] }];
    expect(strayNumbers(script, stats)).toEqual(["slide 1 shows 95, which no fact contains"]);
    expect(strayNumbers(script, [{ layout: "chart", bars: [{ label: "a", value: 14 }, { label: "b", value: 15 }] }])).toEqual(["slide 1 shows 15, which no fact contains"]);
    expect(strayNumbers(script, [{ layout: "columns", columns: [{ lines: ["x = 99"] }] }, { layout: "compare", sides: [{ items: ["77 left"] }] }])).toEqual(["slide 2 shows 77, which no fact contains"]);
  });
});

test("sentences are laid end to end with a gap, and land in the track where their captions are", () => {
  const dir = mkdtempSync(join(tmpdir(), "jjx-voice-"));
  try {
    const clip = (name: string, seconds: number, level: number) => {
      const pcm = Buffer.alloc(44 + 2 * seconds * RATE);
      for (let i = 44; i < pcm.length; i += 2) pcm.writeInt16LE(level, i);
      writeFileSync(join(dir, name), pcm);
      return { file: join(dir, name), duration: seconds, words: [] };
    };
    const lines = sentences("One. Two.");
    const voiced = new Map([["One.", clip("1.wav", 1, 100)], ["Two.", clip("2.wav", 2, 200)]]);
    const said = speech(lines, voiced);
    expect(said).toEqual({ duration: 3.25, cues: [{ start: 0, end: 1, text: "One." }, { start: 1.25, end: 3.25, text: "Two." }] });
    track(join(dir, "all.wav"), 6, [{ voice: 1.2, cues: said.cues }], voiced);
    const all = readFileSync(join(dir, "all.wav"));
    const level = (t: number) => all.readInt16LE(44 + 2 * Math.round(t * RATE));
    // The voice starts 0.2 s into the hold.
    expect([1.1, 1.21, 2.19, 2.3, 2.46, 4.44, 4.5].map(level)).toEqual([0, 100, 100, 0, 200, 200, 0]);
    expect(all.length).toBe(44 + 2 * 6 * RATE);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
