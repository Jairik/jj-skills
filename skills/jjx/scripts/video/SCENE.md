# Video scene

`render.ts` turns a scene folder into an mp4. The folder is `.jjx/videos/<slug>/` in the primary checkout; the video lands next to it as `.jjx/videos/<slug>.mp4`.

## Files

`scene.json`:

```json
{ "slides": [
  { "layout": "title", "title": "jjx v1", "subtitle": "One short line.", "transition": "fade" },
  { "html": "02.html", "subtitle": "One short line." }
] }
```

- Each slide is a layout (below) or an `html` file. Prefer a layout; write HTML only when none fits.
- Each slide has a `subtitle` (silent video) or `narration` (voiced; one caption per sentence, each at most 20 words). Never mix them.
- Narration splits into sentences after `.`, `!`, and `?`, but not after "e.g.", "i.e.", or "vs.".
- `transition` into the slide is optional: `fade` (default), `fadeblack`, `dissolve`, `slideleft`/`right`/`up`/`down`, `smoothleft`/`right`/`up`/`down`, `wipeleft`/`right`, `circleopen`, `zoomin`.
- Set a top-level `"say": {"AWS": "A W S", "kubectl": "cube control"}` for words Kokoro misreads. Each key is replaced as a whole, case-sensitive word in the spoken text only; captions keep the written word. Longer keys win, so `"AWS S3"` beats `"AWS"`.
- Set a top-level `"voice": "bm_george"` to pin a Kokoro voice. The command-line `--voice <id>` overrides it for one render.

The YouTube skill uses `--random-voice` when the user leaves the choice open. With no explicit scene voice, the renderer picks one of `am_onyx`, `am_adam`, `am_liam`, `af_heart`, `am_santa`, or `bm_george` for the whole video and keeps it across revisions in the same build folder. The log and `build/manifest.json` identify the narrator. Direct renders without a voice or flag still use `af_heart`.

A slide is a full page drawn at 1920×960. The renderer adds the caption strip below it. Anything outside 1920×960 is cut off without an error, so look at the frames. Images and other files load by relative path, from inside the scene folder only: the renderer blocks the network and every other file.

## Layouts

A layout slide gives `layout` and its fields; the renderer writes the page. These text fields take a string, or `{ "text", "class", "cue" }`: `title` and `text` in `title`; a node's `note` in `flow`; `heading`, and a column's `label`, `title`, `note`, `badge`, and each of its `lines`, in `columns`. Each item of `nodes`, `edges`, `columns`, and `callouts` takes `class` and `cue` itself. `class` takes the classes under Slide HTML, and `cue` works as `data-cue`. Text shows as written, never as HTML.

`title`: a title or one statement, with an optional line under it.

```json
{ "layout": "title", "title": { "text": "jjx v1", "class": "accent pop" }, "text": "One command sizes every task." }
```

`flow`: boxes on a grid, joined by arrows. `at` is [column, row], from 1. An edge names its boxes by `id`, or by `text`. `grid` [columns, rows] keeps the grid the same size across slides, so a picture can change from slide to slide.

```json
{ "layout": "flow", "grid": [3, 2],
  "nodes": [{ "text": "plan", "at": [1, 1] }, { "text": "code", "note": "one file", "at": [3, 1], "class": "ok pop d1" }],
  "edges": [{ "from": "plan", "to": "code", "class": "draw" }] }
```

`columns`: one to four columns side by side, for a code or terminal card, a before and after, options, or a screenshot. A column is a card (`text`, `note`), code (`lines`, with `title` for its bar; a line's class can be `add`, `del`, or `hl`), or a screenshot (`src`, with `callouts` at `x`, `y` from 0 to 1 across the image). `label` goes above it, `badge` below. A column's `cue` is the default for its parts. `heading` goes above the columns; `arrow` points from each column to the next.

```json
{ "layout": "columns", "arrow": true, "columns": [
  { "label": "before", "title": "terminal", "lines": ["$ bun test", { "text": "1 fail", "class": "bad" }] },
  { "label": "after", "src": "after.png", "cue": 2, "callouts": [{ "text": "the new button", "x": 0.8, "y": 0.2 }] }
] }
```

## Slide HTML

Base styles go in before the slide's own: dark theme, `body` a centered flex row, and these classes.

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

Motion is CSS animations only (CSS transitions don't render), finite and done within 3 s. The renderer steps through them frame by frame, then holds the last frame as the slide; nothing moves during the hold.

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
# For YouTube, append --random-voice or --voice bm_george to the render command.
bun <jjx>/scripts/video/doctor.ts --skill <ketchup|narrated|youtube>
bun <jjx>/scripts/video/render.ts .jjx/videos/<slug>
bun <jjx>/scripts/video/check.ts .jjx/videos/<slug>
```

Run `doctor.ts` first with the invoked skill's name and stop on any `missing` line. `render.ts` holds each slide for the words it adds (one second per three, plus a margin) or its narration, whichever is longer. `check.ts` measures the file, prints a row per part and `PASS` or `FAIL` lines, and writes one frame per caption to `build/check/`. Open `build/check/contact.png` for the last reveal of each slide in playback order.

Scenes built entirely from layouts start Kokoro and Chromium together. Scenes containing custom HTML wait for Chromium to discover dynamic cues. Keep the same folder when revising a video. Matching narration can be reused even when slides move. The first rerender of an older project regenerates clips that used slide numbers in their filenames. Built-in text layouts can reuse captured frames. Custom HTML and slides with screenshots are captured again. Remove the scene's `build/` directory to force a fresh render after changing system fonts.

NVIDIA acceleration is optional (`sh <jjx>/scripts/video/setup-cuda.sh` for narration on Linux x86-64 with CUDA 13). Set `JJX_VIDEO_GPU=0` to force CPU rendering.
