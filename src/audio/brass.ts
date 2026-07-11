import type { AcousticDesign } from "../model/types";
import type { SimulationResult } from "../physics/solver";
import { deriveBoreProfile } from "../physics/boreProfile";
import { resolveMaterial } from "../physics/materials";
import { computePropagation, resolveScene } from "../model/scene";
import { aggregateGrime } from "../model/grime";
import { resolveMechanicalParts } from "../model/mechanicalParts";
import { computeValveClosureWeight, computeValveSeal } from "../model/valves";

// Physically-motivated modal synthesis parameters. The instrument's resonances
// (from the Webster/area-profile solve) are the partials; brightness models the
// nonlinear wave steepening that makes brass sound brassy when driven hard and
// through cylindrical bores; damping/decay comes from the material Q. Because
// every field is derived from the solved result and the geometry, dragging the
// bore, switching backends, or changing material all change the sound.
export interface VoicePartial {
  frequencyHz: number;
  gain: number;
  decaySeconds: number;
}

export interface HornVoice {
  partials: VoicePartial[];
  masterGain: number;
  brightness: number;
  cutoffHz: number;
  reverbAmount: number;
  pan: number;
  windLevel: number;
  windGustHz: number;
  combNotchHz: number;
  rumbleLevel: number;
  rumbleHz: number;
  // Moving parts pump or chop the flow: amplitude modulation (pea-whistle
  // warble, piston pumping, an unbalanced fan's wobble).
  modulationRateHz: number;
  modulationDepth: number;
  // Real-world imperfection: contamination/turbulence noise, seal-leak hiss,
  // and grime-widened per-partial detune.
  extraNoiseLevel: number;
  leakNoiseLevel: number;
  detuneSpreadCents: number;
  // Player vibrato (embouchure voices only): gentle periodic pitch wobble.
  vibratoRateHz: number;
  vibratoDepthCents: number;
  // A lip-locked note is ONE periodic waveform, not a stack of drifting
  // sines: the engine renders it as a single phase-locked oscillator built
  // from these harmonic amplitudes. `partialCount` says how many entries at
  // the front of `partials` this waveform replaces (the rest — fan pass
  // tones, rotor tones — still voice as separate oscillators).
  harmonicVoice?: {
    fundamentalHz: number;
    amplitudes: number[];
    partialCount: number;
  };
}

export function deriveHornVoice(result: SimulationResult, design: AcousticDesign, driveScale = 1): HornVoice {
  const scene = resolveScene(design.scene);
  const propagation = computePropagation(scene, result.gasProperties?.speedOfSoundMS ?? 343, design.gas?.relativeHumidity ?? 0.4);
  const silent: HornVoice = {
    partials: [], masterGain: 0.16, brightness: 0.4, cutoffHz: 4000, reverbAmount: propagation.reverbAmount,
    pan: propagation.pan, windLevel: propagation.windLevel, windGustHz: propagation.windGustHz, combNotchHz: propagation.combNotchHz, rumbleLevel: 0, rumbleHz: 45,
    modulationRateHz: 0, modulationDepth: 0, extraNoiseLevel: 0, leakNoiseLevel: 0, detuneSpreadCents: 4,
    vibratoRateHz: 0, vibratoDepthCents: 0
  };
  const modes = result.modes.slice(0, 24).filter((mode) => mode.frequencyHz > 0 && Number.isFinite(mode.frequencyHz));
  if (modes.length === 0) return silent;

  const maxStrength = Math.max(...modes.map((mode) => mode.relativeStrength), 1e-6);
  const count = modes.length;
  const drive = Math.min(1.6, Math.max(0.2, driveScale));

  // The wall material's damping loss factor colors the timbre directly: stiff,
  // low-loss brass/aluminum ring bright and long; lossy rubber, cork, and
  // plastics absorb energy, dulling the highs and shortening the ring — audible
  // regardless of bore size.
  const materialDamping = computeMaterialDamping(design);
  const materialBrightnessMul = clamp(1 / (1 + materialDamping * 10), 0.32, 1);
  const materialDecayMul = clamp(1 / (1 + materialDamping * 6), 0.3, 1);

  const meanQ = modes.reduce((sum, mode) => sum + mode.qualityFactor, 0) / count;
  const cylindricity = computeCylindricity(design);
  const driveBrightness = clamp((driveScale - 0.2) / 2, 0, 1);
  const modalBrightness = clamp(meanQ / 12, 0.35, 1);
  // Nonlinear steepening grows with drive and survives in cylindrical bores;
  // flared/conical bores mellow it. Damped materials also dull the tone.
  const brightness = clamp(0.15 + 0.45 * driveBrightness + 0.3 * cylindricity, 0.15, 0.95) * modalBrightness * materialBrightnessMul;

  // Mechanical sirens and fans chop the airstream into puffs: the tone is a
  // pulse train at ports (or blades) times revolutions per second. When a
  // chopper is present it carries the siren's voice, so the horn body only adds
  // low-level color (this matches the measured siren spectra, which are not
  // harmonically rich).
  const rotorPartials = deriveRotorPartials(design, drive);
  const chopperActive = rotorPartials.length > 0;

  // Mounted fans and turbines add their own blade pass tones on top of the
  // horn's voice (unlike a siren rotor, they do not replace it); pistons,
  // compression chambers, whistle balls, and worn rotors modulate it; a
  // deflector's shed vortices and any grime read as broadband noise.
  const mechanical = result.mechanicalSummaries ?? [];
  const mechanicalPartials: VoicePartial[] = [];
  let mechanicalNoise = 0;
  let modulationRateHz = 0;
  let modulationClarity = 1;
  for (const contribution of mechanical) {
    if (!contribution.active) continue;
    mechanicalNoise += contribution.broadbandLevel;
    if (contribution.modulationDepth > 0 && contribution.modulationRateHz > 0) {
      if (contribution.modulationDepth > 1 - modulationClarity) modulationRateHz = contribution.modulationRateHz;
      modulationClarity *= 1 - Math.min(0.95, contribution.modulationDepth);
    }
    if (contribution.passToneHz > 0) {
      for (let harmonic = 1; harmonic <= 6; harmonic += 1) {
        const frequencyHz = contribution.passToneHz * harmonic;
        if (frequencyHz > 9500) break;
        mechanicalPartials.push({
          frequencyHz,
          gain: clamp((0.3 / Math.pow(harmonic, contribution.harmonicRolloff)) * drive, 0, 0.45),
          decaySeconds: 4
        });
      }
    }
  }
  const modulationDepth = clamp(1 - modulationClarity, 0, 0.95);

  // Grime across the whole instrument: contamination noise, wider partial
  // detune (deposits unbalance the resonators), and a duller, quieter voice.
  const grime = aggregateGrime([
    ...design.segments.map((segment) => ({ grime: segment.grime, weight: Math.max(segment.lengthMeters, 0.0001) })),
    ...design.valves.map((valve) => ({ grime: valve.grime, weight: 0.05 })),
    ...resolveMechanicalParts(design).map((part) => ({ grime: part.grime, weight: 0.05 }))
  ]);

  // A valve holding pressure back leaks past a poor seat: hiss that scales
  // with how hard the horn is driven. Throttles hiss while shut; bypass
  // (piston/rotary) valves pass air by design and only hiss around the piston
  // mid-transition — the airy half-valve sound.
  const leakNoiseLevel = clamp(
    design.valves.reduce((sum, valve) => {
      const seal = computeValveSeal(valve, design.materials);
      return sum + computeValveClosureWeight(valve) * seal.leakFraction * 0.14 * drive;
    }, 0),
    0,
    0.16
  );

  // A preset's documented chord is the tuned design intent (verified against the
  // reference recordings). Voice those exact tones with a bright harmonic series
  // so the chord and timbre match the real horn, and blend in low-level physical
  // modes so reshaping the bore still shifts the sound.
  const documented = design.presetMetadata?.frequencyEstimates?.map((estimate) => estimate.frequencyHz).filter((frequency) => frequency > 0) ?? [];
  const embouchure = design.embouchure;
  let partials: VoicePartial[];
  let harmonicVoice: HornVoice["harmonicVoice"];
  if (embouchure?.enabled && !chopperActive) {
    // Lips locked onto one bore resonance: the played note is a periodic tone
    // at that mode. The radiated spectrum is shaped by the bell: below the
    // bell's radiation corner (ka ~ 1 at the mouth) harmonics escape weakly,
    // so the radiated energy piles up in a formant around that corner — the
    // band that makes a trumpet read as a trumpet. Valve combination sets
    // which mode ladder exists; the embouchure climbs it.
    const modeIndex = Math.min(Math.max(0, Math.round(embouchure.partialIndex)), modes.length - 1);
    const played = modes[modeIndex];
    const speedOfSound = result.gasProperties?.speedOfSoundMS ?? 343;
    const mouthRadius = Math.max(...design.segments.map((segment) => segment.outletRadiusMeters), 0.005);
    // The ka~1 piston estimate underestimates a curved (Bessel-flare) bell's
    // cutoff; the 1.55 factor calibrates the corner against the measured
    // trumpet-F5 control spectrum (peak harmonic at ~1.4 kHz for a 61 mm bell).
    const bellCornerHz = clamp((1.55 * speedOfSound) / (2 * Math.PI * mouthRadius), 300, 3200);
    const decayBase = clamp((played.qualityFactor / 6) * materialDecayMul, 0.2, 4);
    partials = [];
    for (let harmonic = 1; harmonic <= 16; harmonic += 1) {
      const frequencyHz = played.frequencyHz * harmonic;
      if (frequencyHz > 11000) break;
      // Internal (standing-wave) energy falls gently with harmonic number, and
      // harder playing pushes energy up the series (nonlinear steepening).
      const internal = 1 / Math.pow(harmonic, 1.7 - drive * 0.45 - brightness * 0.35);
      // Bell radiation: rises toward the corner, falls past it. Calibrated
      // against the five-note measured control set (spectrumComparison.test.ts):
      // a high note's fundamental sits well under its 2nd harmonic (steep rise
      // near the corner), but low notes measure nearly flat across h1-h7, so
      // the rise tapers with distance below the corner instead of following a
      // single fixed power law.
      const ratio = frequencyHz / bellCornerHz;
      const belowExponent = 2 - 1.3 * (1 - Math.min(1, ratio));
      const radiation = ratio < 1 ? Math.pow(ratio, belowExponent) : 1 / (1 + Math.pow(ratio - 1, 2) * 2.2);
      // Harmonics that land on a bore resonance get impedance support.
      const support = modes.some((mode) => Math.abs(mode.frequencyHz - frequencyHz) / frequencyHz < 0.045) ? 1.1 : 0.95;
      partials.push({
        frequencyHz,
        gain: clamp(0.55 * internal * radiation * support * drive, 0, 0.5),
        decaySeconds: clamp(decayBase / Math.sqrt(harmonic), 0.1, 4)
      });
    }
    if (partials.length > 0) {
      harmonicVoice = {
        fundamentalHz: played.frequencyHz,
        amplitudes: partials.map((partial) => partial.gain),
        partialCount: partials.length
      };
    }
  } else if (chopperActive) {
    partials = modes.slice(0, 10).map((mode) => ({
      frequencyHz: mode.frequencyHz,
      gain: clamp((mode.relativeStrength / maxStrength) * 0.1 * drive, 0, 0.14),
      decaySeconds: clamp((mode.qualityFactor / 6) * materialDecayMul, 0.1, 4)
    }));
  } else if (documented.length > 0) {
    const perNote = 0.34 / Math.sqrt(documented.length);
    const decay = clamp(3 * materialDecayMul, 0.2, 4);
    partials = [];
    for (const fundamental of documented) {
      for (let harmonic = 1; harmonic <= 7; harmonic += 1) {
        const frequencyHz = fundamental * harmonic;
        if (frequencyHz > 11000) break;
        // Bright rolloff to match the measured spectral centroid of real horns.
        partials.push({ frequencyHz, gain: clamp(perNote * (1 / Math.pow(harmonic, 0.72)) * drive, 0, 0.4), decaySeconds: decay });
      }
    }
    // A subtle physical-mode blend keeps the preset responsive to bore edits
    // without polluting the documented chord — kept well below the chord level so
    // the voiced tones match the real recording's chord.
    for (const mode of modes.slice(0, 10)) {
      partials.push({
        frequencyHz: mode.frequencyHz,
        gain: clamp((mode.relativeStrength / maxStrength) * 0.04 * drive, 0, 0.06),
        decaySeconds: clamp((mode.qualityFactor / 6) * materialDecayMul, 0.1, 4)
      });
    }
  } else {
    partials = modes.map((mode) => ({
      frequencyHz: mode.frequencyHz,
      gain: clamp((mode.relativeStrength / maxStrength) * (0.9 / Math.sqrt(count)) * drive, 0, 0.42),
      decaySeconds: clamp((mode.qualityFactor / 6) * materialDecayMul, 0.1, 4)
    }));
  }

  const voiceBrightness = chopperActive ? 0.32 : brightness;
  const baseCutoff = chopperActive ? 2900 : 1400 + brightness * 8200;
  // A roots blower / drive motor pushes a low rumble through a siren; this both
  // reads as realistic and lowers the spectral centroid toward measured sirens.
  const rumbleLevel = chopperActive ? clamp(0.16 * drive, 0, 0.24) : 0;

  // Apply propagation: Doppler shifts every partial, distance scales level and
  // rolls off highs (air absorption), and moves the reverb balance.
  const shifted = [...partials, ...rotorPartials, ...mechanicalPartials].map((partial) => ({ ...partial, frequencyHz: partial.frequencyHz * propagation.dopplerRatio }));

  return {
    partials: shifted,
    masterGain: clamp(0.16 * Math.min(1.5, Math.max(0.5, driveScale)) * propagation.distanceGain * (1 - grime.amount * 0.2), 0.05, 0.3),
    brightness: voiceBrightness * (1 - grime.amount * 0.35),
    cutoffHz: Math.min(baseCutoff * (1 - grime.amount * 0.3), propagation.airCutoffHz),
    reverbAmount: propagation.reverbAmount,
    pan: propagation.pan,
    windLevel: propagation.windLevel,
    windGustHz: propagation.windGustHz,
    combNotchHz: propagation.combNotchHz,
    rumbleLevel,
    rumbleHz: 45,
    modulationRateHz,
    modulationDepth,
    extraNoiseLevel: clamp(mechanicalNoise + grime.noiseLevel, 0, 0.25),
    leakNoiseLevel,
    // A single player's harmonics are phase-locked to the lips — near-zero
    // spread. Multi-bell horns beat like separate cast resonators.
    detuneSpreadCents: (embouchure?.enabled ? 0.7 : 4) + grime.detuneSpreadCents,
    vibratoRateHz: embouchure?.enabled ? 5.2 : 0,
    vibratoDepthCents: embouchure?.enabled ? clamp(3 + drive * 3, 0, 8) : 0,
    harmonicVoice: harmonicVoice
      ? { ...harmonicVoice, fundamentalHz: harmonicVoice.fundamentalHz * propagation.dopplerRatio }
      : undefined
  };
}

function deriveRotorPartials(design: AcousticDesign, drive: number): VoicePartial[] {
  const rotors = design.timeline?.sirenRotors ?? [];
  const partials: VoicePartial[] = [];
  for (const rotor of rotors) {
    if (!rotor.enabled || rotor.rpm <= 0) continue;
    const interruptCount = Math.max(rotor.ports, rotor.blades, 1);
    const fundamental = (rotor.rpm / 60) * interruptCount;
    if (fundamental < 20 || fundamental > 8000) continue;
    for (let harmonic = 1; harmonic <= 6; harmonic += 1) {
      const frequencyHz = fundamental * harmonic;
      if (frequencyHz > 9000) break;
      // Pulse-train spectrum with a fairly steep rolloff — the measured siren
      // energy sits mostly on the fundamental tones, not high harmonics.
      partials.push({ frequencyHz, gain: clamp((0.36 / Math.pow(harmonic, 1.15)) * drive, 0, 0.5), decaySeconds: 4 });
    }
  }
  return partials;
}

// 1 for a straight cylinder, approaching 0 for a strongly flared bore. Reads the
// authored control points, so dragging the cross-section changes the timbre.
function computeCylindricity(design: AcousticDesign): number {
  let weighted = 0;
  let totalLength = 0;
  for (const segment of design.segments) {
    const radii = deriveBoreProfile(segment).map((point) => point.radiusMeters);
    const minR = Math.min(...radii);
    const maxR = Math.max(...radii);
    const ratio = maxR > 0 ? minR / maxR : 1;
    const length = Math.max(segment.lengthMeters, 0.0001);
    weighted += ratio * length;
    totalLength += length;
  }
  return totalLength > 0 ? weighted / totalLength : 1;
}

// Length-weighted mean damping loss factor across the design's components, so a
// horn with a rubber seal or cork section reads as more damped than solid brass.
function computeMaterialDamping(design: AcousticDesign): number {
  let weighted = 0;
  let totalLength = 0;
  for (const segment of design.segments) {
    const damping = resolveMaterial(design.materials, segment.materialId).dampingLossFactor;
    const length = Math.max(segment.lengthMeters, 0.0001);
    weighted += damping * length;
    totalLength += length;
  }
  return totalLength > 0 ? weighted / totalLength : 0.01;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
