// The video, encoded in pieces at once and joined without re-encoding: one piece per clip body and one per
// transition. A hold is one picture, so each caption is drawn once and the finished frame repeated.
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { gpuEncoder } from "./acceleration.ts";
import { type Cue, FADE, FPS, HEIGHT, type SlidePlan, WIDTH } from "./scene.ts";
import { put } from "./voice.ts";

export interface Clip {
  uid: string; // names its captions, <uid>.ass
  frames: string; // folder of captured frames, relative to build/
  count: number; // how many; the last one is the still
  plan: SlidePlan;
  cues: Cue[]; // seconds from the clip's start
  transition: string; // into this clip, when it has a lead
  flight?: string; // or a folder of frames that lead into it
}
interface Piece { inputs: string[]; graph: string; frames: number }

// The slide with the caption strip under it.
const box = (strip: string) => `format=yuv444p,pad=${WIDTH}:${HEIGHT}:0:0:color=${strip.replace("#", "0x")}`;
const f4 = (n: number) => String(n).padStart(4, "0");
const all = (c: Clip) => ["-framerate", String(FPS), "-i", `${c.frames}/%04d.png`];
const one = (c: Clip, n: number) => ["-framerate", String(FPS), "-i", `${c.frames}/${f4(n)}.png`];
// One captioned picture: the frame is shown to libass at a time when that caption is up.
const captioned = (BOX: string, c: Clip, cue: Cue) =>
  `${BOX},setpts=${((cue.start + cue.end) / 2).toFixed(3)}/TB,subtitles=${c.uid}.ass,format=yuv420p,setpts=PTS-STARTPTS`;
// No fps filter here: it drops the last frame of a joined piece, and the voice would drift.
const repeat = (n: number) => `tpad=stop_mode=clone:stop=${n},settb=AVTB`;

export function pieces(clips: Clip[], strip: string): Piece[] {
  const BOX = box(strip);
  const fade = Math.round(FADE * FPS);
  return clips.flatMap((c, n) => {
    const { lead, anim, hold, tail } = c.plan;
    const out: Piece[] = [];
    // A silent slide's subtitle is up for the whole clip; a voiced slide's follow the voice.
    const always = c.cues[0].start === 0;
    if (lead && c.flight) {
      const p = clips[n - 1];
      const last = p.cues[p.cues.length - 1];
      out.push({ inputs: ["-framerate", String(FPS), "-i", `${c.flight}/%04d.png`], graph: `[0:v]${BOX},setpts=PTS+${((last.start + last.end) / 2).toFixed(3)}/TB,subtitles=${p.uid}.ass,format=yuv420p,setpts=PTS-STARTPTS,${repeat(lead)}[v]`, frames: lead });
    } else if (lead) {
      const p = clips[n - 1];
      out.push({
        inputs: [...one(p, p.count - 1), ...one(c, 0)],
        graph: `[0:v]${captioned(BOX, p, p.cues[p.cues.length - 1])},${repeat(fade)},fps=${FPS}[a];` +
          `[1:v]${always ? captioned(BOX, c, c.cues[0]) : `${BOX},format=yuv420p`},${repeat(fade)},fps=${FPS}[b];[a][b]xfade=transition=${c.transition}:duration=${FADE}:offset=0[v]`,
        frames: lead,
      });
    }
    const length = anim + hold; // the tail is part of the next transition
    if (always) {
      out.push({ inputs: all(c), graph: `[0:v]${BOX},subtitles=${c.uid}.ass,format=yuv420p,${repeat(hold - 1)}[v]`, frames: length });
      return out;
    }
    // Captions change while the picture still moves, so they are drawn on every frame, at the clip's own time.
    out.push({
      inputs: all(c),
      graph: `[0:v]${BOX},${repeat(hold - 1)},setpts=PTS+${(lead / FPS).toFixed(4)}/TB,subtitles=${c.uid}.ass,format=yuv420p,setpts=PTS-STARTPTS[v]`,
      frames: length,
    });
    return out;
  });
}

// Runs every piece, `n` at a time. False when one fails, after the running ones finish.
async function encodeAll(build: string, list: Piece[], codec: string[], n: number) {
  let next = 0;
  let failed = "";
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (!failed && next < list.length) {
      const i = next++;
      const { inputs, graph, frames } = list[i];
      const p = Bun.spawn(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", ...inputs, "-filter_complex", graph, "-map", "[v]", "-frames:v", String(frames),
        "-c:v", ...codec, "-pix_fmt", "yuv420p", "-r", String(FPS), "-video_track_timescale", "15360", `part-${f4(i)}.mp4`], { cwd: build, stdout: "ignore", stderr: "pipe" });
      const log = await new Response(p.stderr).text();
      if (await p.exited !== 0) failed ||= log || "ffmpeg failed";
    }
  }));
  if (failed) console.warn(failed.trim());
  return !failed;
}

// Encodes and joins the pieces, with `audio` (a WAV in build/) if there is one. Returns the encoder used.
export async function encode(build: string, clips: Clip[], audio: string | undefined, total: number, out: string, strip: string) {
  const list = pieces(clips, strip);
  let used = "h264_nvenc";
  // Consumer NVIDIA cards allow only a few encoding sessions at once.
  if (!gpuEncoder() || !(await encodeAll(build, list, ["h264_nvenc", "-preset", "p3", "-cq", "20", "-b:v", "0"], 3))) {
    if (gpuEncoder()) console.warn("NVENC failed, retrying with libx264");
    used = "libx264";
    const n = Math.max(1, Math.floor(availableParallelism() / 3));
    // B-frames leave timestamp gaps where pieces join.
    if (!(await encodeAll(build, list, ["libx264", "-preset", "veryfast", "-crf", "20", "-bf", "0", "-threads", "3"], n))) throw new Error("ffmpeg failed");
  }
  put(join(build, "parts.txt"), list.map((_, i) => `file 'part-${f4(i)}.mp4'\n`).join(""));
  const join_ = Bun.spawnSync(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-i", "parts.txt", ...(audio ? ["-i", audio] : []),
    "-map", "0:v", ...(audio ? ["-map", "1:a", "-c:a", "aac", "-b:a", "160k"] : []), "-c:v", "copy", "-t", String(total), "-movflags", "+faststart", out],
  { cwd: build, stdout: "inherit", stderr: "inherit" });
  if (join_.exitCode !== 0) throw new Error("ffmpeg could not join the video");
  return used;
}
