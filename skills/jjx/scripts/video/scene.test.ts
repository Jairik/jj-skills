import { describe, expect, test } from "bun:test";
import {
  assFile, captions, FADE, FPS, frameDistance, hasCaption, HOLD_PAD, MATCH, MAX_CAPTION, holdMeter, MIN_HOLD, NARRATION_DELAY, parseScene, plan,
  samePicture, sentences, slideCues, spoken, soundSpans, soundWithin, wordsAdded,
} from "./scene.ts";

describe("parseScene", () => {
  test("accepts a subtitled scene and defaults the voice", () => {
    const s = parseScene({ slides: [{ html: "01.html", subtitle: "One point." }] });
    expect(s.narrated).toBe(false);
    expect(s.voice).toBe("af_heart");
  });

  test("rejects more than 24 slides", () => {
    const slides = Array.from({ length: 25 }, (_, i) => ({ html: `${i}.html`, subtitle: "x" }));
    expect(() => parseScene({ slides })).toThrow("use at most 24");
  });

  test("say maps whole written words to their spoken form", () => {
    const say = parseScene({ say: { AWS: "A W S", "AWS S3": "A W S S three", kubectl: "cube control" }, slides: [{ html: "a.html", narration: "Hi." }] }).say;
    expect(spoken("Deploy to AWS S3 with kubectl, not AWSX or AWS.", say)).toBe("Deploy to A W S S three with cube control, not AWSX or A W S.");
    expect(() => parseScene({ say: { AWS: "" }, slides: [{ html: "a.html", narration: "Hi." }] })).toThrow("say must map");
  });

  test("once any slide is narrated, every slide needs narration", () => {
    const slides = [{ html: "a.html", narration: "Hi." }, { html: "b.html", subtitle: "Hi." }];
    expect(() => parseScene({ slides })).toThrow("slide 2: needs narration");
  });

  test("rejects a narration sentence too long for one caption", () => {
    const long = `${"word ".repeat(36).trim()}.`;
    expect(() => parseScene({ slides: [{ html: "a.html", narration: long }] })).toThrow("sentence over 35 words");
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
  test("a dense narrated slide waits one second past its voice, and a reveal follows sooner than a new slide", () => {
    const hold = (next: object) => plan([{ frames: 1, added: 90, narration: 4 }, { frames: 1, added: 1, ...next }]).slides[0];
    expect(hold({}).required).toBe(5);
    expect(hold({}).hold / FPS).toBeCloseTo(NARRATION_DELAY + 5, 1);
    expect(plan([{ frames: 1, added: 90 }]).slides[0].required).toBe(30);
    const quick = (next: object) => plan([{ frames: 1, added: 0, narration: 4 }, { frames: 1, added: 1, ...next }]).slides[0].hold / FPS;
    expect(quick({}) - quick({ cut: true })).toBeCloseTo(0.3, 1);
  });

  test("a subtitle spans its whole clip", () => {
    const [p] = plan([{ frames: 1, added: 6 }]).slides;
    expect(slideCues(p, "Hello there.")).toEqual([{ start: 0, end: p.holdEnd / FPS, text: "Hello there." }]);
  });

  test("narration cues start with the voice and stay up until the next one", () => {
    const p = plan([{ frames: 1, added: 1 }, { frames: 4, added: 1, narration: 3 }]).slides[1];
    const cues = slideCues(p, [{ start: 0, end: 1, text: "A." }, { start: 1.25, end: 3, text: "B." }]);
    const offset = p.lead / FPS + NARRATION_DELAY; // over the build-in, not after it
    expect(cues[0]).toEqual({ start: offset, end: offset + 1.25, text: "A." });
    expect(cues[1].end).toBe((p.holdEnd - p.start) / FPS);
  });

  test("a long sentence is captioned in pieces that fit, lose nothing and share its time", () => {
    const long = "When the browser hands back a single frame in another pixel format, the encoder restarts its filters, drops the rest of that slide, and leaves every later picture out of step with the voice that explains it.";
    const parts = captions(long);
    expect(parts.length).toBe(2);
    expect(parts.join(" ")).toBe(long);
    expect(parts[0]).toEndWith(",");
    expect(captions("Short one.")).toEqual(["Short one."]);
    for (const t of ["word ".repeat(100).trim(), "x".repeat(400)]) expect(captions(t).join(" ")).toBe(t);
    expect(Math.max(...captions("word ".repeat(100).trim()).map((c) => c.length))).toBeLessThanOrEqual(MAX_CAPTION);
    const p = plan([{ frames: 1, added: 1, narration: 12 }]).slides[0];
    const cues = slideCues(p, [{ start: 0, end: 10, text: long }, { start: 10.25, end: 12, text: "Then this." }]);
    expect(cues.map((c) => c.text)).toEqual([...parts, "Then this."]);
    expect(cues[1].start - cues[0].start).toBeCloseTo((10 * parts[0].length) / (long.length - 1), 3);
    expect(cues[0].end).toBe(cues[1].start);
    expect(cues[2].start - cues[0].start).toBeCloseTo(10.25, 3);
  });

  test("assFile writes centered cues and strips ASS markup", () => {
    const ass = assFile([{ start: 1.234, end: 62.5, text: "a {b} c\\d" }]);
    expect(ass).toContain("Dialogue: 0,0:00:01.23,0:01:02.50,Default,,0,0,0,,{\\pos(960,1020)}a (b) c/d");
  });
});

describe("hold measurement", () => {
  // Feed the same frame stream as the file checker.
  function measureHolds(frames: Uint8Array[], refs: Uint8Array[], planned: [number, number][], slack = 2) {
    const meter = holdMeter(refs, planned, slack);
    frames.forEach(meter.push);
    return meter.holds;
  }
  // The array-based measurement the streamed meter replaced; both must agree.
  function baselineHolds(frames: Uint8Array[], refs: Uint8Array[], planned: [number, number][], slack = 2) {
    return refs.map((ref, s) => {
      let best: [number, number] | null = null;
      let from = -1;
      const [lo, hi] = [Math.max(0, planned[s][0] - slack), Math.min(frames.length, planned[s][1] + slack)];
      for (let f = lo; f <= hi; f++) {
        const match = f < hi && frameDistance(frames[f], ref) < MATCH;
        if (match && from < 0) from = f;
        if (!match && from >= 0) {
          if (!best || f - from > best[1] - best[0]) best = [from, f];
          from = -1;
        }
      }
      return best;
    });
  }
  const px = (...rgb: number[]) => new Uint8Array(300).map((_, i) => rgb[i % 3]);
  const [a, b, fade] = [px(0, 0, 0), px(200, 200, 200), px(100, 100, 100)];

  test("a change in color alone is a different picture", () => {
    // Same luma (BT.601), different hue: what accent vs ok text looks like in gray.
    expect(frameDistance(px(90, 169, 255), px(62, 207, 142))).toBeGreaterThan(MATCH);
  });

  test("samePicture agrees with frameDistance at the match threshold", () => {
    const ref = new Uint8Array(60_000).fill(200); // 20,000 pixels: MATCH is 40 of them
    const near = ref.slice();
    near[0] = 210; // a difference of exactly the threshold doesn't count
    expect(frameDistance(ref, near)).toBe(0);
    expect(samePicture(ref, near)).toBe(true);
    for (let i = 1; i <= 39; i++) near[i * 3] += 11;
    expect(frameDistance(ref, near)).toBeLessThan(MATCH);
    expect(samePicture(ref, near)).toBe(true);
    near[40 * 3] += 11; // the 40th differing pixel is exactly MATCH
    expect(frameDistance(ref, near)).not.toBeLessThan(MATCH);
    expect(samePicture(ref, near)).toBe(false);
  });

  test("matching works on subarray views of one reference batch", () => {
    const batch = new Uint8Array(600);
    batch.set(a);
    batch.set(b, 300);
    expect(samePicture(batch.subarray(0, 300), batch.subarray(0, 300))).toBe(true);
    expect(samePicture(batch.subarray(0, 300), batch.subarray(300))).toBe(false);
    // An odd byte offset can't use 32-bit words and takes the byte loop.
    const odd = new Uint8Array(301);
    odd.set(a, 1);
    expect(samePicture(odd.subarray(1), batch.subarray(0, 300))).toBe(true);
    expect(samePicture(odd.subarray(1), batch.subarray(300))).toBe(false);
  });

  test("counts only matching frames inside each slide's planned hold", () => {
    // Slide 0's still also shows during its build-in (frames 0-1), outside its plan.
    const frames = [a, a, fade, a, a, a, fade, b, b, b, fade, a, a];
    expect(measureHolds(frames, [a, b], [[3, 6], [7, 10]], 0)).toEqual([[3, 6], [7, 10]]);
  });

  test("a mismatching frame splits a hold and the longest run wins", () => {
    const frames = [a, a, fade, a, a, a, fade, a, a];
    expect(measureHolds(frames, [a], [[0, frames.length]], 0)).toEqual([[3, 6]]);
  });

  test("a slide that repeats an earlier one gets its own hold", () => {
    const frames = [a, a, a, fade, b, b, b, fade, a, a, a];
    expect(measureHolds(frames, [a, b, a], [[0, 3], [4, 7], [8, 11]])).toEqual([[0, 3], [4, 7], [8, 11]]);
    expect(measureHolds(frames, [a, b, b], [[0, 3], [4, 7], [8, 11]], 0)[2]).toBeNull();
  });

  test("equal runs keep the earliest one", () => {
    const frames = [a, a, fade, a, a, fade];
    expect(measureHolds(frames, [a], [[0, frames.length]], 0)).toEqual([[0, 2]]);
  });

  test("overlapping windows count a frame for each slide", () => {
    const frames = Array.from({ length: 8 }, () => a);
    expect(measureHolds(frames, [a, a], [[0, 5], [3, 8]], 0)).toEqual([[0, 5], [3, 8]]);
    // Slack widens the windows until they overlap; runs still accumulate independently.
    expect(measureHolds(frames, [a, a], [[0, 3], [4, 7]], 2)).toEqual([[0, 5], [2, 8]]);
  });

  test("a run that reaches the end of the stream still counts", () => {
    const frames = [a, a, a, b, b, b];
    expect(measureHolds(frames, [a, b], [[0, 3], [3, 10]], 0)).toEqual([[0, 3], [3, 6]]);
    // A run that is still matching when the planned hold ends stops at the plan.
    expect(measureHolds(frames, [a], [[0, 3]], 0)).toEqual([[0, 3]]);
  });

  test("the streamed meter matches the array-based measurement", () => {
    let seed = 7;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const tone = () => px(Math.floor(rand() * 256), Math.floor(rand() * 256), Math.floor(rand() * 256));
    for (let round = 0; round < 100; round++) {
      const refs = Array.from({ length: 1 + Math.floor(rand() * 4) }, tone);
      const frames = Array.from({ length: Math.floor(rand() * 40) }, () => {
        const ref = refs[Math.floor(rand() * refs.length)];
        if (rand() < 0.7) return ref;
        const frame = ref.slice();
        frame[Math.floor(rand() * frame.length)] = Math.floor(rand() * 256);
        return frame;
      });
      const planned = refs.map((): [number, number] => {
        const start = Math.floor(rand() * frames.length);
        return [start, Math.min(frames.length, start + Math.floor(rand() * 10))];
      });
      const slack = Math.floor(rand() * 3);
      expect(measureHolds(frames, refs, planned, slack)).toEqual(baselineHolds(frames, refs, planned, slack));
    }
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
