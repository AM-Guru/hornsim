import { fftInPlace } from "./fft";

export interface PitchEstimate {
  frequencyHz: number;
  // 0..1: how periodic the signal is (1 = perfectly periodic tone).
  clarity: number;
}

// Fundamental frequency from the normalized autocorrelation of a steady
// stretch of signal, with parabolic refinement of the lag.
export function estimatePitch(samples: Float32Array, sampleRate: number, minHz = 30, maxHz = 4000): PitchEstimate {
  const length = Math.min(samples.length, 16384);
  if (length < 256) return { frequencyHz: 0, clarity: 0 };
  const start = samples.length - length;
  let mean = 0;
  for (let i = 0; i < length; i += 1) mean += samples[start + i];
  mean /= length;
  const size = nextPow2(length * 2);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < length; i += 1) re[i] = samples[start + i] - mean;
  fftInPlace(re, im);
  for (let i = 0; i < size; i += 1) {
    re[i] = re[i] * re[i] + im[i] * im[i];
    im[i] = 0;
  }
  fftInPlace(re, im, true);
  const zero = re[0];
  if (!(zero > 1e-20)) return { frequencyHz: 0, clarity: 0 };
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
  const maxLag = Math.min(Math.floor(length / 2), Math.ceil(sampleRate / minHz));
  // Unbiased normalization so long lags are not penalized.
  const value = (lag: number) => re[lag] / zero / (1 - lag / length);
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag += 1) best = Math.max(best, value(lag));
  if (best < 0.2) return { frequencyHz: 0, clarity: Math.max(0, best) };
  // The first strong peak, not the tallest: avoids locking on a sub-octave.
  let lag = minLag;
  // Skip the initial fall-off from lag 0.
  while (lag < maxLag && value(lag) > value(lag + 1)) lag += 1;
  for (; lag < maxLag; lag += 1) {
    const current = value(lag);
    if (current >= best * 0.9 && current >= value(lag - 1) && current >= value(lag + 1)) break;
  }
  if (lag >= maxLag) return { frequencyHz: 0, clarity: Math.max(0, best) };
  const left = value(lag - 1);
  const mid = value(lag);
  const right = value(lag + 1);
  const curvature = left - 2 * mid + right;
  const offset = curvature < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / curvature)) : 0;
  return { frequencyHz: sampleRate / (lag + offset), clarity: Math.max(0, Math.min(1, mid)) };
}

export function rms(samples: Float32Array, start = 0, end = samples.length): number {
  let sum = 0;
  for (let i = start; i < end; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, end - start));
}

// Sound pressure level re 20 uPa.
export function pressureToSplDb(rmsPascals: number): number {
  return 20 * Math.log10(Math.max(rmsPascals, 1e-12) / 20e-6);
}

export interface SpectrumPeak {
  frequencyHz: number;
  levelDb: number;
}

// Hann-windowed magnitude spectrum (dB re the strongest bin) of the tail of a
// signal, plus its strongest peaks.
export function analyzeSpectrum(samples: Float32Array, sampleRate: number, fftSize = 8192, maxPeaks = 16): { frequenciesHz: Float32Array; levelsDb: Float32Array; peaks: SpectrumPeak[]; centroidHz: number } {
  const size = Math.min(fftSize, nextPow2(samples.length + 1) >> 1 || 256);
  const start = Math.max(0, samples.length - size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size && start + i < samples.length; i += 1) {
    re[i] = samples[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  fftInPlace(re, im);
  const half = size >> 1;
  const magnitude = new Float64Array(half);
  let max = 1e-30;
  let weighted = 0;
  let total = 0;
  for (let k = 0; k < half; k += 1) {
    magnitude[k] = Math.hypot(re[k], im[k]);
    if (magnitude[k] > max) max = magnitude[k];
    const f = (k * sampleRate) / size;
    if (f > 40) {
      weighted += f * magnitude[k] * magnitude[k];
      total += magnitude[k] * magnitude[k];
    }
  }
  const frequenciesHz = new Float32Array(half);
  const levelsDb = new Float32Array(half);
  for (let k = 0; k < half; k += 1) {
    frequenciesHz[k] = (k * sampleRate) / size;
    levelsDb[k] = 20 * Math.log10(Math.max(magnitude[k] / max, 1e-9));
  }
  const peaks: SpectrumPeak[] = [];
  for (let k = 2; k < half - 2; k += 1) {
    if (levelsDb[k] > -60 && magnitude[k] > magnitude[k - 1] && magnitude[k] >= magnitude[k + 1] && magnitude[k] > magnitude[k - 2] && magnitude[k] >= magnitude[k + 2]) {
      const left = Math.log(magnitude[k - 1] + 1e-30);
      const mid = Math.log(magnitude[k]);
      const right = Math.log(magnitude[k + 1] + 1e-30);
      const curvature = left - 2 * mid + right;
      const offset = curvature < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / curvature)) : 0;
      peaks.push({ frequencyHz: ((k + offset) * sampleRate) / size, levelDb: levelsDb[k] });
    }
  }
  peaks.sort((a, b) => b.levelDb - a.levelDb);
  return { frequenciesHz, levelsDb, peaks: peaks.slice(0, maxPeaks).sort((a, b) => a.frequencyHz - b.frequencyHz), centroidHz: total > 0 ? weighted / total : 0 };
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function frequencyToNote(frequencyHz: number): { name: string; cents: number } | null {
  if (!(frequencyHz > 8)) return null;
  const midi = 69 + 12 * Math.log2(frequencyHz / 440);
  const nearest = Math.round(midi);
  return { name: `${NOTE_NAMES[((nearest % 12) + 12) % 12]}${Math.floor(nearest / 12) - 1}`, cents: Math.round((midi - nearest) * 100) };
}

export function noteToFrequency(note: string): number {
  const match = /^([A-Ga-g])(#|b)?(-?\d)$/.exec(note.trim());
  if (!match) return 0;
  const semitones: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
  const offset = semitones[match[1].toUpperCase()] + (match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0) + (Number(match[3]) - 4) * 12;
  return 440 * 2 ** (offset / 12);
}

export function centsBetween(frequencyHz: number, referenceHz: number): number {
  if (!(frequencyHz > 0) || !(referenceHz > 0)) return Number.NaN;
  return 1200 * Math.log2(frequencyHz / referenceHz);
}

function nextPow2(value: number): number {
  let n = 1;
  while (n < value) n <<= 1;
  return n;
}
