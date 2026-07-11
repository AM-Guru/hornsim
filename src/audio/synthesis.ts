import type { AcousticDesign } from "../model/types";
import type { SimulationResult } from "../physics/solver";
import { deriveHornVoice } from "./brass";

export interface PreviewPartial {
  frequencyHz: number;
  gain: number;
  decaySeconds: number;
}

export interface PreviewPlan {
  durationSeconds: number;
  masterGain: number;
  brightness: number;
  rumbleLevel: number;
  modulationRateHz: number;
  modulationDepth: number;
  noiseLevel: number;
  partials: PreviewPartial[];
}

// A held horn blast for the offline WAV render, built from the same modal voice
// as realtime playback so the export matches what you hear.
export function createPreviewPlan(result: SimulationResult, design?: AcousticDesign): PreviewPlan {
  if (design) {
    const voice = deriveHornVoice(result, design, 1);
    return {
      durationSeconds: 2.5,
      masterGain: voice.masterGain,
      brightness: voice.brightness,
      rumbleLevel: voice.rumbleLevel,
      modulationRateHz: voice.modulationRateHz,
      modulationDepth: voice.modulationDepth,
      noiseLevel: voice.extraNoiseLevel + voice.leakNoiseLevel,
      partials: voice.partials
    };
  }

  const partials = result.modes.slice(0, 24).map((mode) => ({
    frequencyHz: mode.frequencyHz,
    gain: Math.min(0.2, Math.max(0, mode.relativeStrength * 0.12)),
    decaySeconds: Math.max(0.15, Math.min(3, mode.qualityFactor / 8))
  }));

  return {
    durationSeconds: 2.5,
    masterGain: 0.2,
    brightness: 0.4,
    rumbleLevel: 0,
    modulationRateHz: 0,
    modulationDepth: 0,
    noiseLevel: 0,
    partials
  };
}
