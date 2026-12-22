# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["kokoro-onnx>=0.6.1,<0.7"]
# ///
"""Local Kokoro narration for render.ts. Run with `uv run --script tts.py <job.json>`.

job.json: {"voice": "af_heart", "lang": "en-us", "speed": 1.0, "items": [{"out": "/abs/s01.wav", "sentences": ["..."], "spoken": ["..."]}]}
`spoken` (optional) is what Kokoro reads for each sentence; cues keep the written `sentences` text.
Writes each item's wav (mono PCM16) plus `<out>.json` = {"duration": s, "cues": [{"start", "end", "text", "words"}]}; `words` is when each spoken word starts.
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
import onnxruntime as rt  # noqa: E402
from kokoro_onnx import Kokoro  # noqa: E402


def field(no: int, body: bytes) -> bytes:
    n, size = len(body), b""
    while n > 127:
        size, n = size + bytes([n & 127 | 128]), n >> 7
    return bytes([no << 3 | 2]) + size + bytes([n]) + body


# The model works out how long each phoneme lasts but doesn't report it. Protobuf messages merge when joined, so
# these bytes add one node and one output, "duration", which kokoro-onnx turns into timings. The sound is unchanged.
NODE = field(1, b"/encoder/Clip_output_0") + field(2, b"duration") + field(3, b"jjx_duration") + field(4, b"Identity")
OUTPUT = field(1, b"duration") + field(2, field(1, b"\x08\x01"))
DURATIONS = field(7, field(1, NODE) + field(12, OUTPUT))

job = json.loads(Path(sys.argv[1]).read_text())
voice = job.get("voice", "af_heart")
lang = job.get("lang", "en-us")  # render.ts picks en-gb for British voices
wanted = os.environ.get("ONNX_PROVIDER", "CPUExecutionProvider")
session = rt.InferenceSession(model.read_bytes() + DURATIONS, providers=list(dict.fromkeys([wanted, "CPUExecutionProvider"])))
session._model_path = str(model)  # from_session checks the file it came from
kokoro = Kokoro.from_session(session, str(voices))


def word_starts(said: str, timed: list) -> list[float]:
    """When each word of `said` starts. espeak can join small words ("of the"), so each one is found by how many
    spoken words the text before it makes."""
    starts, fresh = [], True
    for t in timed:
        if t.phoneme.isspace():
            fresh = True
        elif fresh:
            starts.append(t.start)
            fresh = False
    words = said.split()
    before = [len(kokoro.tokenizer.phonemize(" ".join(words[:i]), lang).split()) if i else 0 for i in range(len(words))]
    return [round(starts[min(n, len(starts) - 1)], 3) for n in before]


# Report the provider ONNX actually selected, including any automatic CPU fallback.
print("Kokoro:", kokoro.sess.get_providers()[0], flush=True)
for item in job["items"]:
    parts, cues, t, rate = [], [], 0.0, 24000
    for text, said in zip(item["sentences"], item.get("spoken") or item["sentences"]):
        samples, rate, timed = kokoro.create_timed(said, voice=voice, speed=job.get("speed", 1.0), lang=lang, sentence_pause=0, clause_pause=0)
        # Kokoro ends each sentence with about half a second of silence; GAP and render.ts set the pauses instead.
        loud = np.flatnonzero(np.abs(samples) > 0.01)
        if len(loud):
            samples = samples[: loud[-1] + int(TAIL * rate)]
        if parts:
            parts.append(np.zeros(int(GAP * rate), dtype=np.float32))
            t += GAP
        cues.append({"start": t, "end": t + len(samples) / rate, "text": text, "words": word_starts(said, timed)})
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
