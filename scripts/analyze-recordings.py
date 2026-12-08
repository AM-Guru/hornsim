#!/usr/bin/env python3
"""Measure the tones in the bundled reference recordings.

Usage:
    python3 scripts/analyze-recordings.py public/calibration-samples/train-horn/*.ogg

Needs ffmpeg on PATH and numpy. For each file it prints the duration, the
spectral centroid (100-8000 Hz), the range of the dominant frequency over
time (for sweeping sirens), and the strongest spectral peaks as
frequency(level dB re strongest). The figures in
src/physics/realWorldReferences.ts were read from this output.

Method: mono 44.1 kHz decode, 8192-point Hann STFT (hop 2048), average of the
loudest 40% of frames so silence and fades are ignored, local maxima refined
by parabolic interpolation of log magnitude (about +/-1 Hz for steady tones).
"""
import json
import subprocess
import sys

import numpy as np

SAMPLE_RATE = 44100
FFT_SIZE = 8192
HOP = 2048


def load(path):
    command = ["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SAMPLE_RATE), "-f", "f32le", "-"]
    raw = subprocess.run(command, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def stft(samples):
    window = np.hanning(FFT_SIZE)
    frames = []
    for start in range(0, max(1, len(samples) - FFT_SIZE), HOP):
        frames.append(np.abs(np.fft.rfft(samples[start:start + FFT_SIZE] * window)))
    return np.array(frames)


def peaks(magnitude, count=14, low_hz=60, high_hz=6000, floor_db=-38):
    frequency = np.arange(len(magnitude)) * SAMPLE_RATE / FFT_SIZE
    reference = magnitude[(frequency > low_hz) & (frequency < high_hz)].max()
    found = []
    for i in range(2, len(magnitude) - 2):
        if frequency[i] < low_hz or frequency[i] > high_hz:
            continue
        if magnitude[i] > magnitude[i - 1] and magnitude[i] >= magnitude[i + 1] and magnitude[i] > magnitude[i - 2] and magnitude[i] > magnitude[i + 2]:
            level = 20 * np.log10(magnitude[i] / reference + 1e-12)
            if level < floor_db:
                continue
            a, b, c = (np.log(magnitude[i + k] + 1e-12) for k in (-1, 0, 1))
            shift = 0.5 * (a - c) / (a - 2 * b + c)
            found.append(((i + shift) * SAMPLE_RATE / FFT_SIZE, level))
    found.sort(key=lambda item: -item[1])
    return sorted(found[:count])


def analyze(path):
    samples = load(path)
    if len(samples) < FFT_SIZE:
        return None
    frames = stft(samples)
    energy = (frames ** 2).sum(axis=1)
    magnitude = frames[energy >= np.quantile(energy, 0.6)].mean(axis=0)
    frequency = np.arange(len(magnitude)) * SAMPLE_RATE / FFT_SIZE
    band = (frequency > 100) & (frequency < 8000)
    centroid = float((frequency[band] * magnitude[band]).sum() / magnitude[band].sum())
    dominant = []
    for frame, frame_energy in zip(frames, energy):
        if frame_energy >= np.quantile(energy, 0.3):
            limited = frame.copy()
            limited[frequency < 80] = 0
            limited[frequency > 3000] = 0
            dominant.append(frequency[limited.argmax()])
    dominant = np.array(dominant)
    return {
        "durationSeconds": len(samples) / SAMPLE_RATE,
        "centroidHz": centroid,
        "peaks": [[float(f), float(level)] for f, level in peaks(magnitude)],
        "dominantHz": [float(np.percentile(dominant, 5)), float(np.median(dominant)), float(np.percentile(dominant, 95))],
    }


def main(paths):
    if not paths:
        print(__doc__)
        return 1
    results = {}
    for path in paths:
        name = path.split("/")[-1]
        result = analyze(path)
        results[name] = result
        if result is None:
            print(f"{name}: too short to analyze")
            continue
        low, median, high = result["dominantHz"]
        print(f"{name}  {result['durationSeconds']:.1f} s  centroid {result['centroidHz']:.0f} Hz  dominant {low:.0f}/{median:.0f}/{high:.0f} Hz")
        print("    " + " ".join(f"{f:.0f}({level:.0f})" for f, level in result["peaks"]))
    if "--json" in sys.argv:
        json.dump(results, sys.stdout, indent=2)
    return 0


if __name__ == "__main__":
    sys.exit(main([argument for argument in sys.argv[1:] if not argument.startswith("--")]))
