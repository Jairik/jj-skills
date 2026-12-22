---
name: visualize-this-shi-lab
description: Separate copy of visualize-this-shi-youtube, renderer included, for trying new video styles and rendering ideas before they move to the main skill. Use for /visualize-this-shi-lab.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill. `<video>` is the `video` folder next to this file: this skill has its own copy of the renderer, so changes here never touch `visualize-this-shi-youtube`. Use `before` for a plan or brief and `after` for a diff and closing summary. Use **Fast paths** for checks and rerenders. Follow **Make the video** for new content.

The aim is to explain an information-dense change quickly: short narration over pictures that hold the real detail.

The user may also set a **length**, a **depth**, a **theme** and a **motion**.

| Option | Values (default first) | Effect |
| --- | --- | --- |
| length | `short`, `long` | `short`: four to six slides, ten at most. `long`: eight to sixteen, twenty-four at most, one section per step or component. |
| depth | `overview`, `deep` | `overview`: what changed and why, for anyone on the team. `deep`: also how it works, edge cases and trade-offs, for the people maintaining it. |
| theme | `video.theme` from the config (`slate` unless changed), or `slate`, `paper`, `forest`, `blueprint`, `neon`, `brutal` | The look. `slate` and `paper` are the professional ones, dark and light. A theme the user names wins for that video. |
| motion | `video.motion` from the config (`live` unless changed), or `live`, `spotlight`, `camera`, `map`, `reveal` | How it moves; put it in `script.json` as `"motion"`. `live`: code changes from old to new, messages travel, bars grow, the rest gets a spotlight. `spotlight`: all is on screen, what is said is lit. `camera`: the view moves in; best for boards. `map`: the view flies between slides. `reveal`: parts appear when said; best for a surprise or a build-up. |

In `live`, a `diff` shows the old code until the sentence whose note is on an added line, so its first sentence is about the old code and a later one about the new.

You write the script; a worker only draws it. The words are where a wrong or missing fact does harm, so never hand them off.

## Fast paths

**Check only.** For an existing MP4 with its build folder, run `bun <video>/check.ts <folder>` and inspect the contact sheet as below. Report failures or missing inputs. The check covers the rendered file against its manifest. If the script, visuals or assets changed, mention that the result only covers the earlier render. Leave the video untouched.

**Rerender, or change the voice, theme or motion.** For a folder that already has `script.json` and `visuals.json` (or an older `scene.json`), go straight to **Render and review**. Reuse the captures without dispatching a worker. For another theme or motion, change `"theme"` or `"motion"` in `script.json` first (or in `scene.json`); the slides are redrawn and the voice is kept.

**Keep a theme or motion.** When the user asks for one from now on, set `theme` or `motion` under `[video]` in `~/.config/jjx/config.toml`, or in the repo's config if they say this repo only. Change nothing else in the file.

## Make the video

1. From the repo root, run `bun <jjx>/scripts/config.ts` and `bun <video>/doctor.ts`. On config exit 2, follow the sibling `setup-jjx` skill and resume. Stop on a missing prerequisite. Use **`roles.worker`** and the Models mapping in `<jjx>/SKILL.md` for every worker, including its configured effort or `inherit`.
2. Write `script.json` as below, with `"theme"` set to the user's choice or the config's `video.theme`, and `"motion"` the same way from `video.motion`, in `.jjx/videos/<slug>/` of the primary checkout, `<folder>` from here on.
3. Start `bun <video>/script.ts <folder>` in the background. It checks the script in a moment, then voices it while the slides are drawn. Fix any error and start it again before the next step.
4. Send the worker: "Follow `<video>/VISUALS.md`. Scene folder: `<folder>`. `<video>` is …", with absolute paths, the image files that exist or are being captured, and nothing else. The script already holds the facts.
5. For an `after` UI change without usable captures, start a second worker **in parallel** on the same role. Agree on filenames and screen states up front, and put them in `show`. Give it only the capture task, worktree and absolute destinations inside `<folder>`. Use the repo's `verify` skill (fallback `run`) to capture the real screens. Never draw a guessed screen. If a screen could not be captured, say so on its slide and show the relevant diff.
6. When workers are unavailable, do their work inline. If the worker reports a sentence its facts don't support, fix the script, not the fact. Then follow **Render and review** yourself.

## Write the script

```json
{ "facts": { "F1": "Requests waited for the job to finish (api.ts called process(job)).", "F2": "The queue now saves the job and answers at once (enqueue(job)).", "F3": "Not tested: a full disk.", "F4": "14 files changed." },
  "skip": { "F4": "file count tells a viewer nothing" },
  "say": { "API": "A P I" },
  "slides": [
    { "facts": ["F1", "F2"], "show": "- process(job) / + enqueue(job)", "narration": "The API used to run the job while the caller waited. Now it queues the job and answers right away." },
    { "facts": ["F3"], "narration": "One case is untested: a full disk." } ] }
```

**Facts first.** Read the plan or diff, the closing summary and the test results, only as far as they are not already in context. List every fact a viewer could need: what changed, why, bugs fixed on the way, behavior at the edges, defaults and limits, numbers with their units and conditions, what is pending, and what was not checked. One claim per fact, numbers as digits. Mark a guess as a guess, or leave it out.

**Then the slides.** Give every fact a slide, or put it in `skip` with a reason. Skip what doesn't help the viewer at this depth, never what is awkward. When the facts don't fit the length, tell the user what was skipped. For a plan, show what each step changes and what is undecided.

**Show it working.** For logic that is hard to follow, give one real example, and its values step by step: the input, what each important line makes of it, the result. Get them by running the code, never by working them out. Put the code and the values in `show`, and the values in a fact; the worker draws them beside the lines. Give each slide a `part`, the section it is in, one word: such as Problem, Cause, Fix, Result.

**Then check it.** Reread each sentence against the facts it names. Cut every word they don't state: a cause, a "so", a "much", an "always". Keep the condition with its number.

- Start with the takeaway. One point per slide, one to three sentences each, with sentences of up to 35 words. Most should be under 20; use the room when a cause and its effect belong together, not to add a second point. Each later sentence adds something the picture can show.
- Write for the ear; a local text-to-speech model reads it literally. Say what a symbol means: no file paths, punctuation-heavy identifiers, version strings, URLs or code. Those go in `show`: quote the diff lines, file names with their line counts, and test results the picture needs, copied exactly. The worker sees nothing else. Write numbers as words when the digits are ambiguous.
- For every acronym, product name or term not pronounced as spelled, add it to `say`: `"SQL":"sequel"`, `"kubectl":"cube control"`, `"OAuth":"oh auth"`. Spell letter-by-letter acronyms with spaces. Captions keep the written word.
- Set `voice` only when the user named one. The default is `Preston`, a Phonon voice; Kokoro takes over when Phonon is not set up. If it did, say so in the reply.

For `before`, a plan's Mermaid diagrams or prototype HTML from `.jjx/prototypes/<slug>/` can be shown as they are. Name them in `show`, and point the worker at `SCENE.md`, Slide HTML.

## Render and review

Run `bun <video>/render.ts <folder> && bun <video>/check.ts <folder>`, once voicing has finished. The manifest records the voice.

Inspect `<folder>/build/check/contact.png` once. It shows every slide's final reveal. Check what each picture claims against the facts first: arrow directions, numbers, which side is before, and that each note is about the line it points at. Then readability and clipping. Inspect all cue frames of any failing or unclear slide. Correct problems, render and check again in the same folder.

Reply with the embedded `.jjx/videos/<slug>.mp4`, the check's last line, and one line naming the layout of each slide, such as "1 title · 2 diff · 3 board (own)", the theme and the motion, so the user can ask for a different one. Add what you skipped, if anything. Report a render failure in one line.
