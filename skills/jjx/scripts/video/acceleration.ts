// GPU setup is optional. Keep the CPU runtime and its library search path independent.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const gpu = process.env.JJX_VIDEO_GPU !== "0";
const venv = join(homedir(), ".cache/jjx/kokoro-cuda");
const python = join(venv, "bin/python");

// Start one process for all missing clips so Kokoro loads only once per render.
export async function synthesize(job: string) {
  const args = [join(import.meta.dir, "tts.py"), job];
  if (gpu && existsSync(python)) {
    const libs = join(venv, "lib/python3.12/site-packages/nvidia");
    const paths = [join(libs, "cudnn/lib"), join(libs, "cu13/lib"), process.env.LD_LIBRARY_PATH];
    const env = { ...process.env, LD_LIBRARY_PATH: paths.filter(Boolean).join(":"), ONNX_PROVIDER: "CUDAExecutionProvider" };
    try {
      const child = Bun.spawn([python, ...args], { env, stdout: "inherit", stderr: "inherit" });
      if (await child.exited === 0) return;
    } catch (error) {
      console.warn(error);
    }
    console.warn("CUDA narration failed, retrying on CPU");
  }
  const uv = Bun.which("uv");
  if (!uv) throw new Error("narration needs uv: see PREREQUISITES.md");
  const child = Bun.spawn([uv, "run", "--quiet", "--script", ...args], {
    env: { ...process.env, ONNX_PROVIDER: "CPUExecutionProvider" }, stdout: "inherit", stderr: "inherit",
  });
  if (await child.exited !== 0) throw new Error("narration failed (tts.py)");
}

// A driver can be installed even when the device or an encoding session is unavailable.
export function encode(build: string, args: string[], out: string) {
  const run = (codec: string[]) => Bun.spawnSync([
    "ffmpeg", ...args, "-c:v", ...codec, "-pix_fmt", "yuv420p", "-movflags", "+faststart", out,
  ], { cwd: build, stdout: "inherit", stderr: "inherit" }).exitCode === 0;
  if (gpu && (existsSync("/dev/nvidia0") || Bun.which("nvidia-smi"))) {
    if (run(["h264_nvenc", "-preset", "p3", "-cq", "20", "-b:v", "0"])) return "h264_nvenc";
    console.warn("NVENC failed, retrying with libx264");
  }
  if (!run(["libx264", "-preset", "medium", "-crf", "20"])) throw new Error("ffmpeg failed");
  return "libx264";
}
