---
name: prototype-this-shi
description: Fan out several radically different standalone HTML variants of a UI idea, one worker each, into one viewer with a switcher. Use for "prototype this", "show me a few options", or /prototype-this-shi.
disable-model-invocation: true
---

# Prototype This Shi

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/scripts/config.ts` or `<jjx>/scripts/prototype-index.ts` is missing, tell the user to reinstall with `--skill '*'` and stop.

Follow the `prototype` skill's UI branch (UI.md), with the changes below. If the question is about logic or state rather than what something looks like, use `prototype` itself and stop.

From the repo root, run `bun <jjx>/scripts/config.ts` for `prototype.workers` (N) and `roles.worker`. On exit 2, tell the user to run `/setup-jjx` and stop.

## Changes to the UI branch

- **Standalone pages, not a route.** Drop the sub-shapes, the `?variant=` param and the floating bottom bar. Each variant is one HTML file with its CSS and JS inline and no network, so it opens by double-click.
- **Workers build the variants, one each.** You write the creative brief and the switcher.
- **N is `prototype.workers`.** Drop "Default to 3 variants". More than 5 stops being radically different and starts being noise, so say so if N is higher.

## Process

### 1. State the question

Write the question in one line and pick a `<slug>` for it. Variants go in `.jjx/prototypes/<slug>/`. If that folder already exists, pick another slug.

### 2. Write the creative brief

- The question, the page's purpose, and the data it has access to.
- The project's look (styling system, real header, sidebar, density) so each variant is judged against the real surroundings. Put sample data in the brief.
- N directions, one per worker. Each must be structurally different: different layout, different information hierarchy, different primary affordance, not just different colours.
- Rules for every worker:
  - One file, `.jjx/prototypes/<slug>/v<k>.html`, written by that worker only. Standalone, as above.
  - `<title>` is the direction's short name. A comment at the top says it is a throwaway prototype and gives the one-line plan.
  - State in memory. Stub any mutation. Skip the polish: no tests, no error handling beyond what makes it runnable.
  - Don't bind the digit keys or the arrow keys: the switcher uses them.
  - Share no layout with the other variants.

### 3. Fan out

Start N workers in parallel on `roles.worker`, with the Models mapping in `<jjx>/SKILL.md`. Each prompt opens with the question, then the brief, that worker's direction, and its absolute output path (the repo root plus `.jjx/prototypes/<slug>/v<k>.html`), since a worker may not start in the repo root.

If two variants come out too similar, redo one with explicit "do not use a card grid" guidance. Redo any that is missing, blank, or broken.

### 4. Build the switcher

Run `bun <jjx>/scripts/prototype-index.ts .jjx/prototypes/<slug>`. It writes `index.html` beside the variants: tabs showing each variant's `<title>`, keys 1 to 9 and the left and right arrow keys to switch. Run it again after any redo.

Look at each variant before you hand it over: screenshot it with the repo's `verify` skill if it has one, else open it.

### 5. Hand it over

In T3, check `index.html` with `html_preview` (`path`: its absolute path), then show it with `html_render` (`path` the same, `title`, and `height` from the preview's `contentHeight`). Elsewhere, print its absolute path.

Surface the keys and each variant's name. The interesting feedback is usually "I want the header from B with the sidebar from C", which is the actual design they want.

**Reply:** the variants explored, tradeoffs, your recommendation, and the folder path. Say plainly that the prototype is throwaway. Don't commit it: `.jjx/` is gitignored. The real build goes through `/jjx`.
