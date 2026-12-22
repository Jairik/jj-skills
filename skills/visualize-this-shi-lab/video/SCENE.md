# Video scene

`render.ts` turns a scene folder into an mp4. The folder is `.jjx/videos/<slug>/` in the primary checkout; the video lands next to it as `.jjx/videos/<slug>.mp4`.

## Files

| File | Written by | Holds |
|---|---|---|
| `script.json` | the main agent | the facts, and the narration of every slide |
| `visuals.json` | a worker, from [VISUALS.md](VISUALS.md) | one picture per slide |

```json
{ "facts": { "F1": "The queue saves each job before it answers.", "F2": "14 files changed." },
  "skip": { "F2": "file count tells a viewer nothing" },
  "say": { "AWS": "A W S", "kubectl": "cube control" },
  "slides": [ { "facts": ["F1"], "narration": "A job is saved first. Then the caller gets its answer.", "show": "accept, then answer" } ] }
```

- Every fact is on a slide's `facts` or in `skip` with a reason, and every slide names at least one fact. Otherwise `script.ts` and `render.ts` stop.
- A narration sentence has at most 35 words. Each is one caption; a long one is captioned in two or more pieces, so it still fits two lines. It splits into sentences after `.`, `!`, and `?`, but not after "e.g.", "i.e.", or "vs.".
- `show` is optional: what the picture must include, such as exact code lines or an image filename.
- `part` is optional: the section a slide is in, at most 14 characters, such as "Cause". With two or more, a strip at the top right shows where the viewer is.
- A `cue` in `visuals.json` can quote the narration instead of naming a sentence. Its element lights up when the voice reaches those words: the timing of each word comes from Kokoro itself, or for Phonon from a small speech recognizer that finds the words in the sound. In `reveal` it falls back to the sentence.
- `say` maps words the voice misreads. Each key is replaced as a whole, case-sensitive word in the spoken text only; captions keep the written word. Longer keys win, so `"AWS S3"` beats `"AWS"`.
- `theme` is the look of the whole video: `slate` (default) and `paper` (professional, dark and light), `forest`, `blueprint`, `neon` or `brutal`. Each is a set of values for the color variables in `slide.css`, in `themes.ts`. Changing it redraws the slides and keeps the voice. The user's own defaults are `video.theme` and `video.motion` in the jjx config; the main agent copies them here.
- `motion` is how the video moves: `live` (default), `spotlight`, `camera`, `map` or `reveal`, in `motion.ts`. Cues and slides stay the same; a style changes what a cue does. A slide in `visuals.json` can set its own `motion`. Custom HTML always uses `reveal`.
- `voice` pins a voice. The default is Phonon's `Preston`. A plain name, such as `"Harper"`, is a Phonon voice; `phonon.py --setup` lists them. A name like `"bm_george"` is a Kokoro voice. `--voice <name>` overrides it for one run.
- When Phonon is not set up or fails, Kokoro's `af_heart` voices the whole video, and the log says so. A Phonon voice that doesn't exist is an error.
- With `--random-voice` and no pinned voice, one of the Kokoro voices `am_adam`, `am_liam`, `af_heart`, `am_santa`, `bm_george`, or `bm_lewis` is picked for the whole video and kept in `build/voice.txt`. Without either it is `Preston`.

An older folder with one `scene.json` (`{"slides": [...]}`, each slide with its picture and its `narration`, or a silent `subtitle`) still renders.

A slide is a full page drawn at 1920×960. The renderer adds the caption strip below it. In custom HTML, anything outside 1920×960 is cut off without an error. Images and other files load by relative path, from inside the scene folder only: the renderer blocks the network and every other file.

## Slide HTML

Base styles go in before the slide's own: the theme, `body` a centered flex row, and these classes. Take colors from the variables (`var(--bg)`, `--card`, `--fg`, `--muted`, `--line`, `--accent`, `--ok`, `--bad`, `--wait`), so the slide works in every theme.

| Class | Use |
|---|---|
| `box` | a card |
| `accent` · `ok` · `bad` · `wait` · `muted` | the thing explained · done or added · failed or removed · changed or waiting on the user · secondary |
| `hl` | highlight a word or line |
| `code`, with `add` / `del` lines | code or a diff |
| `shot` | a screenshot `<img>`, or a prototype `<iframe>` |
| `new` · `pop` · `zoom`, delayed by `d1`–`d4` | build-in motion |
| `draw` on an SVG path | draw a line or arrow in; set `--len` to at least the path's length (default 1200) |

A complete slide:

```html
<!doctype html><html><head><style>.big { font-size: 64px; }</style></head><body>
<div class="box">before</div>
<svg width="160" height="40"><path class="draw" style="--len: 160; stroke: var(--fg); stroke-width: 4" d="M 0 20 H 150" /></svg>
<div class="box ok big pop d2">after</div>
</body></html>
```

Motion is CSS animations only (CSS transitions don't render), finite and done within 15 s. The renderer steps through them frame by frame, then holds the last frame as the slide; nothing moves during the hold.

In a narrated slide, `data-cue="N"` hides an element until the slide's sentence N starts (N from 2), then plays the motion class on that element. Each reveal is held and checked like a slide of its own: it must change the picture, and its new words count toward its hold.

For content drawn asynchronously, set `window.slideReady` to a promise that resolves once it's drawn. Mermaid: copy `~/.cache/jjx/mermaid.min.js` (see PREREQUISITES.md) into the scene folder, then:

```html
<pre class="mermaid">flowchart LR; plan --> code --> verify</pre>
<script src="mermaid.min.js"></script>
<script>
  mermaid.initialize({ startOnLoad: false, theme: "dark" });
  window.slideReady = mermaid.run();
</script>
```

A prototype from `.jjx/prototypes/<slug>/`: copy its HTML, and any files it loads, into the scene folder, and show it in a slide with `<iframe class="shot" src="v2.html" width="1600" height="800"></iframe>`. Its own animations aren't stepped.

## Commands

```sh
bun <video>/doctor.ts
bun <video>/script.ts .jjx/videos/<slug>   # check the script, voice it
bun <video>/render.ts .jjx/videos/<slug> --slides         # draw the slides, report what is wrong
bun <video>/render.ts .jjx/videos/<slug>   # the mp4
bun <video>/check.ts .jjx/videos/<slug>
```

Run `doctor.ts` first and stop on any `missing` line. `render.ts` holds each slide for the words it adds (one second per three, plus a margin) or its narration, whichever is longer. The voice starts with a slide's motion and talks over it. A narrated slide waits at most one second past its voice, so a dense one doesn't stall. The narrator talks about 14% faster than Kokoro's own pace (`SPEED` in `voice.ts`). `check.ts` measures the file, prints a row per part and `PASS` or `FAIL` lines, and writes one frame per caption to `build/check/`. Open `build/check/contact.png` for the last reveal of each slide in playback order.

Each sentence is voiced on its own, so `script.ts` can voice the whole script while the slides are drawn, and moving a sentence or its reveal reuses its clip. Slides made from layouts without images reuse their captured frames. Custom HTML and slides with screenshots are captured again. The video is encoded in pieces at once, then joined. Keep the same folder when revising a video. Remove its `build/` directory to force a fresh render.

NVIDIA acceleration is optional (`sh <video>/setup-cuda.sh` for narration on Linux x86-64 with CUDA 13). Set `JJX_VIDEO_GPU=0` to force CPU rendering.
