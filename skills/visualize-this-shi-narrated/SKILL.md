---
name: visualize-this-shi-narrated
description: Make a short narrated video of captioned slides that explains a change, before (from a plan or brief) or after (from the diff and closing summary). Experimental. Use for /visualize-this-shi-narrated.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/scripts/video/tts.py` or `<jjx>/../visualize-this-shi-ketchup/SKILL.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

Follow `<jjx>/../visualize-this-shi-ketchup/SKILL.md` up to `## Make the video`.

## Make the video

Follow `<jjx>/../visualize-this-shi-ketchup/SKILL.md` from `## Make the video`, with these changes:

- **Narration replaces the subtitle.** Give each slide `narration` instead of `subtitle`: one to three short sentences, each at most 20 words, that say its point the way you would tell the user, from only what that slide shows. Say what the picture means rather than read out its labels.
- **Captions match the narration.** The renderer shows it one sentence at a time, in the strip below the slide.
- **The video has sound.** In `### Render`, "Render one silent landscape mp4" becomes "Render one narrated landscape mp4".
- **Holds follow the narration.** The renderer voices it with local Kokoro TTS and holds each slide until its narration ends. `check.ts` also checks that each slide's voice is heard and plays inside its hold.
