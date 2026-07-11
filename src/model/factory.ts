import type { AcousticDesign } from "./types";
import { createDefaultTimeline } from "./timeline";
import { createDefaultScene } from "./scene";
import { createDefaultVectorSurface } from "../physics/surfaceGeometry";

export function createStraightHornDesign(): AcousticDesign {
  const design: AcousticDesign = {
    id: "design-straight",
    name: "Straight reference horn",
    description: "One open cylindrical tube used as the Wave 1 validation baseline.",
    gas: {
      id: "gas-air",
      name: "Dry air",
      temperatureCelsius: 20,
      staticPressurePa: 101325,
      relativeHumidity: 0.4,
      components: [
        { id: "nitrogen", name: "Nitrogen", fraction: 0.78084, molarMassKgPerMol: 0.0280134, gamma: 1.4 },
        { id: "oxygen", name: "Oxygen", fraction: 0.20946, molarMassKgPerMol: 0.031998, gamma: 1.395 },
        { id: "argon", name: "Argon", fraction: 0.00934, molarMassKgPerMol: 0.039948, gamma: 1.667 }
      ]
    },
    materials: [
      {
        id: "brass",
        name: "Cartridge brass",
        category: "alloy",
        densityKgM3: 8530,
        youngsModulusPa: 100e9,
        poissonRatio: 0.34,
        dampingLossFactor: 0.002,
        thermalConductivityWmK: 120
      }
    ],
    nodes: [
      { id: "node-in", label: "Inlet", role: "inlet", x: 80, y: 160 },
      { id: "node-out", label: "Outlet", role: "outlet", x: 520, y: 160 }
    ],
    segments: [
      {
        id: "seg-main",
        label: "Main bore",
        fromNodeId: "node-in",
        toNodeId: "node-out",
        profile: "cylinder",
        lengthMeters: 1,
        inletRadiusMeters: 0.012,
        outletRadiusMeters: 0.012,
        wallThicknessMeters: 0.0006,
        materialId: "brass",
        roughnessMeters: 0.0000015,
        surfaceFinish: "smooth",
        surface: createDefaultVectorSurface()
      }
    ],
    emitters: [
      {
        id: "em-main",
        label: "Pressure emitter",
        nodeId: "node-in",
        direction: "forward",
        excitationType: "pressure",
        pressurePa: 120,
        flowRateM3S: 0.002,
        frequencyHz: 220,
        enabled: true,
        continuous: true,
        airflowKeyBinding: " ",
        airflowPressed: false,
        accelerationCurve: "ease-in",
        stopCurve: "ease-out",
        accelerationMs: 120,
        stopMs: 160,
        attackEnvelope: [{ timeMs: 0, value: 0 }, { timeMs: 120, value: 1 }],
        releaseEnvelope: [{ timeMs: 0, value: 1 }, { timeMs: 160, value: 0 }]
      }
    ],
    valves: [],
    mechanicalParts: [],
    timeline: {
      durationSeconds: 4,
      currentTimeSeconds: 0,
      loop: false,
      tracks: [],
      sirenRotors: [],
      doppler: {
        enabled: false,
        referenceFrequencyHz: 440,
        sourceVelocityMS: 0,
        observerVelocityMS: 0
      }
    },
    solverSettings: {
      backend: "webster-1d",
      minFrequencyHz: 40,
      maxFrequencyHz: 4000,
      sampleCount: 256,
      sliceCountPerMeter: 24,
      accuracyMode: "balanced",
      executionMode: "direct",
      calibration: {
        enabled: false,
        measuredFirstModeHz: 86,
        datasetId: "",
        datasetBlend: 0
      }
    }
  };
  design.timeline = createDefaultTimeline(design);
  design.scene = createDefaultScene();
  return design;
}
