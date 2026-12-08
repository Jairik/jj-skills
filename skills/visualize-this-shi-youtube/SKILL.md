---
name: visualize-this-shi-youtube
description: Make a short narrated, captioned YouTube-explainer-style video of a change, with motion and screenshots, before (from a plan or brief) or after (from the diff and closing summary). Experimental. Use for /visualize-this-shi-youtube.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/../visualize-this-shi-narrated/SKILL.md` or `<jjx>/../visualize-this-shi-ketchup/SKILL.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

Follow `<jjx>/../visualize-this-shi-ketchup/SKILL.md` up to `## Make the video`.

## Make the video

Follow `<jjx>/../visualize-this-shi-narrated/SKILL.md` from `## Make the video`, in the style of a YouTube explainer. It needn't be polished. Changes:

- **Show each part as it is said.** Give each element that a later sentence is about a `cue` or `data-cue` (SCENE.md), so it appears as that sentence starts. Move what changed into place (`new`, `pop`, `zoom`, `draw`), and pick transitions that follow the story, such as `slideleft` to move on or `zoomin` to go deeper.
- **Each slide may be its own picture.** Drop "Build the slides on one picture and change it from slide to slide, rather than cut to an unrelated one."
- **Screenshots where possible**, zoomed or with a callout on the part that changed.
  - `after`: drive the app through the repo's `verify` skill (fallback `run`) and capture the changed screens. Where there is no screen to capture, show styled code or diff snippets (`code`, `add`, `del`).
  - `before`: use Mermaid diagrams and the prototype HTML (`.jjx/prototypes/<slug>/`), as SCENE.md shows.
- **Look at one frame from each slide**: its last in `<folder>/build/check/` (highest `.N`, every cue shown), plus every frame of a slide the check fails.
