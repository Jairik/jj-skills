import { describe, expect, test } from "bun:test";
import {
  assFile, FADE, FPS, frameDistance, hasCaption, HOLD_PAD, MATCH, measureHolds, MIN_HOLD, NARRATION_DELAY, parseScene, plan,
  sentences, slideCues, soundSpans, soundWithin, wordsAdded,
} from "./scene.ts";

describe("parseScene", () => {
  test("accepts a subtitled scene and defaults the voice", () => {
    const s = parseScene({ slides: [{ html: "01.html", subtitle: "One point." }] });
    expect(s.narrated).toBe(false);
    expect(s.voice).toBe("af_heart");
  });

  test("rejects more than 10 slides", () => {
    const slides = Array.from({ length: 11 }, (_, i) => ({ html: `${i}.html`, subtitle: "x" }));
    expect(() => parseScene({ slides })).toThrow("use at most 10");
  });

  test("once any slide is narrated, every slide needs narration", () => {
    const slides = [{ html: "a.html", narration: "Hi." }, { html: "b.html", subtitle: "Hi." }];
    expect(() => parseScene({ slides })).toThrow("slide 2: needs narration");
  });

  test("rejects a narration sentence too long for one caption", () => {
    const long = `${"word ".repeat(21).trim()}.`;
    expect(() => parseScene({ slides: [{ html: "a.html", narration: long }] })).toThrow("sentence over 20 words");
  });

  test("rejects a slide with both a subtitle and narration", () => {
    expect(() => parseScene({ slides: [{ html: "a.html", subtitle: "x", narration: "x" }] })).toThrow("both subtitle and narration");
  });

  test("rejects an unknown transition and a non-html slide", () => {
    expect(() => parseScene({ slides: [{ html: "a.png", subtitle: "x", transition: "spin" }] })).toThrow(/html must be.*\n.*transition must be/s);
  });
});

describe("wordsAdded", () => {
  test("the first slide adds all its words plus its subtitle", () => {
    expect(wordsAdded("", "jjx picks a level", "One command decides.")).toBe(4 + 3);
  });

  test("a later slide adds only new or changed words", () => {
    expect(wordsAdded("jjx picks a level", "jjx picks a level L1 runs inline", "")).toBe(3);
    expect(wordsAdded("tests pass", "tests fail", "")).toBe(1);
  });

  test("repeated words count once per extra copy", () => {
    expect(wordsAdded("run", "run run", "")).toBe(1);
  });
});

test("sentences split on end punctuation, not after e.g. or i.e.", () => {
  expect(sentences("One. Two? Three!  Four")).toEqual(["One.", "Two?", "Three!", "Four"]);
  expect(sentences("Risky files, e.g. auth code, stop it. Small ones, i.e. one file, don't.")).toEqual([
    "Risky files, e.g. auth code, stop it.",
    "Small ones, i.e. one file, don't.",
  ]);
});

describe("plan", () => {
  test("holds meet one second per three words with a margin, and slides overlap by one fade", () => {
    const { slides, total } = plan([
      { frames: 1, added: 12 },
      { frames: 19, added: 3 },
    ]);
    const fade = FADE * FPS;
    expect(slides[0].hold).toBe(Math.ceil((12 / 3 + HOLD_PAD) * FPS));
    expect(slides[1].hold).toBe(MIN_HOLD * FPS);
    expect(slides[1].start).toBe(slides[0].holdEnd); // fade starts as the first hold ends
    expect(slides[1].holdStart).toBe(slides[1].start + fade + 18);
    expect(total).toBe(slides[1].holdEnd);
    expect(slides[0].required).toBe(4);
  });

  test("a reveal on the same slide cuts in without a fade", () => {
    const { slides, total } = plan([{ frames: 1, added: 3 }, { frames: 10, added: 1, cut: true }]);
    expect(slides[0].tail).toBe(0);
    expect(slides[1].lead).toBe(0);
    expect(slides[1].start).toBe(slides[0].holdEnd);
    expect(total).toBe(slides[1].holdEnd);
  });

  test("a narrated hold covers its voice", () => {
    const [s] = plan([{ frames: 1, added: 3, narration: 6 }]).slides;
    expect(s.hold / FPS).toBeGreaterThanOrEqual(NARRATION_DELAY + 6);
    expect(s.required).toBe(6);
  });
});

describe("captions", () => {
  test("a subtitle spans its whole clip", () => {
    const [p] = plan([{ frames: 1, added: 6 }]).slides;
    expect(slideCues(p, "Hello there.")).toEqual([{ start: 0, end: p.holdEnd / FPS, text: "Hello there." }]);
  });

  test("narration cues start with the voice and stay up until the next one", () => {
    const p = plan([{ frames: 1, added: 1 }, { frames: 4, added: 1, narration: 3 }]).slides[1];
    const cues = slideCues(p, [{ start: 0, end: 1, text: "A." }, { start: 1.25, end: 3, text: "B." }]);
    const offset = (p.holdStart - p.start) / FPS + NARRATION_DELAY;
    expect(cues[0]).toEqual({ start: offset, end: offset + 1.25, text: "A." });
    expect(cues[1].end).toBe((p.holdEnd - p.start) / FPS);
  });

  test("assFile writes centered cues and strips ASS markup", () => {
    const ass = assFile([{ start: 1.234, end: 62.5, text: "a {b} c\\d" }]);
    expect(ass).toContain("Dialogue: 0,0:00:01.23,0:01:02.50,Default,,0,0,0,,{\\pos(960,1020)}a (b) c/d");
  });
});

describe("hold measurement", () => {
  const px = (...rgb: number[]) => new Uint8Array(300).map((_, i) => rgb[i % 3]);
  const [a, b, fade] = [px(0, 0, 0), px(200, 200, 200), px(100, 100, 100)];

  test("a change in color alone is a different picture", () => {
    // Same luma (BT.601), different hue: what accent vs ok text looks like in gray.
    expect(frameDistance(px(90, 169, 255), px(62, 207, 142))).toBeGreaterThan(MATCH);
  });

  test("counts only matching frames inside each slide's planned hold", () => {
    // Slide 0's still also shows during its build-in (frames 0-1), outside its plan.
    const frames = [a, a, fade, a, a, a, fade, b, b, b, fade, a, a];
    expect(measureHolds(frames, [a, b], [[3, 6], [7, 10]], 0)).toEqual([[3, 6], [7, 10]]);
  });

  test("a slide that repeats an earlier one gets its own hold", () => {
    const frames = [a, a, a, fade, b, b, b, fade, a, a, a];
    expect(measureHolds(frames, [a, b, a], [[0, 3], [4, 7], [8, 11]])).toEqual([[0, 3], [4, 7], [8, 11]]);
    expect(measureHolds(frames, [a, b, b], [[0, 3], [4, 7], [8, 11]], 0)[2]).toBeNull();
  });
});

test("hasCaption sees a short caption in a plain strip", () => {
  const strip = new Uint8Array(1920 * 120).fill(12);
  expect(hasCaption(strip)).toBe(false);
  strip.fill(230, 50_000, 50_090); // about what "No." lights up
  expect(hasCaption(strip)).toBe(true);
});

test("soundWithin adds up the sound inside an interval", () => {
  expect(soundWithin([[0, 1], [2, 4]], 0.5, 3)).toBe(1.5);
  expect(soundWithin([[0, 1]], 2, 3)).toBe(0);
});

test("soundSpans reads the gaps between silences", () => {
  const log = "silence_start: 0\nsilence_end: 1.2\nsilence_start: 2.5\nsilence_end: 3\n";
  expect(soundSpans(log, 4)).toEqual([[1.2, 2.5], [3, 4]]);
  expect(soundSpans("silence_start: 0\nsilence_end: 1\nsilence_start: 2\n", 5)).toEqual([[1, 2]]);
});
