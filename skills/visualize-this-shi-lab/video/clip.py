"""Writes one narration clip, for tts.py (Kokoro) and phonon.py."""
import json
import os
import wave
from pathlib import Path

import numpy as np


def write_clip(out: str, samples: np.ndarray, rate: int, cues: list[dict]) -> None:
    pcm = (np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes()
    # Written aside, then renamed: a render that starts early never reads half a clip.
    part = f"{out}.{os.getpid()}.part"
    with wave.open(part, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm)
    os.replace(part, out)
    Path(part).write_text(json.dumps({"duration": len(samples) / rate, "cues": cues}))
    os.replace(part, out + ".json")
