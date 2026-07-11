import type { AcousticDesign, MechanicalPart, MechanicalPartKind } from "../model/types";
import { isMovingPartKind, partBaseRateHz, resolveMechanicalParts } from "../model/mechanicalParts";
import { resolveGrime } from "../model/grime";

// What one mounted part does to the sound. Rotary parts chop the airstream
// into a pass tone; reciprocating parts pump the flow (amplitude modulation);
// a whistle ball orbits and warbles the tone; a deflector blocks part of the
// path and sheds turbulence; a cavity is a Helmholtz side resonator that adds
// its own low mode.
export interface MechanicalContribution {
  partId: string;
  label: string;
  kind: MechanicalPartKind;
  segmentId: string;
  active: boolean;
  rateHz: number; // drive rate (rev/s, cycles/s, or ball orbits/s)
  passToneHz: number; // rotary chop fundamental, 0 when silent
  harmonicRolloff: number; // pass-tone spectral rolloff exponent
  broadbandLevel: number; // whine/turbulence noise level 0..~0.2
  modulationRateHz: number; // AM rate for warble/pumping, 0 = none
  modulationDepth: number; // 0..1
  areaScale: number; // path transmission (deflector), 1 = unobstructed
  cavityModeHz: number; // Helmholtz resonance, 0 = none
  cavityQ: number;
}

// A part with a key binding only runs while its key is held; an unbound part
// free-runs whenever it is enabled (a fan hardwired to the blower).
export function isPartEngaged(part: MechanicalPart): boolean {
  if (!part.enabled) return false;
  if (!isMovingPartKind(part.kind)) return true;
  return part.keyBinding.trim() ? part.pressed : true;
}

export function computeMechanicalContributions(
  design: AcousticDesign,
  speedOfSoundMS: number,
  partRateOverridesHz: Record<string, number> = {}
): MechanicalContribution[] {
  const flowRateM3S = design.emitters.find((emitter) => emitter.enabled)?.flowRateM3S ?? 0.002;
  return resolveMechanicalParts(design).map((part) => {
    const engaged = isPartEngaged(part);
    const rateHz = engaged ? (partRateOverridesHz[part.id] ?? computePartRateHz(part, design, flowRateM3S)) : 0;
    return derivePartContribution(part, rateHz, speedOfSoundMS, flowRateM3S, engaged);
  });
}

function computePartRateHz(part: MechanicalPart, design: AcousticDesign, flowRateM3S: number): number {
  if (part.kind === "ball-whistle") {
    const segment = design.segments.find((candidate) => candidate.id === part.segmentId);
    const boreRadius = segment?.inletRadiusMeters ?? 0.01;
    return computeBallOrbitRateHz(part, flowRateM3S, boreRadius);
  }
  return partBaseRateHz(part);
}

// The pea in a whistle rides the swirling jet around the chamber wall. Orbit
// rate scales with the jet speed over the chamber circumference; the ball lags
// the air, and a heavier fill of the chamber slows it further.
export function computeBallOrbitRateHz(part: MechanicalPart, flowRateM3S: number, boreRadiusMeters: number): number {
  const boreArea = Math.PI * Math.max(boreRadiusMeters, 0.001) ** 2;
  const jetSpeedMS = Math.max(0, flowRateM3S) / boreArea;
  const circumference = Math.PI * Math.max(part.chamberDiameterMeters, 0.002);
  const fillRatio = Math.min(0.95, part.ballDiameterMeters / Math.max(part.chamberDiameterMeters, 0.002));
  const ballLag = 0.35 * (1 - fillRatio * 0.5);
  const rate = (jetSpeedMS / circumference) * ballLag;
  return Math.min(60, Math.max(0, rate));
}

// Helmholtz resonance of a side cavity: f = c/(2π) · sqrt(A / (V · L_eff)),
// with the classic end correction L_eff = L + 1.7 r.
export function computeCavityResonanceHz(part: MechanicalPart, speedOfSoundMS: number): number {
  const neckArea = Math.PI * Math.max(part.neckRadiusMeters, 0.0005) ** 2;
  const effectiveNeckLength = Math.max(part.neckLengthMeters, 0.001) + 1.7 * Math.max(part.neckRadiusMeters, 0.0005);
  const volume = Math.max(part.cavityVolumeM3, 1e-8);
  return (speedOfSoundMS / (2 * Math.PI)) * Math.sqrt(neckArea / (volume * effectiveNeckLength));
}

function derivePartContribution(
  part: MechanicalPart,
  rateHz: number,
  speedOfSoundMS: number,
  flowRateM3S: number,
  engaged: boolean
): MechanicalContribution {
  const grime = resolveGrime(part.grime);
  const base: MechanicalContribution = {
    partId: part.id,
    label: part.label,
    kind: part.kind,
    segmentId: part.segmentId,
    active: engaged && (rateHz > 0 || !isMovingPartKind(part.kind)),
    rateHz,
    passToneHz: 0,
    harmonicRolloff: 1.15,
    broadbandLevel: 0,
    modulationRateHz: 0,
    modulationDepth: 0,
    areaScale: 1,
    cavityModeHz: 0,
    cavityQ: 0
  };

  if (part.kind === "fan") {
    const passToneHz = rateHz * Math.max(part.bladeCount, 1);
    return {
      ...base,
      passToneHz: passToneHz >= 20 && passToneHz <= 8000 ? passToneHz : 0,
      harmonicRolloff: 1.2,
      // Blade-tip turbulence rises with speed; grime unbalances the rotor and
      // adds a once-per-rev wobble.
      broadbandLevel: Math.min(0.12, rateHz * 0.0012),
      modulationRateHz: grime.amount > 0.05 ? Math.min(30, rateHz) : 0,
      modulationDepth: Math.min(0.25, grime.amount * 0.3)
    };
  }
  if (part.kind === "turbine") {
    const passToneHz = rateHz * Math.max(part.bladeCount, 1);
    return {
      ...base,
      passToneHz: passToneHz >= 20 && passToneHz <= 9500 ? passToneHz : 0,
      // Dense blading keeps energy in the high harmonics: the whine.
      harmonicRolloff: 0.8,
      broadbandLevel: Math.min(0.18, rateHz * 0.0011),
      modulationRateHz: grime.amount > 0.05 ? Math.min(40, rateHz) : 0,
      modulationDepth: Math.min(0.2, grime.amount * 0.25)
    };
  }
  if (part.kind === "piston" || part.kind === "compression-chamber") {
    const isChamber = part.kind === "compression-chamber";
    const strokeDepth = Math.min(0.9, part.strokeMeters * (isChamber ? 9 : 12));
    return {
      ...base,
      modulationRateHz: Math.min(isChamber ? 12 : 25, rateHz),
      modulationDepth: rateHz > 0 ? strokeDepth : 0,
      broadbandLevel: rateHz > 0 ? Math.min(0.06, rateHz * 0.002) : 0
    };
  }
  if (part.kind === "ball-whistle") {
    const fillRatio = Math.min(0.95, part.ballDiameterMeters / Math.max(part.chamberDiameterMeters, 0.002));
    return {
      ...base,
      modulationRateHz: rateHz,
      // A ball that nearly fills the chamber chops the jet almost fully.
      modulationDepth: rateHz > 0 ? Math.min(0.95, 0.35 + fillRatio * 0.6) : 0,
      broadbandLevel: rateHz > 0 ? 0.04 : 0
    };
  }
  if (part.kind === "deflector") {
    const blocked = Math.min(0.98, Math.max(0, part.blockedFraction));
    return {
      ...base,
      areaScale: 1 - blocked,
      // Shed vortices behind the baffle: noise grows steeply with blockage.
      broadbandLevel: Math.min(0.15, blocked * blocked * 0.12 * Math.max(0.2, flowRateM3S / 0.002))
    };
  }
  // cavity
  const cavityModeHz = computeCavityResonanceHz(part, speedOfSoundMS);
  return {
    ...base,
    cavityModeHz,
    // Grime lining the cavity throat spoils its Q.
    cavityQ: Math.max(3, 14 / (1 + grime.amount * 3))
  };
}
