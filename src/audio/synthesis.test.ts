import type { SimulationResult } from "../physics/solver";
import { createPreviewPlan } from "./synthesis";

const result: SimulationResult = {
  modes: [
    { index: 1, frequencyHz: 110, relativeStrength: 1, qualityFactor: 12 },
    { index: 2, frequencyHz: 330, relativeStrength: 0.33, qualityFactor: 10 }
  ],
  pathSummaries: [],
  materialSummaries: [],
  mechanicalSummaries: [],
  gasProperties: {
    molarMassKgPerMol: 0.029,
    gamma: 1.4,
    densityKgM3: 1.2,
    speedOfSoundMS: 343,
    dynamicViscosityPaS: 0.000018,
    waterVaporPressurePa: 0
  },
  frequencyResponse: [],
  impedancePaSM3: 1000,
  timelinePreview: {
    timeSeconds: 0,
    trackValues: {},
    emitterPressureScales: {},
    emitterFlowScales: {},
    valveOpenFractions: {},
    sirenRotorFrequenciesHz: {},
    mechanicalPartRatesHz: {},
    doppler: {
      referenceFrequencyHz: 440,
      shiftedFrequencyHz: 440,
      ratio: 1,
      cents: 0,
      sourceVelocityMS: 0,
      observerVelocityMS: 0,
      speedOfSoundMS: 343
    }
  },
  performance: {
    backend: "webster-1d",
    accuracyMode: "balanced",
    executionMode: "direct",
    sampleCount: 256,
    sliceCountPerMeter: 24,
    pathCount: 1,
    modeCount: 2,
    elapsedMs: 0,
    calibrationFactor: 1,
    gridCellCount: 0,
    courantNumber: 0,
    timeStepSeconds: 0,
    hybridFrequencyScale: 1,
    hybridResponseGainDb: 0,
    hybridPressureEnergy: 0,
    meshNodeCount: 0,
    meshElementCount: 0,
    meshVolumeMeters3: 0,
    femFrequencyScale: 1,
    femResponseGainDb: 0,
    femStructuralDamping: 0,
    femMaterialFrequencyHz: 0,
    calibrationTargetHz: 0,
    calibrationErrorCents: 0
  },
  warnings: [],
  assumptions: []
};

describe("audio synthesis mapping", () => {
  it("creates finite oscillator instructions from simulation modes", () => {
    const plan = createPreviewPlan(result);

    expect(plan.durationSeconds).toBeGreaterThan(1);
    expect(plan.partials).toHaveLength(2);
    expect(plan.partials.every((partial) => Number.isFinite(partial.frequencyHz) && Number.isFinite(partial.gain))).toBe(true);
  });

  it("clamps excessive gain for browser playback safety", () => {
    const plan = createPreviewPlan({
      ...result,
      modes: [{ index: 1, frequencyHz: 110, relativeStrength: 999, qualityFactor: 12 }],
      impedancePaSM3: 1
    });

    expect(plan.masterGain).toBeLessThanOrEqual(0.2);
  });
});
