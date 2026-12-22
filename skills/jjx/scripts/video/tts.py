# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["kokoro-onnx>=0.4,<0.7"]
# ///
"""Local Kokoro narration for render.ts. Run with `uv run --script tts.py <job.json>`.

job.json: {"voice": "af_heart", "lang": "en-us", "speed": 1.0, "items": [{"out": "/abs/s01.wav", "sentences": ["..."], "spoken": ["..."]}]}
`spoken` (optional) is what Kokoro reads for each sentence; cues keep the written `sentences` text.
Writes each item's wav (mono PCM16) plus `<out>.json` = {"duration": s, "cues": [{"start", "end", "text"}]}.
Model files live in $JJX_KOKORO_DIR (default ~/.cache/jjx/kokoro); see PREREQUISITES.md.
"""
import hashlib
import json
import os
import sys
import wave
from pathlib import Path

GAP = 0.25  # seconds of silence between sentences
TAIL = 0.08  # kept after the last sound of a sentence, so it can fade

model_dir = Path(os.environ.get("JJX_KOKORO_DIR") or Path.home() / ".cache/jjx/kokoro")
model, voices = model_dir / "kokoro-v1.0.onnx", model_dir / "voices-v1.0.bin"
if not (model.exists() and voices.exists()):
    sys.exit(f"missing Kokoro model files in {model_dir}: see PREREQUISITES.md")
# The model-files-v1.0 release; PREREQUISITES.md checks the same sums.
SHA256 = {
    model: "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5",
    voices: "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}
for path, want in SHA256.items():
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != want:
            sys.exit(f"{path} does not match its SHA-256; download it again: see PREREQUISITES.md")

import numpy as np  # noqa: E402  (after the cheap missing-model check)
from kokoro_onnx import Kokoro  # noqa: E402

job = json.loads(Path(sys.argv[1]).read_text())
kokoro = Kokoro(str(model), str(voices))
# Report the provider ONNX actually selected, including any automatic CPU fallback.
print("Kokoro:", kokoro.sess.get_providers()[0], flush=True)
voice = job.get("voice", "af_heart")
lang = job.get("lang", "en-us")  # render.ts picks en-gb for British voices
for item in job["items"]:
    parts, cues, t, rate = [], [], 0.0, 24000
    for text, said in zip(item["sentences"], item.get("spoken") or item["sentences"]):
        samples, rate = kokoro.create(said, voice=voice, speed=job.get("speed", 1.0), lang=lang)
        # Kokoro ends each sentence with about half a second of silence; GAP and render.ts set the pauses instead.
        loud = np.flatnonzero(np.abs(samples) > 0.01)
        if len(loud):
            samples = samples[: loud[-1] + int(TAIL * rate)]
        if parts:
            parts.append(np.zeros(int(GAP * rate), dtype=np.float32))
            t += GAP
        cues.append({"start": t, "end": t + len(samples) / rate, "text": text})
        parts.append(samples)
        t += len(samples) / rate
    pcm = (np.clip(np.concatenate(parts), -1, 1) * 32767).astype("<i2").tobytes()
    # Written aside, then renamed: a render that starts early never reads half a clip.
    part = f'{item["out"]}.{os.getpid()}.part'
    with wave.open(part, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm)
    os.replace(part, item["out"])
    Path(part).write_text(json.dumps({"duration": t, "cues": cues}))
    os.replace(part, item["out"] + ".json")
