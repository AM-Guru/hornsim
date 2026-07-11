// Offline spectrum measurement: the same Fourier analysis we use to measure
// tagged real-instrument recordings, applied to our own synthesized output so
// the two can be compared number-to-number instead of by ear.

export interface MagnitudeSpectrum {
  frequenciesHz: Float32Array;
  magnitudes: Float32Array;
  sampleRate: number;
  fftSize: number;
}

// Hann-windowed magnitude spectrum of the steadiest (loudest sustained) part
// of the signal, averaged over a few frames like a lab analyzer.
export function computeMagnitudeSpectrum(samples: Float32Array, sampleRate: number, fftSize = 8192): MagnitudeSpectrum {
  const frameCount = Math.max(1, Math.floor((samples.length - fftSize) / (fftSize / 2)));
  // Rank frames by RMS and average the loudest third — skips attack/release.
  const frames: Array<{ start: number; rms: number }> = [];
  for (let index = 0; index < frameCount; index += 1) {
    const start = Math.floor(index * (fftSize / 2));
    let sum = 0;
    for (let i = 0; i < fftSize; i += 1) sum += samples[start + i] * samples[start + i];
    frames.push({ start, rms: Math.sqrt(sum / fftSize) });
  }
  frames.sort((left, right) => right.rms - left.rms);
  const used = frames.slice(0, Math.max(1, Math.floor(frames.length / 3)));

  const window = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i += 1) window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));

  const magnitudes = new Float32Array(fftSize / 2);
  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);
  for (const frame of used) {
    for (let i = 0; i < fftSize; i += 1) {
      re[i] = (samples[frame.start + i] ?? 0) * window[i];
      im[i] = 0;
    }
    fftInPlace(re, im);
    for (let k = 0; k < fftSize / 2; k += 1) {
      magnitudes[k] += Math.hypot(re[k], im[k]);
    }
  }
  for (let k = 0; k < magnitudes.length; k += 1) magnitudes[k] /= used.length;

  const frequenciesHz = new Float32Array(fftSize / 2);
  for (let k = 0; k < frequenciesHz.length; k += 1) frequenciesHz[k] = (k * sampleRate) / fftSize;
  return { frequenciesHz, magnitudes, sampleRate, fftSize };
}

// Harmonic levels in dB relative to the strongest harmonic: each level is the
// peak magnitude within ±3% of k·f0 (tolerates slight inharmonicity/vibrato).
export function extractHarmonicLevelsDb(spectrum: MagnitudeSpectrum, fundamentalHz: number, harmonicCount = 10): number[] {
  const levels: number[] = [];
  for (let harmonic = 1; harmonic <= harmonicCount; harmonic += 1) {
    const target = fundamentalHz * harmonic;
    if (target > spectrum.sampleRate / 2 - 100) break;
    let peak = 1e-12;
    const low = target * 0.97;
    const high = target * 1.03;
    const from = Math.max(1, Math.floor((low * spectrum.fftSize) / spectrum.sampleRate));
    const to = Math.min(spectrum.magnitudes.length - 1, Math.ceil((high * spectrum.fftSize) / spectrum.sampleRate));
    for (let k = from; k <= to; k += 1) peak = Math.max(peak, spectrum.magnitudes[k]);
    levels.push(peak);
  }
  const max = Math.max(...levels, 1e-12);
  return levels.map((level) => 20 * Math.log10(level / max));
}

export function spectralCentroidHz(spectrum: MagnitudeSpectrum, minHz = 100, maxHz = 8000): number {
  let weighted = 0;
  let total = 0;
  for (let k = 0; k < spectrum.magnitudes.length; k += 1) {
    const frequency = spectrum.frequenciesHz[k];
    if (frequency < minHz || frequency > maxHz) continue;
    weighted += frequency * spectrum.magnitudes[k];
    total += spectrum.magnitudes[k];
  }
  return total > 0 ? weighted / total : 0;
}

export interface HarmonicComparison {
  perHarmonicDeltaDb: number[];
  meanAbsDeltaDb: number;
  maxAbsDeltaDb: number;
  comparedCount: number;
}

// How far our synthesized harmonic envelope sits from the tagged control
// spectrum, harmonic by harmonic. Both inputs are dB relative to their own
// strongest harmonic, so the comparison measures spectral SHAPE (the timbre),
// independent of overall loudness.
export function compareHarmonicLevels(measuredDb: number[], referenceDb: number[]): HarmonicComparison {
  const comparedCount = Math.min(measuredDb.length, referenceDb.length);
  const perHarmonicDeltaDb: number[] = [];
  for (let index = 0; index < comparedCount; index += 1) {
    perHarmonicDeltaDb.push(measuredDb[index] - referenceDb[index]);
  }
  const absolute = perHarmonicDeltaDb.map((delta) => Math.abs(delta));
  return {
    perHarmonicDeltaDb,
    meanAbsDeltaDb: absolute.length > 0 ? absolute.reduce((sum, value) => sum + value, 0) / absolute.length : 0,
    maxAbsDeltaDb: absolute.length > 0 ? Math.max(...absolute) : 0,
    comparedCount
  };
}

// Iterative radix-2 Cooley-Tukey FFT (in place). fftSize must be a power of 2.
function fftInPlace(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  if ((n & (n - 1)) !== 0) throw new Error("FFT size must be a power of two");
  // Bit-reversal permutation.
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let length = 2; length <= n; length <<= 1) {
    const angle = (-2 * Math.PI) / length;
    const wRe = Math.cos(angle);
    const wIm = Math.sin(angle);
    for (let start = 0; start < n; start += length) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < length / 2; k += 1) {
        const evenIndex = start + k;
        const oddIndex = start + k + length / 2;
        const oddRe = re[oddIndex] * curRe - im[oddIndex] * curIm;
        const oddIm = re[oddIndex] * curIm + im[oddIndex] * curRe;
        re[oddIndex] = re[evenIndex] - oddRe;
        im[oddIndex] = im[evenIndex] - oddIm;
        re[evenIndex] += oddRe;
        im[evenIndex] += oddIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}
