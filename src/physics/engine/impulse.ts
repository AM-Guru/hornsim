import type { GasProperties } from "../gases";
import { evaluateBore, findImpedanceExtrema, type BoreEvaluationOptions, type BoreResonance, type BoreResponse, type BoreTree } from "./boreNetwork";
import { fftInPlace, nextPowerOfTwo, realImpulseFromHalfSpectrum } from "./fft";
import type { CompiledBore } from "./runtime";

export interface BoreKernelOptions extends BoreEvaluationOptions {
  sampleRate: number;
  fftSize?: number;
  // True when the generator's own port is open to the outside and radiates
  // the flow it draws (the mouth of a flue pipe or whistle).
  portRadiates?: boolean;
}

export interface BoreKernel {
  compiled: CompiledBore;
  response: BoreResponse;
  // Impedance maxima: where pressure-controlled valves (lips, reeds,
  // diaphragms) can sustain a note.
  peaks: BoreResonance[];
  // Impedance minima: where flow-controlled generators (air jets) sound.
  dips: BoreResonance[];
  fftSize: number;
}

// Turn the frequency-domain bore solution into the two impulse responses the
// time-domain loop needs: the reflection function seen by the generator and
// the transmission to a far-field point 1 m from the mouth.
export function compileBoreKernel(tree: BoreTree, gas: GasProperties, options: BoreKernelOptions): BoreKernel {
  const sampleRate = options.sampleRate;
  const roundTripSamples = ((2 * tree.mainPathLengthMeters) / gas.speedOfSoundMS) * sampleRate;
  let fftSize = options.fftSize ?? Math.min(16384, Math.max(2048, nextPowerOfTwo(roundTripSamples * 10)));
  let kernel = buildKernel(tree, gas, options, fftSize);
  // If the reflection function has not died away inside the analysis window
  // (strong internal echoes), widen the window and solve again.
  while (!options.fftSize && fftSize < 16384 && kernel.compiled.reflection.length >= fftSize / 2 - 2) {
    fftSize *= 2;
    kernel = buildKernel(tree, gas, options, fftSize);
  }
  return kernel;
}

function buildKernel(tree: BoreTree, gas: GasProperties, options: BoreKernelOptions, fftSize: number): BoreKernel {
  const sampleRate = options.sampleRate;
  const half = fftSize >> 1;
  const frequencies = new Float64Array(half + 1);
  for (let k = 0; k <= half; k += 1) frequencies[k] = (k * sampleRate) / fftSize;
  const response = evaluateBore(tree, gas, frequencies, options);

  const rho = gas.densityKgM3;
  const c = gas.speedOfSoundMS;
  const throatArea = Math.PI * tree.throatRadiusMeters ** 2;
  const zc = (rho * c) / throatArea;

  const rRe = new Float64Array(half + 1);
  const rIm = new Float64Array(half + 1);
  const hRe = new Float64Array(half + 1);
  const hIm = new Float64Array(half + 1);
  const nyquist = sampleRate / 2;
  const taperStart = 0.6 * nyquist;
  for (let k = 0; k <= half; k += 1) {
    const f = frequencies[k];
    const taper = f <= taperStart ? 1 : Math.cos((0.5 * Math.PI * (f - taperStart)) / (nyquist - taperStart)) ** 2;
    // R = (Z - Zc) / (Z + Zc)
    const numRe = response.zRe[k] - zc;
    const numIm = response.zIm[k];
    const denRe = response.zRe[k] + zc;
    const denIm = response.zIm[k];
    const den = denRe * denRe + denIm * denIm || 1e-300;
    const reflRe = (numRe * denRe + numIm * denIm) / den;
    const reflIm = (numIm * denRe - numRe * denIm) / den;
    rRe[k] = reflRe * taper;
    rIm[k] = reflIm * taper;
    // Far field at 1 m per unit outgoing wave:
    //   p_far = j w rho / (4 pi) * (T - port) * u,   u = a (1 - R) / Zc
    const transferRe = response.tRe[k] - (options.portRadiates ? 1 : 0);
    const transferIm = response.tIm[k];
    const flowRe = (1 - reflRe) / zc;
    const flowIm = -reflIm / zc;
    const prodRe = transferRe * flowRe - transferIm * flowIm;
    const prodIm = transferRe * flowIm + transferIm * flowRe;
    const scale = ((2 * Math.PI * f * rho) / (4 * Math.PI)) * taper;
    hRe[k] = -prodIm * scale;
    hIm[k] = prodRe * scale;
  }

  // The closed-form line model is not valid at 0 Hz; take the DC reflectance
  // from the even-symmetric extrapolation of the first two bins instead.
  rRe[0] = Math.max(-1, Math.min(1, (4 * rRe[1] - rRe[2]) / 3));
  rIm[0] = 0;
  hRe[0] = 0;
  hIm[0] = 0;

  const reflectionFull = realImpulseFromHalfSpectrum(rRe, rIm, fftSize);
  const radiationFull = realImpulseFromHalfSpectrum(hRe, hIm, fftSize);

  const reflection = truncateByEnergy(reflectionFull, 0, half, 2e-7);
  enforcePassivity(reflection, fftSize);

  // Drop the bulk propagation delay of the transmission: it does not change
  // what is heard and it shortens the filter.
  let peak = 0;
  for (let i = 0; i < half; i += 1) peak = Math.max(peak, Math.abs(radiationFull[i]));
  let first = 0;
  while (first < half - 1 && Math.abs(radiationFull[first]) < 0.01 * peak) first += 1;
  first = Math.max(0, first - 12);
  const radiation = truncateByEnergy(radiationFull, first, half, 1e-6);

  const band = bandLimited(response, 20, Math.min(8000, nyquist * 0.8));
  return {
    compiled: { reflection, radiation, charImpedance: zc },
    response,
    peaks: findImpedanceExtrema(band, "peaks"),
    dips: findImpedanceExtrema(band, "dips"),
    fftSize
  };
}

function bandLimited(response: BoreResponse, minHz: number, maxHz: number): BoreResponse {
  let lo = 0;
  while (lo < response.frequenciesHz.length - 1 && response.frequenciesHz[lo] < minHz) lo += 1;
  let hi = response.frequenciesHz.length;
  while (hi > lo + 3 && response.frequenciesHz[hi - 1] > maxHz) hi -= 1;
  return {
    frequenciesHz: response.frequenciesHz.subarray(lo, hi),
    zRe: response.zRe.subarray(lo, hi),
    zIm: response.zIm.subarray(lo, hi),
    tRe: response.tRe.subarray(lo, hi),
    tIm: response.tIm.subarray(lo, hi)
  };
}

function truncateByEnergy(full: Float64Array, start: number, end: number, tailFraction: number): Float32Array {
  let total = 0;
  let peak = 0;
  for (let i = start; i < end; i += 1) {
    total += full[i] * full[i];
    peak = Math.max(peak, Math.abs(full[i]));
  }
  let length = end - start;
  // Trim the numerically insignificant tail first, then by energy.
  while (length > 16 && Math.abs(full[start + length - 1]) < peak * 2e-5) length -= 1;
  if (total > 0) {
    let tail = 0;
    while (length > 16) {
      const value = full[start + length - 1];
      tail += value * value;
      if (tail > total * tailFraction) break;
      length -= 1;
    }
  }
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) out[i] = full[start + i];
  return out;
}

// A truncated, band-limited reflection function must still be passive
// (|R| <= 1 at every frequency) or the simulated bore would create energy.
function enforcePassivity(reflection: Float32Array, fftSize: number): void {
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  for (let i = 0; i < reflection.length && i < fftSize; i += 1) re[i] = reflection[i];
  fftInPlace(re, im);
  let max = 0;
  for (let k = 0; k <= fftSize >> 1; k += 1) max = Math.max(max, Math.hypot(re[k], im[k]));
  const limit = 0.9995;
  if (max > limit) {
    const scale = limit / max;
    for (let i = 0; i < reflection.length; i += 1) reflection[i] *= scale;
  }
}
