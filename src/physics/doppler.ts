import type { DopplerPreview } from "../model/types";

interface DopplerInput {
  emittedFrequencyHz: number;
  speedOfSoundMS: number;
  sourceVelocityMS: number;
  observerVelocityMS: number;
}

export function calculateDopplerShift(input: DopplerInput): DopplerPreview {
  const speedOfSoundMS = Math.max(1, input.speedOfSoundMS);
  const emittedFrequencyHz = Math.max(0.000001, input.emittedFrequencyHz);
  const sourceVelocityMS = clampVelocity(input.sourceVelocityMS, speedOfSoundMS);
  const observerVelocityMS = clampVelocity(input.observerVelocityMS, speedOfSoundMS);
  const denominator = Math.max(speedOfSoundMS * 0.05, speedOfSoundMS - sourceVelocityMS);
  const numerator = Math.max(speedOfSoundMS * 0.05, speedOfSoundMS + observerVelocityMS);
  const ratio = numerator / denominator;
  const shiftedFrequencyHz = emittedFrequencyHz * ratio;

  return {
    referenceFrequencyHz: emittedFrequencyHz,
    shiftedFrequencyHz,
    ratio,
    cents: 1200 * Math.log2(ratio),
    sourceVelocityMS,
    observerVelocityMS,
    speedOfSoundMS
  };
}

function clampVelocity(velocityMS: number, speedOfSoundMS: number): number {
  const limit = speedOfSoundMS * 0.95;
  if (!Number.isFinite(velocityMS)) return 0;
  return Math.min(limit, Math.max(-limit, velocityMS));
}
