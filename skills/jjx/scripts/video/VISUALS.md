# Draw the slides

You draw the pictures for a locked script. Read `script.json` in the scene folder: `facts` is everything that is true, and each slide has its `narration`, the `facts` it states, and sometimes `show`, what its picture must include. Write `visuals.json` next to it: a list with one object per slide, in order.

- **Never write narration, and never change `script.json`.** Show only what the facts say. Copy numbers, names and code exactly.
- These videos explain dense changes fast. Prefer the layout that shows the real thing (the code, the files, the calls, the results) over a slogan. Fill the slide with what the facts give; the voice covers the point, and the picture holds the detail. A viewer can pause: show the real lines around a change, exact values and limits, not a restatement of the heading. A card with three words in it is wasted space.
- Pick the template that fits the point, from the table below. When none does, or the point needs two kinds of picture at once, build your own with `board`. Use at least three different layouts in a video of six or more slides.
- `"cue"` ties an element to the voice. Quote the narration, `"cue": "saves the job"`, and it lights up as those words are said. The words must be in the slide's narration exactly once, copied exactly. A number, `"cue": 2`, is the start of that sentence. **Aim for two or more cues in each sentence:** every thing the voice names lights up when it is named. What stays the background of the whole slide has no cue.
- The script's `motion` says what a cue does. Outside `reveal`, everything is on screen from the start and a cue lights up, zooms to, or sets off its element. Place cues the same way in every style. Set `"motion"` on a slide only when the brief asks.
- Draw what the narration means. Arrows follow the real direction: from cause to effect, from input to output.
- `steps` is only for things that happen in that order. `arrow` in `compare` and `columns` means the left becomes, or leads to, the right; leave it out for two things side by side.
- Keep labels to a few words; the detail belongs in code, tables and lists. Never repeat the narration as text.
- Everything already animates. Text sizes itself to the card, so shorten text that doesn't fit.

Then run `bun <video>/render.ts <folder> --slides`, with the paths from your brief. It draws every slide and names what is wrong. Fix each error, and each `note:` unless the slide is right as it is, until it prints `slides ok`. Do nothing else: no full render, no repo survey, no subagents.

Reply with the path, then one line for each narration sentence its facts don't support, or "all sentences supported".

## Templates

| Layout | For | Fields |
|---|---|---|
| `title` | opening, one statement | `title`, `text`, `points` (up to 4) |
| `number` | one to four figures that matter, each `value` a few characters | `stats`: `value`, `label`, `note` |
| `compare` | two sides: before and after, option A and B | `sides` (2): `label`, `text`, `items`, `badge`; `arrow` |
| `steps` | a process in order, 2 to 6 steps | `steps`: `text`, `note` |
| `timeline` | what happened when, 2 to 6 events | `events`: `at`, `text`, `note` |
| `chart` | amounts compared, 2 to 8 bars | `bars`: `label`, `value` (a number); `unit`, `max` |
| `flow` | how parts connect | `nodes`: `text`, `note`, `at`, `id`; `edges`: `from`, `to`, `label`; `grid` |
| `columns` | code, a diff, a terminal, a screenshot | `columns` (up to 4), see below; `arrow` |
| `diff` | a code change, explained line by line | `file`, `lines` (up to 22, each starting `+`, `-`, space or `@@`); `notes` (up to 5): `on`, `text`, `note` |
| `trace` | how code works, run on one real example | `given` (the example), `file`, `lines` (up to 22, as in `diff`), `values` (up to 12): `on`, `value`, `note`; `result` |
| `files` | which files changed, and how much | `files` (up to 10): `path`, `add`, `del`, `badge`, `note` |
| `table` | cases against options, old and new behavior | `head` (2 to 6 column names), `rows` (up to 9): `label`, `cells` |
| `sequence` | calls between parts, in order | `actors` (2 to 6), `messages` (up to 9): `from`, `to`, `text`, `note` |
| `checks` | what passed, failed, or was not tested | `checks` (up to 12): `text`, `result`, `value`, `note` |
| `layers` | where the change sits in the system | `layers` (2 to 6): `label`, `items` (up to 6): `text`, `note` |
| `board` | your own layout, from components | `grid`, `panels` (up to 9), `links`, see below |

Every layout also takes `kicker` (a small line above the heading), `transition` and `motion`; all but `title` take `heading`. Each item in a list takes `class` and `cue`. Any other text field is a string, or `{"text", "class", "cue"}`. A field or class that isn't listed here is an error.

`class` is a color, a motion, or both: `accent` the thing explained, `ok` done or added, `bad` failed or removed, `wait` changed or waiting, `muted` secondary, `hl` a highlighted line; `pop` or `zoom` for one element that deserves emphasis. A color means the same thing on every slide. `transition` is `fade` (default), `fadeblack`, `dissolve`, `slideleft`/`right`/`up`/`down`, `smoothleft`/`right`/`up`/`down`, `wipeleft`/`right`, `circleopen` or `zoomin`.

In `flow`, `at` is [column, row] from 1, and `grid` [columns, rows] keeps the grid the same across slides. An edge names its boxes by `text`, or by `id`. A `chart` bar starts at zero and is labeled with its own `value`.

In `diff`, `on` quotes text that is on exactly one of the `lines`; the note gets a number, and so does that line. The note must be about that line; when no line shows it, leave the note out. A line takes one note. Quote real code, only the lines that matter, and use the script's `show` when it has them. In `trace`, `on` picks the line the same way, and the `value` appears at its end when its cue comes, like a debugger. A `value` is only what that line makes in the example, such as `goal = 89`; a comment about the code is not a value, so leave it to the voice. Give values in the order the code makes them, with cues in the same order. Use only values the facts or `show` give; never work one out yourself. Prefer `trace` over `diff` whenever the script gives an example with values. In `sequence`, a message from an actor to itself is a step it does alone. In `checks`, `result` is `pass`, `fail`, `untested` or `pending`, and sets the color.

A column is one of: a card (`text`), code (`lines`, with `title` for its bar; a line's class can be `add`, `del` or `hl`), or a screenshot (`src`, with `callouts`: `text`, and `x`, `y` from 0 to 1 across the image). Each also takes `label` above, and `note` and `badge` below.

```json
[
  { "layout": "title", "title": "Queue rewrite", "text": "Requests no longer wait",
    "points": [{ "text": "Accepts at once", "class": "ok", "cue": 2 }, { "text": "Retries on failure", "class": "accent", "cue": 3 }] },
  { "layout": "number", "heading": "Response time", "stats": [{ "label": "before", "value": "900 ms", "class": "bad" }, { "label": "after", "value": "40 ms", "class": "ok", "cue": 2 }] },
  { "layout": "compare", "heading": "Who does the work", "arrow": true, "sides": [
    { "label": "before", "text": "The caller", "items": [{ "text": "Waits for the job", "class": "bad" }] },
    { "label": "after", "text": "A worker", "class": "accent", "cue": 2, "items": [{ "text": "Caller moves on", "class": "ok" }], "badge": "live" }] },
  { "layout": "steps", "heading": "A job's life", "steps": [{ "text": "Accept", "note": "saved first" }, { "text": "Run", "cue": 2 }, { "text": "Report", "class": "ok", "cue": 3 }] },
  { "layout": "timeline", "heading": "The outage", "events": [{ "at": "14:02", "text": "Queue fills" }, { "at": "14:09", "text": "Fix ships", "class": "ok", "cue": 2 }] },
  { "layout": "chart", "heading": "Jobs per minute", "bars": [{ "label": "Before", "value": 120 }, { "label": "After", "value": 640, "class": "ok", "cue": 2 }] },
  { "layout": "flow", "grid": [3, 1], "nodes": [{ "text": "Request", "at": [1, 1] }, { "text": "Queue", "note": "on disk", "at": [2, 1], "class": "accent", "cue": 2 }, { "text": "Worker", "at": [3, 1], "cue": 3 }],
    "edges": [{ "from": "Request", "to": "Queue", "label": "saves", "cue": 2 }, { "from": "Queue", "to": "Worker", "cue": 3 }] },
  { "layout": "columns", "arrow": true, "transition": "slideleft", "columns": [
    { "label": "before", "title": "api.ts", "lines": [{ "text": "- process(job)", "class": "del" }] },
    { "label": "after", "title": "api.ts", "lines": [{ "text": "+ enqueue(job)", "class": "add" }], "note": "returns at once", "cue": 2 }] },
  { "layout": "diff", "heading": "Save first, answer at once", "file": "api.ts", "lines": ["@@ handle(job) @@", "-await process(job);", "+await queue.save(job);", "+wake(worker);", " return ok();"],
    "notes": [{ "on": "await process", "text": "The caller waited here", "class": "bad" }, { "on": "queue.save", "text": "On disk before the answer", "class": "ok", "cue": 2 }] },
  { "layout": "trace", "heading": "How long to wait", "file": "retry.ts", "given": "third try, base 200 ms", "lines": [" const wait = base * 2 ** (tries - 1);", "+const capped = Math.min(wait, MAX);", " await sleep(capped);"],
    "values": [{ "on": "const wait", "value": "800 ms", "cue": "doubles each time" }, { "on": "capped = Math.min", "value": "500 ms", "note": "MAX is 500", "class": "ok", "cue": "but the cap wins" }], "result": { "text": "sleeps 500 ms", "class": "ok", "cue": "half a second" } },
  { "layout": "files", "heading": "Two files", "files": [{ "path": "src/queue.ts", "add": 80, "badge": { "text": "new", "class": "ok" } }, { "path": "src/api.ts", "add": 2, "del": 1, "note": "calls the queue", "cue": 2 }] },
  { "layout": "table", "heading": "When a job fails", "head": ["", "Before", "After"], "rows": [{ "label": "Timeout", "cells": [{ "text": "lost", "class": "bad" }, { "text": "retried", "class": "ok" }] }, { "label": "Bad input", "cells": ["rejected", "rejected"], "cue": 2 }] },
  { "layout": "sequence", "heading": "One request", "actors": ["Caller", { "text": "API", "class": "accent" }, "Worker"], "messages": [{ "from": "Caller", "to": "API", "text": "send job" }, { "from": "API", "to": "API", "text": "save it" }, { "from": "API", "to": "Caller", "text": "accepted", "class": "ok" }, { "from": "API", "to": "Worker", "text": "wake", "cue": 2 }] },
  { "layout": "checks", "heading": "Verified", "checks": [{ "text": "Unit tests", "result": "pass", "value": "48 of 48" }, { "text": "Full disk", "result": "untested", "cue": 2 }] },
  { "layout": "layers", "heading": "Where it sits", "layers": [{ "label": "edge", "items": ["API"] }, { "label": "jobs", "items": [{ "text": "Queue", "note": "new", "class": "ok", "cue": 2 }, "Worker"] }] },
  { "layout": "board", "heading": "The queue at a glance", "grid": [3, 2], "panels": [
    { "id": "code", "at": [1, 1], "span": [2, 1], "label": "the change", "title": "api.ts", "diff": ["-await process(job);", "+await queue.save(job);"] },
    { "at": [3, 1], "label": "response", "value": "40 ms", "note": "was 900 ms", "class": "ok", "cue": 2 },
    { "id": "how", "at": [1, 2], "span": [2, 1], "label": "on failure", "items": ["Retries", "Keeps the job on disk"], "cue": 3 },
    { "at": [3, 2], "label": "checked", "checks": [{ "text": "Restart", "result": "pass" }, { "text": "Full disk", "result": "untested" }], "cue": 3 }] }
]
```

## Build your own: `board`

Place `panels` on a `grid` of [columns, rows]. Each has `at` [column, row], `span` [columns, rows], a `label`, a `class` and a `cue`, and holds one or more components, drawn top to bottom in this order:

| Component | Fields |
|---|---|
| big figure | `value` |
| statement, bullets, chips | `text`; `items` (up to 7); `tags` (up to 12) |
| bars | `bars`, with `unit`, `max`, as in `chart` |
| changed files, table, results | `files`; `head` and `rows`; `checks`, as in the templates |
| code, diff | `lines` or `diff`, with `title` for the bar |
| image | `src` |
| small print | `note` |

A fine grid gives uneven widths: on 12 columns, spans of 8 and 4 are two thirds and one third. Panels can't overlap. Give the most important one the most room. `links` draws arrows between panels by `id`: `{ "from", "to", "class", "cue" }`. Anything inside a panel can have its own `cue`.

A screenshot column: `{ "src": "screen.png", "callouts": [{ "text": "Save", "x": 0.8, "y": 0.2, "cue": 2 }] }`. Use only image files named in the brief.

Custom HTML is for a picture no component can draw, such as a state machine with loops or a drawing of a data structure, and for what the brief names (Mermaid, a prototype). At most two slides a video, because it is slow to write and nothing checks that it fits: `{ "html": "03.html" }`, 1920 by 960. Use the base classes and the color variables (`var(--accent)`, `var(--card)`, `var(--fg)`, `var(--line)`), never fixed colors, so it follows the theme. See SCENE.md, Slide HTML.
