#!/bin/sh
# Optional Linux x86-64 setup for a machine with CUDA 13 and a working NVIDIA driver.
set -eu
venv="$HOME/.cache/jjx/kokoro-cuda"
uv venv --python 3.12 --allow-existing "$venv"

# The CPU and GPU distributions write the same Python module. Install only the GPU one.
printf 'onnxruntime\n' | uv pip install --python "$venv/bin/python" --excludes - \
  'kokoro-onnx==0.6.1' 'onnxruntime-gpu[cudnn]==1.32.0'
