import type { SolverAccuracyMode, SolverCalibration, SolverSettings } from "../model/types";

interface SolverProfileScale {
  sampleMultiplier: number;
  sliceMultiplier: number;
  harmonicCount: number;
  responseFloor: number;
}

export interface ResolvedSolverProfile {
  accuracyMode: SolverAccuracyMode;
  sampleCount: number;
  sliceCountPerMeter: number;
  harmonicCount: number;
  responseFloor: number;
  calibration: SolverCalibration;
}

const profileScales: Record<SolverAccuracyMode, SolverProfileScale> = {
  fast: { sampleMultiplier: 0.5, sliceMultiplier: 0.5, harmonicCount: 6, responseFloor: 0.00001 },
  balanced: { sampleMultiplier: 1, sliceMultiplier: 1, harmonicCount: 8, responseFloor: 0.000001 },
  high: { sampleMultiplier: 2, sliceMultiplier: 2, harmonicCount: 12, responseFloor: 0.0000001 }
};

export function resolveSolverProfile(settings: SolverSettings): ResolvedSolverProfile {
  const mode = settings.accuracyMode ?? "balanced";
  const scale = profileScales[mode];
  return {
    accuracyMode: mode,
    sampleCount: clampInteger(Math.round(settings.sampleCount * scale.sampleMultiplier), 64, 4096),
    sliceCountPerMeter: clampInteger(Math.round(settings.sliceCountPerMeter * scale.sliceMultiplier), 4, 512),
    harmonicCount: scale.harmonicCount,
    responseFloor: scale.responseFloor,
    calibration: settings.calibration ?? { enabled: false, measuredFirstModeHz: 0 }
  };
}

export function computeCalibrationFactor(modeledFirstModeHz: number, calibration: SolverCalibration): number {
  if (!calibration.enabled || calibration.measuredFirstModeHz <= 0 || modeledFirstModeHz <= 0) return 1;
  return calibration.measuredFirstModeHz / modeledFirstModeHz;
}

function clampInteger(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
