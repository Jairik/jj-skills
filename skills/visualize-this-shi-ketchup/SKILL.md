---
name: visualize-this-shi-ketchup
description: Make a short silent video of subtitled slides that explains a change, before (from a plan or brief) or after (from the diff and closing summary). Experimental. Use for /visualize-this-shi-ketchup.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/SKILL.md`, `<jjx>/scripts/config.ts`, `<jjx>/scripts/video/render.ts`, `<jjx>/scripts/video/check.ts`, `<jjx>/scripts/video/doctor.ts`, or `<jjx>/scripts/video/SCENE.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

Argument: `before` (input: a plan or `.jjx/briefs/<slug>.md`) or `after` (input: the diff and the closing summary).

## Hand off

1. Write a short context note to `.jjx/videos/<slug>/context.md` in the primary checkout: the argument, and as absolute paths `<jjx>`, the worktree the work is in, and the input (the plan or brief, or the diff base). Point to files; don't paste them. A closing summary that lives only in chat, as L0 and L1 summaries do, goes in the note in full.
2. Run `bun <jjx>/scripts/config.ts` for `roles.worker`. On exit 2, follow the sibling `setup-jjx` skill first, then resume.
3. Spawn one worker subagent on `roles.worker`, with the Models mapping in `<jjx>/SKILL.md`: "Follow `<absolute path of the invoked skill's SKILL.md>` from `## Make the video`. Context note: `<absolute path of the note>`." Where subagents aren't available, do it inline.
4. Wait for the worker's video path and check line. Reply with the embedded video (`.jjx/videos/<slug>.mp4`) and the check's last line. If the render fails, say so in one line.

## Make the video

Read the context note, which gives `<jjx>`, and its inputs. Run `bun <jjx>/scripts/video/doctor.ts --skill <name>`, where `<name>` is the invoked skill's name after `visualize-this-shi-` (`ketchup`, `narrated`, or `youtube`), and stop on any `missing` line. Build the scene in the note's folder per `<jjx>/scripts/video/SCENE.md`.

### Slides

Use the screenshots, recordings, diffs, and data the work produced, not the summary's prose about them. For `before`, draw the plan. Before you draw, write the one sentence the user should leave with and one line per slide. Drop each slide that does not change what the user knows. Use at most 10 slides, and fewer is better. Neither note goes in the video.

Each slide makes one point. Build the slides on one picture and change it from slide to slide, rather than cut to an unrelated one. A color or shape means the same thing on every slide. Show the work in pictures, such as how a system works, a PR stack with each PR's state, a before and after of a fix, or options side by side. Point at what changed with arrows, highlights, and motion. A slide is never a bullet list, a status list, a table, or boxes with nothing connecting them.

Keep text to the minimum. Put each label on the thing it names, in plain words a person would say, not tags like "Tests: pass". Never caption what a picture shows, and never give a fact twice across slides.

For `after`, show what came of each thing the user asked for, and whether it is done, still running, failed, or not checked. Never show something done that still waits on the user. Show any bug found and fixed on the way. If a visible change has no screenshot, say so on its slide and name what changed on screen. For `before`, show what each step of the plan changes, and mark what is still undecided. Draw only from facts you have. Never invent a number, and never draw a screen you did not capture.

### Subtitles

Give each slide one short subtitle line, about ten words, that says its point the way you would tell the user, from only what that slide shows. Say what the picture means rather than read out its labels. The renderer puts it in a strip below the slide, the same height on every slide and empty except for the subtitle, so it never covers the slide.

### Render

Render one silent landscape mp4 with motion between slides. Every frame is the slide itself, edge to edge, above its subtitle strip. Render with `bun <jjx>/scripts/video/render.ts <folder>`. It makes the frames from the slides, never by recording a screen, burns each subtitle into its slide's frames so it stays on screen for the slide's whole hold, and holds each slide long enough to read the words it adds, at least one second for each three words. The hold is the time a slide is fully on screen, not counting the motion into or out of it. A slide adds its subtitle and each word that was not on the slide before it, including a label it changes. The first slide adds all its words. Words inside a screenshot do not count.

Before you hand back the video, check the rendered file with `bun <jjx>/scripts/video/check.ts <folder>`. It measures each hold by matching the file's frames to the slide, not with a still-frame detector, and counts the words each slide adds against it. Look at one frame from each slide at chat size (`<folder>/build/check/`), and check that its subtitle is readable and covers nothing. Fix any slide that fails or that you cannot read, render again, and check again. Return the video path and the check's last line.
