import { compareHarmonicLevels, computeMagnitudeSpectrum, extractHarmonicLevelsDb, spectralCentroidHz } from "./spectrumAnalysis";

function renderTone(partials: Array<{ frequencyHz: number; gain: number }>, seconds = 1, sampleRate = 44100): Float32Array {
  const samples = new Float32Array(Math.floor(seconds * sampleRate));
  for (let i = 0; i < samples.length; i += 1) {
    const t = i / sampleRate;
    samples[i] = partials.reduce((sum, partial) => sum + partial.gain * Math.sin(2 * Math.PI * partial.frequencyHz * t), 0);
  }
  return samples;
}

describe("spectrum analysis", () => {
  it("finds a pure tone at its frequency", () => {
    const spectrum = computeMagnitudeSpectrum(renderTone([{ frequencyHz: 440, gain: 0.5 }]), 44100);
    let peak = 0;
    for (let k = 1; k < spectrum.magnitudes.length; k += 1) {
      if (spectrum.magnitudes[k] > spectrum.magnitudes[peak]) peak = k;
    }
    expect(Math.abs(spectrum.frequenciesHz[peak] - 440)).toBeLessThan(44100 / 8192 + 1);
  });

  it("recovers relative harmonic levels within a dB", () => {
    // h1 at -6 dB relative to h2, h3 at -20 dB.
    const samples = renderTone([
      { frequencyHz: 500, gain: 0.25 },
      { frequencyHz: 1000, gain: 0.5 },
      { frequencyHz: 1500, gain: 0.05 }
    ]);
    const levels = extractHarmonicLevelsDb(computeMagnitudeSpectrum(samples, 44100), 500, 3);
    expect(levels[1]).toBe(0);
    expect(Math.abs(levels[0] - -6)).toBeLessThan(1);
    expect(Math.abs(levels[2] - -20)).toBeLessThan(1);
  });

  it("puts the centroid between two equal tones", () => {
    const spectrum = computeMagnitudeSpectrum(renderTone([
      { frequencyHz: 500, gain: 0.4 },
      { frequencyHz: 1500, gain: 0.4 }
    ]), 44100);
    const centroid = spectralCentroidHz(spectrum);
    expect(centroid).toBeGreaterThan(800);
    expect(centroid).toBeLessThan(1200);
  });

  it("compares harmonic envelopes per harmonic", () => {
    const comparison = compareHarmonicLevels([0, -3, -10], [0, -6, -10, -20]);
    expect(comparison.comparedCount).toBe(3);
    expect(comparison.perHarmonicDeltaDb[1]).toBeCloseTo(3);
    expect(comparison.meanAbsDeltaDb).toBeCloseTo(1);
    expect(comparison.maxAbsDeltaDb).toBeCloseTo(3);
  });
});
