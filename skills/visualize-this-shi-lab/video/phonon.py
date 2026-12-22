# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["ptts==0.10.0", "onnxruntime>=1.20,<2", "numpy>=2,<3", "num2words>=0.5.14,<0.6"]
# ///
"""Local Phonon narration, the lab's default voice. Kokoro (tts.py) takes over when this fails.

`uv run --script phonon.py --setup` downloads the models once, about 170 MB. After that nothing uses the network.
`uv run --script phonon.py <job.json>` reads and writes the same files as tts.py. Phonon has no speed setting, so `speed` is ignored.
Exit 3 means the voice doesn't exist. Model files live in $JJX_PHONON_DIR (default ~/.cache/jjx/phonon).
"""
import hashlib
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

TAIL = 0.08  # kept after the last sound of a sentence, so it can fade
LEAD = 0.05  # kept before the first

home = Path(os.environ.get("JJX_PHONON_DIR") or Path.home() / ".cache/jjx/phonon")
MODEL = "gradium/phonon-31m-en/resolve/a924866d9e6e2ad91fc3c797d3ef28587f021026"
VOICES = "gradium/phonon-voices/resolve/48cc4f312168a83651a71485b58640f09ad4bc36"
# Phonon gives no word timings. This speech recognizer (wav2vec2, quantized) finds the known words in the sound.
ALIGN = "Xenova/wav2vec2-base-960h/resolve/a19f851b3d42865797e410752b4c570c871e4825"
FILES = {
    "config.json": (MODEL, "config.json", "b5d0f88353638370d94035b7d73d7d6577c0554d78f8d7ecfd40490aae39ae85"),
    "model.q8.gguf": (MODEL, "model.q8.gguf", "a7d9aad2cd6dc66473f24a08bc6d2939030ef4d751ef82349361fbef3272dbae"),
    "tokenizer.json": (MODEL, "tokenizer.json", "691a00068fa7b989f2f3e5ae5daa2d1a5bb319f2d5360deafcfb19a8bb6e7936"),
    "voices.jsonl": (VOICES, "voices.jsonl", "50a7de1a03d86e95fa6c490e8dda15dd74e764d3ec3f851253fa806cf2a9c5c6"),
    "align.onnx": (ALIGN, "onnx/model_quantized.onnx", "cd5040c147381580ed73258143dd8e0c28e800a09e74ee42ee2b3e8cb4d760a3"),
}


def matches(path: Path, want: str) -> bool:
    if not path.is_file():
        return False
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest() == want


def fetch(url: str, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")
    urllib.request.urlretrieve(f"https://huggingface.co/{url}", part)
    part.replace(path)


def english() -> list[dict]:
    rows = [json.loads(line) for line in (home / "voices.jsonl").read_text().splitlines() if line.strip()]
    return [r for r in rows if r["language"] == "en"]


if sys.argv[1:] == ["--setup"]:
    for name, (repo, path, want) in FILES.items():
        if not matches(home / name, want):
            print("downloading", name, flush=True)
            fetch(f"{repo}/{path}", home / name)
            if not matches(home / name, want):
                (home / name).unlink()
                sys.exit(f"{name} does not match its SHA-256; nothing was kept")
    for v in english():
        if not (home / v["filename"]).is_file():
            fetch(f"{VOICES}/{v['filename']}", home / v["filename"])
    print(f"Phonon is ready in {home}. Voices: {', '.join(v['name'] for v in english())}")
    sys.exit()

for name, (_, _, want) in FILES.items():
    if not matches(home / name, want):
        sys.exit(f"{home / name} is missing or does not match its SHA-256; run phonon.py --setup")

job = json.loads(Path(sys.argv[1]).read_text())
voice = job["voice"]
names = [v["name"] for v in english()]
if voice not in names:
    print(f"no Phonon voice called {voice}; there are: {', '.join(names)}", file=sys.stderr)
    sys.exit(3)

import numpy as np  # noqa: E402  (after the cheap checks)
import onnxruntime as rt  # noqa: E402
import ptts  # noqa: E402
from num2words import num2words  # noqa: E402

sys.dont_write_bytecode = True  # no __pycache__ in the skill's folder
from clip import write_clip  # noqa: E402

# By default both use every core. With 12 on a busy machine, that took twice as long as 4 and four times the CPU.
THREADS = min(4, os.cpu_count() or 1)
ptts.set_num_threads(THREADS)
tts = ptts.TTS(str(home), lang="en", quant="q8", voice_catalog=str(home))
options = rt.SessionOptions()
options.intra_op_num_threads = THREADS
aligner = rt.InferenceSession(str(home / "align.onnx"), options, providers=["CPUExecutionProvider"])
TOKENS = {c: i for i, c in enumerate("<pad> <s> </s> <unk> | E T A O N I H S R D L U M W C F G Y P B V K ' X J Q Z".split())}
BLANK, SPACE = TOKENS["<pad>"], TOKENS["|"]


def letters(word: str) -> str:
    """A written word as the aligner hears it: "46%" is FORTYSIXPERCENT."""
    said = ptts.normalize(word, lang="en").replace("%", " percent").replace(",", "")
    said = re.sub(r"\d+", lambda m: f" {num2words(int(m[0]))} ", said)
    return re.sub(r"[^A-Z']", "", said.upper())


def word_starts(said: str, samples: np.ndarray, rate: int) -> list[float]:
    """When each word of `said` starts: the likeliest path through its letters, in order (CTC forced alignment)."""
    n = int(len(samples) * 16000 / rate)
    x = np.interp(np.arange(n) * rate / 16000, np.arange(len(samples)), samples).astype(np.float32)
    x = (x - x.mean()) / np.sqrt(x.var() + 1e-7)
    out = aligner.run(None, {aligner.get_inputs()[0].name: x[None]})[0][0]
    logp = out - np.logaddexp.reduce(out, axis=-1, keepdims=True)
    states, first = [BLANK], []
    for word in map(letters, said.split()):
        if word and len(states) > 1:
            states += [SPACE, BLANK]
        first.append(len(states))  # a lone symbol says nothing, so it starts with the word after it
        for c in word:
            states += [TOKENS[c], BLANK]
    s = np.array(states)
    steps, size = len(logp), len(s)
    if size < 2:
        return [0.0] * len(first)
    emit = logp[:, s]
    # A blank may be skipped, except between two of the same letter.
    skip = np.zeros(size, bool)
    skip[2:] = (s[2:] != BLANK) & (s[2:] != s[:-2])
    none = -1e9
    score = np.full(size, none)
    score[:2] = emit[0, :2]
    back = np.zeros((steps, size), int)
    for t in range(1, steps):
        options = np.stack([score, np.r_[none, score[:-1]], np.where(skip, np.r_[none, none, score[:-2]], none)])
        back[t] = options.argmax(0)
        score = options.max(0) + emit[t]
    at = size - 1 if score[-1] > score[-2] else size - 2
    if score[at] < none / 2:
        raise RuntimeError(f"too little sound for: {said}")
    path = np.zeros(steps, int)
    for t in range(steps - 1, -1, -1):
        path[t] = at
        at -= back[t, at]
    second = len(samples) / rate / steps
    return [round(float(np.argmax(path >= min(f, size - 2))) * second, 3) for f in first]


print("Phonon:", tts.device, flush=True)
for item in job["items"]:
    [text], [said] = item["sentences"], item.get("spoken") or item["sentences"]
    samples, rate = tts.synth(said, voice=voice, seed=1), tts.sample_rate
    loud = np.flatnonzero(np.abs(samples) > 0.01)
    if not len(loud):
        sys.exit(f"Phonon made no sound for: {said}")
    samples = samples[max(0, loud[0] - int(LEAD * rate)) : loud[-1] + int(TAIL * rate)]
    write_clip(item["out"], samples, rate, [{"start": 0.0, "end": len(samples) / rate, "text": text, "words": word_starts(said, samples, rate)}])
