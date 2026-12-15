---
name: visualize-this-shi-youtube
description: Make a short narrated, captioned YouTube-explainer-style video of a change, with motion and screenshots, before (from a plan or brief) or after (from the diff and closing summary). Experimental. Use for /visualize-this-shi-youtube.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill. `<video>` is `<jjx>/scripts/video`. Use `before` for a plan or brief and `after` for a diff and closing summary. Use **Fast paths** for checks and rerenders. Follow **Hand off** for new content.

The user may also set a **length** and a **depth**. Pass both to the scene worker.

| Option | Values (default first) | Effect |
| --- | --- | --- |
| length | `short`, `long` | `short`: four to six slides, ten at most. `long`: eight to sixteen, twenty-four at most, one section per step or component. |
| depth | `overview`, `deep` | `overview`: what changed and why, for anyone on the team. `deep`: also how it works, edge cases and trade-offs, for the people maintaining it. |

## Fast paths

**Check only.** For an existing MP4 with its build folder, run `bun <video>/check.ts <folder>` and inspect the contact sheet as below. Report failures or missing inputs. The check covers the rendered file against its manifest. If the scene or assets changed, mention that the result only covers the earlier render. Leave the video untouched.

**Rerender or change the voice.** For a supplied or existing `scene.json` with its assets, go straight to **Render and review** in the same folder. Reuse the scene and captures without dispatching a worker.

## Hand off

1. From the repo root, run `bun <jjx>/scripts/config.ts` and `bun <video>/doctor.ts --skill youtube`. On config exit 2, follow the sibling `setup-jjx` skill and resume. Stop on a missing prerequisite. Use **`roles.worker`** and the Models mapping in `<jjx>/SKILL.md` for every worker, including its configured effort or `inherit`.
2. In the primary checkout, use `.jjx/videos/<slug>/` as `<folder>`. Write a short `context.md` with the mode, length, depth, absolute worktree and input paths or diff base, takeaway, verified facts, small relevant snippets, and asset filenames. Include what is pending or unverified. Reuse the closing summary, test results and captures already in context. Read only what is missing.
3. Send the scene worker those facts and the **Write the scene** section below directly, with the absolute output path. Ask for one write to `<folder>/scene.json` and the path back. No nested delegation, repo survey, rendering or checks. Supply `<video>/SCENE.md` as a reference only for layouts beyond the examples.
4. For an `after` UI change without usable captures, start a second worker **in parallel** on the same role. Agree on filenames and screen states up front. Give it only the capture task, worktree and absolute destinations inside `<folder>`. Use the repo's `verify` skill (fallback `run`) to capture the real screens. Never draw a guessed screen. When workers are unavailable, do their work inline.
5. Wait for the required assets and scene. Reconcile the captions and callouts with the actual captures. If a screen could not be captured, say so on its slide and show the relevant diff. Then follow **Render and review** yourself.

## Write the scene

Write a narrated YouTube explainer as `{"slides":[...]}`. Size it to the given length and depth: `short` aims for four to six slides, ten at most; `long` for eight to sixteen, twenty-four at most. Use fewer when sufficient. One point per slide. `deep` adds how it works, edge cases and trade-offs; `overview` leaves them out. Use only the supplied facts. Show the change, any bug fixed along the way, and what remains unchecked. For a plan, show what each step changes and what is undecided.

Use one to three natural sentences per slide, at most 20 words each. Explain what the picture means. A sentence gets its own caption automatically. Reveal each later element with `"cue":2` or `3` when that sentence starts. Each reveal must visibly change the picture. Keep labels short, colors consistent and transitions purposeful. Avoid lists of disconnected boxes. Omit `voice` unless the user asked for one.

Write narration for the ear; a local text-to-speech model reads it literally. Say what a symbol means instead of reading it: no file paths, punctuation-heavy identifiers, version strings, URLs or code. Write numbers and units as words when the digits are ambiguous. For every acronym, product name or term not pronounced as spelled, add a top-level `"say"` map from the written word to a phonetic spelling, e.g. `"say":{"AWS":"A W S","SQL":"sequel","kubectl":"cube control","JSON":"jason","OAuth":"oh auth","nginx":"engine x"}`. Captions keep the written word. Spell letter-by-letter acronyms with spaces.

Adapt these built-in animated templates. Replace all sample content. Use a second column with `"src":"screen.png","callouts":[{"text":"Save","x":0.8,"y":0.2,"cue":2}]` for a screenshot, with coordinates from 0 to 1. Use real code or diff lines when there is no screen.

```jsonc
// Example scene with a transition and a reveal tied to each second sentence.
{"slides":[
  {"layout":"flow","narration":"A request used to wait. Now the queue accepts it right away.",
   "nodes":[{"text":"Request","at":[1,1],"class":"pop"},{"text":"Queue","at":[2,1],"class":"accent new","cue":2}],
   "edges":[{"from":"Request","to":"Queue","class":"draw","cue":2}]},
  {"layout":"columns","transition":"slideleft","narration":"The caller used to process the job. Now it hands the work off.",
   "arrow":true,"columns":[{"title":"Before","lines":[{"text":"process(job)","class":"del"}]},
   {"title":"After","lines":[{"text":"enqueue(job)","class":"add"}],"class":"new","cue":2}]}
]}
```

For `before`, use the plan's Mermaid diagrams or prototype HTML from `.jjx/prototypes/<slug>/` when available, following `SCENE.md`. Prefer built-in layouts otherwise. Custom HTML uses `data-cue` and must load only local files inside the scene folder.

## Render and review

Run `bun <video>/render.ts <folder> --random-voice && bun <video>/check.ts <folder>`. If the user names a voice, replace `--random-voice` with `--voice <id>` for that render. A top-level `voice` in the scene overrides random selection. Otherwise the renderer picks one of `am_onyx`, `am_adam`, `am_liam`, `af_heart`, `am_santa`, or `bm_george` and saves it in `build/voice.txt` for revisions. The manifest records the actual voice.

Inspect `<folder>/build/check/contact.png` once for readability, clipping, and caption placement. It shows every slide's final reveal. Inspect all cue frames of any failing or unclear slide. Correct problems, render and check again in the same folder to reuse narration.

Reply with the embedded `.jjx/videos/<slug>.mp4` and the check's last line. Report a render failure in one line.
