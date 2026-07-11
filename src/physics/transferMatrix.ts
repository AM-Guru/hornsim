import type { AcousticDesign, Valve } from "../model/types";
import { computeEngagedLoopLengthMeters, isBypassValve } from "../model/valves";
import { sampleBoreProfile } from "./boreProfile";
import type { GasProperties } from "./gases";
import { resolveMaterial } from "./materials";

export interface AcousticMode {
  frequencyHz: number;
  relativeStrength: number;
  qualityFactor: number;
}

interface Slice {
  areaM2: number;
  radiusMeters: number;
  lengthMeters: number;
  materialLoss: number;
}

// A physical horn resonance solver. It samples the real bore area profile A(x)
// along the path and cascades acoustic transfer matrices (the Webster equation
// in transmission-line form) to get the throat input impedance across frequency.
// For a pressure-driven horn the playable resonances are the impedance maxima,
// so their frequencies, strengths, and sharpness (Q) fall out of the actual
// geometry and the wall losses of the actual material — which means reshaping
// the bore or changing the material genuinely changes the sound.
export function computePathAcousticModes(
  design: AcousticDesign,
  segmentIds: string[],
  gas: GasProperties,
  options: { maxFrequencyHz: number; frequencyStepHz: number; maxModes: number }
): AcousticMode[] {
  const slices = buildSlices(design, segmentIds);
  if (slices.length === 0) return [];

  const rho = gas.densityKgM3;
  const c = gas.speedOfSoundMS;
  const mouthRadius = slices[slices.length - 1].radiusMeters;
  const mouthArea = slices[slices.length - 1].areaM2;

  const step = Math.max(1, options.frequencyStepHz);
  const magnitudes: Array<{ f: number; mag: number }> = [];
  for (let f = step; f <= options.maxFrequencyHz; f += step) {
    const omega = 2 * Math.PI * f;
    const k = omega / c;

    // Cascade slice transfer matrices from throat to mouth.
    let m = identity();
    for (const slice of slices) {
      const zc = (rho * c) / slice.areaM2;
      const alpha = attenuation(f, slice.radiusMeters, slice.materialLoss, c);
      const gammaL = { re: alpha * slice.lengthMeters, im: k * slice.lengthMeters };
      const ch = ccosh(gammaL);
      const sh = csinh(gammaL);
      const sliceMatrix: Matrix = {
        a: ch,
        b: cscale(sh, zc),
        c: cscale(sh, 1 / zc),
        d: ch
      };
      m = multiply(m, sliceMatrix);
    }

    // Unflanged-pipe radiation load at the mouth (ka < 1 regime).
    const ka = k * mouthRadius;
    const zMouthScale = (rho * c) / mouthArea;
    const zRad = { re: zMouthScale * 0.25 * ka * ka, im: zMouthScale * 0.6133 * ka };

    // Z_in = (A*Zrad + B) / (C*Zrad + D)
    const numerator = cadd(cmul(m.a, zRad), m.b);
    const denominator = cadd(cmul(m.c, zRad), m.d);
    const zIn = cdiv(numerator, denominator);
    magnitudes.push({ f, mag: Math.hypot(zIn.re, zIn.im) });
  }

  return pickModes(magnitudes, options.maxModes);
}

function buildSlices(design: AcousticDesign, segmentIds: string[]): Slice[] {
  const segmentsById = new Map(design.segments.map((segment) => [segment.id, segment]));
  const bypassValvesBySegment = new Map<string, Valve[]>();
  for (const valve of design.valves) {
    if (!isBypassValve(valve)) continue;
    const list = bypassValvesBySegment.get(valve.segmentId) ?? [];
    list.push(valve);
    bypassValvesBySegment.set(valve.segmentId, list);
  }
  const slices: Slice[] = [];
  for (const segmentId of segmentIds) {
    const segment = segmentsById.get(segmentId);
    if (!segment) continue;
    const materialLoss = resolveMaterial(design.materials, segment.materialId).dampingLossFactor;
    const profile = sampleBoreProfile(segment, Math.max(24, Math.round(segment.lengthMeters * 64)));
    const minX = profile[0]?.xMeters ?? 0;
    const maxX = profile[profile.length - 1]?.xMeters ?? 1;
    const span = Math.max(maxX - minX, 0.0001);
    const sampleCount = Math.max(12, Math.round(segment.lengthMeters * 48));
    const dx = segment.lengthMeters / sampleCount;
    const valves = (bypassValvesBySegment.get(segmentId) ?? [])
      .filter((valve) => valve.bypass)
      .sort((left, right) => (left.bypass?.positionMeters ?? 0) - (right.bypass?.positionMeters ?? 0));
    let nextValve = 0;
    for (let i = 0; i < sampleCount; i += 1) {
      const t = (i + 0.5) / sampleCount;
      const x = t * segment.lengthMeters;
      let radius = Math.max(radiusAt(profile, minX + t * span), 0.0008);
      // Air always crosses the valve's port bore, engaged or not, so the host
      // bore narrows to the port radius across the casing's width. This keeps
      // the stated tube length honest — the casing replaces bore, it does not
      // add length — while making the valve block itself acoustically present.
      for (const valve of valves) {
        const bypass = valve.bypass;
        if (!bypass) continue;
        if (Math.abs(x - bypass.positionMeters) <= Math.max(bypass.casingRadiusMeters, 0.001)) {
          radius = Math.min(radius, Math.max(bypass.portRadiusMeters, 0.0008));
        }
      }
      slices.push({ areaM2: Math.PI * radius * radius, radiusMeters: radius, lengthMeters: dx, materialLoss });
      // Splice the engaged slide loop in right after the valve centerline: the
      // pressed valve reroutes the column through its extra tubing, lengthening
      // the instrument and dropping every resonance.
      while (nextValve < valves.length && (valves[nextValve].bypass?.positionMeters ?? 0) <= x + dx / 2) {
        pushLoopSlices(slices, design, valves[nextValve], materialLoss);
        nextValve += 1;
      }
    }
    // Valves positioned past the sampled span still splice in at the tail.
    while (nextValve < valves.length) {
      pushLoopSlices(slices, design, valves[nextValve], materialLoss);
      nextValve += 1;
    }
  }
  return slices;
}

function pushLoopSlices(slices: Slice[], design: AcousticDesign, valve: Valve, hostMaterialLoss: number): void {
  const bypass = valve.bypass;
  if (!bypass) return;
  const engagedLength = computeEngagedLoopLengthMeters(valve);
  if (engagedLength <= 0.0005) return;
  const radius = Math.max(bypass.loopRadiusMeters, 0.0008);
  const materialLoss = bypass.loopMaterialId
    ? resolveMaterial(design.materials, bypass.loopMaterialId).dampingLossFactor
    : hostMaterialLoss;
  const count = Math.max(4, Math.round(engagedLength * 48));
  const dx = engagedLength / count;
  for (let i = 0; i < count; i += 1) {
    slices.push({ areaM2: Math.PI * radius * radius, radiusMeters: radius, lengthMeters: dx, materialLoss });
  }
}


// Frequency- and radius-dependent boundary-layer attenuation (1/m), raised by
// the wall material's damping so a rubber bore is far more damped than brass.
function attenuation(frequencyHz: number, radiusMeters: number, materialLoss: number, speedOfSoundMS: number): number {
  const radius = Math.max(radiusMeters, 0.001);
  const thermoviscous = (3.0e-5 * Math.sqrt(Math.max(frequencyHz, 1))) / radius;
  const wall = (materialLoss * 0.06) / radius;
  return (thermoviscous + wall) / Math.max(speedOfSoundMS / 343, 0.5);
}

function pickModes(magnitudes: Array<{ f: number; mag: number }>, maxModes: number): AcousticMode[] {
  if (magnitudes.length < 3) return [];
  const peaks: Array<{ f: number; mag: number; index: number }> = [];
  for (let i = 1; i < magnitudes.length - 1; i += 1) {
    if (magnitudes[i].mag > magnitudes[i - 1].mag && magnitudes[i].mag >= magnitudes[i + 1].mag) {
      peaks.push({ f: magnitudes[i].f, mag: magnitudes[i].mag, index: i });
    }
  }
  if (peaks.length === 0) return [];
  const maxMag = Math.max(...peaks.map((peak) => peak.mag));
  return peaks
    .filter((peak) => peak.mag > maxMag * 0.04)
    .slice(0, maxModes)
    .map((peak) => {
      const halfMax = peak.mag / Math.SQRT2;
      let left = peak.index;
      while (left > 0 && magnitudes[left].mag > halfMax) left -= 1;
      let right = peak.index;
      while (right < magnitudes.length - 1 && magnitudes[right].mag > halfMax) right += 1;
      const bandwidth = Math.max(magnitudes[right].f - magnitudes[left].f, 1);
      return {
        frequencyHz: peak.f,
        relativeStrength: peak.mag / maxMag,
        qualityFactor: Math.max(2, Math.min(60, peak.f / bandwidth))
      };
    });
}

// --- minimal complex helpers ---
interface Cx {
  re: number;
  im: number;
}
interface Matrix {
  a: Cx;
  b: Cx;
  c: Cx;
  d: Cx;
}

function cadd(x: Cx, y: Cx): Cx {
  return { re: x.re + y.re, im: x.im + y.im };
}
function cmul(x: Cx, y: Cx): Cx {
  return { re: x.re * y.re - x.im * y.im, im: x.re * y.im + x.im * y.re };
}
function cscale(x: Cx, s: number): Cx {
  return { re: x.re * s, im: x.im * s };
}
function cdiv(x: Cx, y: Cx): Cx {
  const denom = y.re * y.re + y.im * y.im || 1e-12;
  return { re: (x.re * y.re + x.im * y.im) / denom, im: (x.im * y.re - x.re * y.im) / denom };
}
function ccosh(x: Cx): Cx {
  return { re: Math.cosh(x.re) * Math.cos(x.im), im: Math.sinh(x.re) * Math.sin(x.im) };
}
function csinh(x: Cx): Cx {
  return { re: Math.sinh(x.re) * Math.cos(x.im), im: Math.cosh(x.re) * Math.sin(x.im) };
}
function identity(): Matrix {
  return { a: { re: 1, im: 0 }, b: { re: 0, im: 0 }, c: { re: 0, im: 0 }, d: { re: 1, im: 0 } };
}
function multiply(m: Matrix, n: Matrix): Matrix {
  return {
    a: cadd(cmul(m.a, n.a), cmul(m.b, n.c)),
    b: cadd(cmul(m.a, n.b), cmul(m.b, n.d)),
    c: cadd(cmul(m.c, n.a), cmul(m.d, n.c)),
    d: cadd(cmul(m.c, n.b), cmul(m.d, n.d))
  };
}

function radiusAt(profile: Array<{ xMeters: number; radiusMeters: number }>, xMeters: number): number {
  if (profile.length === 0) return 0;
  if (xMeters <= profile[0].xMeters) return profile[0].radiusMeters;
  const last = profile[profile.length - 1];
  if (xMeters >= last.xMeters) return last.radiusMeters;
  for (let i = 0; i < profile.length - 1; i += 1) {
    const a = profile[i];
    const b = profile[i + 1];
    if (xMeters >= a.xMeters && xMeters <= b.xMeters) {
      const local = (xMeters - a.xMeters) / Math.max(b.xMeters - a.xMeters, 0.0001);
      return a.radiusMeters + (b.radiusMeters - a.radiusMeters) * local;
    }
  }
  return last.radiusMeters;
}
