#!/usr/bin/env python3
"""Run this inside your cloned Chotu-TTS directory to confirm tensor names."""
import sys
import onnxruntime as ort

path = sys.argv[1] if len(sys.argv) > 1 else "chotu_tts_int8_all.onnx"
sess = ort.InferenceSession(path, providers=["CPUExecutionProvider"])

print(f"Model: {path}")
print("Inputs:")
for inp in sess.get_inputs():
    print(f"  - {inp.name}: shape={inp.shape}, type={inp.type}")

print("Outputs:")
for out in sess.get_outputs():
    print(f"  - {out.name}: shape={out.shape}, type={out.type}")
