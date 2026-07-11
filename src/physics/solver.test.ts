import { createStraightHornDesign } from "../model/factory";
import { discretizeSegment } from "./geometry";
import { getCalibrationDataset } from "./calibrationDatasets";
import { runAcousticSimulation } from "./solver";

describe("Wave 1 acoustic solver", () => {
  it("discretizes a cone with monotonically increasing radius", () => {
    const design = createStraightHornDesign();
    const segment = { ...design.segments[0], profile: "cone" as const, outletRadiusMeters: 0.04 };

    const slices = discretizeSegment(segment, 4);

    expect(slices).toHaveLength(4);
    expect(slices[0].radiusMeters).toBeLessThan(slices[3].radiusMeters);
    expect(slices.every((slice) => slice.areaM2 > 0)).toBe(true);
  });

  it("finds the first open-closed resonance near quarter-wave expectation", () => {
    const design = createStraightHornDesign();
    design.segments[0].lengthMeters = 1;

    const result = runAcousticSimulation(design);
    const first = result.modes[0].frequencyHz;

    expect(first).toBeGreaterThan(80);
    expect(first).toBeLessThan(90);
  });

  it("raises the fundamental as the bore flares in the 1D solver", () => {
    const cylinder = createStraightHornDesign();
    cylinder.segments[0].lengthMeters = 1;

    const cone = createStraightHornDesign();
    cone.segments[0].lengthMeters = 1;
    cone.segments[0].profile = "cone";
    cone.segments[0].outletRadiusMeters = 0.09;
    cone.segments[0].surface.controlPoints = [
      { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 },
      { xMeters: 1, yMeters: 0, zMeters: 0, radiusMeters: 0.09 }
    ];

    const cylinderFirst = runAcousticSimulation(cylinder).modes[0].frequencyHz;
    const coneFirst = runAcousticSimulation(cone).modes[0].frequencyHz;

    // A strongly flared bore approaches the cone half-wave limit (c/2L),
    // roughly an octave above the cylinder quarter-wave (c/4L).
    expect(coneFirst).toBeGreaterThan(cylinderFirst * 1.5);
    expect(coneFirst).toBeLessThan(cylinderFirst * 2.05);
  });

  it("shifts odd-harmonic spacing toward full harmonics as the bore flares", () => {
    const cone = createStraightHornDesign();
    cone.segments[0].lengthMeters = 1;
    cone.segments[0].surface.controlPoints = [
      { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 },
      { xMeters: 1, yMeters: 0, zMeters: 0, radiusMeters: 0.12 }
    ];

    const modes = runAcousticSimulation(cone).modes;
    // Near a full cone the second resonance approaches 2× the first (octave
    // overblow) rather than the cylinder's 3× (twelfth).
    const ratio = modes[1].frequencyHz / modes[0].frequencyHz;
    expect(ratio).toBeLessThan(2.6);
  });

  it("returns finite response samples and visible approximation warnings", () => {
    const result = runAcousticSimulation(createStraightHornDesign());

    expect(result.frequencyResponse.length).toBe(256);
    expect(result.frequencyResponse.every((sample) => Number.isFinite(sample.frequencyHz) && Number.isFinite(sample.magnitudeDb))).toBe(true);
    expect(result.warnings).toContain("Wave 1 uses a 1D acoustic approximation; complex 3D flow is not resolved.");
  });

  it("adds branch approximation warnings for multi-path designs", () => {
    const design = createStraightHornDesign();
    design.nodes.push(
      { id: "node-branch", label: "Branch", role: "junction", x: 320, y: 160 },
      { id: "node-out-b", label: "Outlet B", role: "outlet", x: 520, y: 220 }
    );
    design.segments = [
      { ...design.segments[0], id: "seg-a", toNodeId: "node-branch", lengthMeters: 0.5 },
      { ...design.segments[0], id: "seg-b", fromNodeId: "node-branch", toNodeId: "node-out", lengthMeters: 0.4 },
      { ...design.segments[0], id: "seg-c", fromNodeId: "node-branch", toNodeId: "node-out-b", lengthMeters: 0.8 }
    ];

    const result = runAcousticSimulation(design);

    expect(result.pathSummaries).toHaveLength(2);
    expect(result.warnings).toContain("Branch junctions are approximated as pressure-continuous 1D acoustic splits.");
  });

  it("reduces modal strength when a valve is mostly closed", () => {
    const openDesign = createStraightHornDesign();
    openDesign.valves = [{
      id: "valve-1",
      label: "Valve 1",
      segmentId: "seg-main",
      openFraction: 1,
      travelMeters: 0.012,
      transitionMs: 80,
      keyBinding: "1",
      areaCurve: "linear",
      pressed: true
    }];
    const closedDesign = structuredClone(openDesign);
    closedDesign.valves[0].openFraction = 0.1;

    expect(runAcousticSimulation(closedDesign).modes[0].relativeStrength).toBeLessThan(runAcousticSimulation(openDesign).modes[0].relativeStrength);
  });

  it("includes material resonance summaries in simulation output", () => {
    const result = runAcousticSimulation(createStraightHornDesign());

    expect(result.materialSummaries[0]).toMatchObject({ segmentId: "seg-main", materialId: "brass" });
    expect(result.materialSummaries[0].wallResonanceHz).toBeGreaterThan(0);
  });

  it("uses high accuracy profile metadata and denser response sampling", () => {
    const design = createStraightHornDesign();
    design.solverSettings.accuracyMode = "high";

    const result = runAcousticSimulation(design);

    expect(result.performance.accuracyMode).toBe("high");
    expect(result.performance.sampleCount).toBeGreaterThan(256);
    expect(result.frequencyResponse).toHaveLength(result.performance.sampleCount);
    expect(result.performance.elapsedMs).toBeGreaterThanOrEqual(0);
  });

  it("calibrates modeled modes to a measured first mode", () => {
    const design = createStraightHornDesign();
    design.solverSettings.calibration = { enabled: true, measuredFirstModeHz: 120 };

    const result = runAcousticSimulation(design);

    expect(result.modes[0].frequencyHz).toBeCloseTo(120, 4);
    expect(result.performance.calibrationFactor).toBeGreaterThan(1);
    expect(result.assumptions).toContain("Measured/reference calibration scales modal frequencies after backend corrections.");
  });

  it("projects 3D vector surfaces through the current 1D solver", () => {
    const design = createStraightHornDesign();
    design.segments[0].surface.dimensionality = "three-d";

    const result = runAcousticSimulation(design);

    expect(result.assumptions).toContain("2D/3D vector surfaces are stored for mesh solvers and projected to equivalent 1D acoustic paths in this solver.");
  });

  it("runs the 2D FDTD hybrid backend with grid diagnostics", () => {
    const design = createHybridDesign();

    const result = runAcousticSimulation(design);

    expect(result.performance.backend).toBe("fdtd-2d-hybrid");
    expect(result.performance.gridCellCount).toBeGreaterThan(0);
    expect(result.performance.courantNumber).toBeGreaterThan(0);
    expect(result.performance.courantNumber).toBeLessThanOrEqual(0.45);
    expect(result.performance.timeStepSeconds).toBeGreaterThan(0);
    expect(result.assumptions).toContain("2D FDTD/Webster hybrid backend resolves axisymmetric pressure-grid corrections.");
    expect(result.assumptions).not.toContain("2D/3D vector surfaces are stored for mesh solvers and projected to equivalent 1D acoustic paths in this solver.");
  });

  it("applies hybrid geometry corrections before measured calibration", () => {
    const design = createHybridDesign();
    design.solverSettings.calibration = { enabled: true, measuredFirstModeHz: 140 };

    const result = runAcousticSimulation(design);

    expect(result.modes[0].frequencyHz).toBeCloseTo(140, 4);
    expect(result.performance.backend).toBe("fdtd-2d-hybrid");
    expect(result.performance.hybridFrequencyScale).toBeLessThan(1);
    // The transfer-matrix base can sit above or below the target, so the factor
    // may be <1; what matters is that calibration lands the first mode on target.
    expect(result.performance.calibrationFactor).toBeGreaterThan(0);
  });

  it("runs the 3D mesh FEM backend with mesh diagnostics", () => {
    const design = createMeshDesign();

    const result = runAcousticSimulation(design);

    expect(result.performance.backend).toBe("mesh-3d-fem");
    expect(result.performance.meshNodeCount).toBeGreaterThan(0);
    expect(result.performance.meshElementCount).toBeGreaterThan(0);
    expect(result.performance.meshVolumeMeters3).toBeGreaterThan(0);
    expect(result.performance.femFrequencyScale).not.toBeCloseTo(1, 4);
    expect(result.performance.femStructuralDamping).toBeGreaterThan(0);
    expect(result.assumptions).toContain("3D mesh FEM backend applies coarse structural-acoustic modal corrections from 3D vector surfaces.");
    expect(result.assumptions).not.toContain("2D/3D vector surfaces are stored for mesh solvers and projected to equivalent 1D acoustic paths in this solver.");
  });

  it("applies dataset calibration after 3D mesh corrections", () => {
    const design = createMeshDesign();
    design.solverSettings.calibration = {
      enabled: true,
      measuredFirstModeHz: 90,
      datasetId: "cal-nathan-k5la",
      datasetBlend: 1
    };
    const dataset = getCalibrationDataset("cal-nathan-k5la");

    const result = runAcousticSimulation(design);

    expect(result.modes[0].frequencyHz).toBeCloseTo(dataset?.firstModeHz ?? 0, 4);
    expect(result.performance.calibrationDatasetId).toBe("cal-nathan-k5la");
    expect(result.performance.calibrationTargetHz).toBeCloseTo(dataset?.firstModeHz ?? 0);
    expect(result.performance.calibrationErrorCents).not.toBe(0);
  });

  it("uses active airflow state to scale modal drive strength", () => {
    const inactive = createStraightHornDesign();
    inactive.emitters[0].continuous = false;
    inactive.emitters[0].airflowPressed = false;
    const active = structuredClone(inactive);
    active.emitters[0].airflowPressed = true;

    expect(runAcousticSimulation(active).modes[0].relativeStrength).toBeGreaterThan(
      runAcousticSimulation(inactive).modes[0].relativeStrength
    );
  });

  it("includes evaluated timeline siren and doppler preview in simulation output", () => {
    const design = createStraightHornDesign();
    design.timeline.doppler = {
      enabled: true,
      referenceFrequencyHz: 600,
      sourceVelocityMS: 25,
      observerVelocityMS: 0
    };
    design.timeline.sirenRotors = [
      {
        id: "rotor-main",
        label: "Rotor",
        segmentId: "seg-main",
        enabled: true,
        ports: 10,
        blades: 10,
        rpm: 3000,
        keyBinding: "R",
        pressed: false,
        accelerationMs: 500,
        stopMs: 500,
        motionCurve: "ease-in-out"
      }
    ];

    const result = runAcousticSimulation(design);

    expect(result.timelinePreview.sirenRotorFrequenciesHz["rotor-main"]).toBeCloseTo(500);
    expect(result.timelinePreview.doppler.shiftedFrequencyHz).toBeGreaterThan(600);
    expect(result.assumptions).toContain("Timeline automation, siren rotor pass tones, and Doppler shift are preview calculations layered onto the acoustic solve.");
  });
});

function createHybridDesign() {
  const design = createStraightHornDesign();
  design.solverSettings.backend = "fdtd-2d-hybrid";
  design.solverSettings.sliceCountPerMeter = 12;
  design.segments[0] = {
    ...design.segments[0],
    profile: "bell",
    outletRadiusMeters: 0.09,
    surface: {
      ...design.segments[0].surface,
      dimensionality: "two-d-axisymmetric",
      radialSegments: 6,
      axialSegments: 12,
      controlPoints: [
        { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 },
        { xMeters: 0.55, yMeters: 0, zMeters: 0, radiusMeters: 0.035 },
        { xMeters: 1, yMeters: 0, zMeters: 0, radiusMeters: 0.09 }
      ]
    }
  };
  return design;
}

function createMeshDesign() {
  const design = createStraightHornDesign();
  design.solverSettings.backend = "mesh-3d-fem";
  design.solverSettings.sliceCountPerMeter = 12;
  design.segments[0] = {
    ...design.segments[0],
    profile: "bell",
    lengthMeters: 0.85,
    outletRadiusMeters: 0.09,
    wallThicknessMeters: 0.0015,
    surface: {
      ...design.segments[0].surface,
      dimensionality: "three-d",
      radialSegments: 6,
      axialSegments: 10,
      sweepAngleDegrees: 300,
      extrusionDepthMeters: 0.14,
      bevelRadiusMeters: 0.002,
      controlPoints: [
        { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 },
        { xMeters: 0.35, yMeters: 0.008, zMeters: 0.02, radiusMeters: 0.028 },
        { xMeters: 0.85, yMeters: 0, zMeters: 0.04, radiusMeters: 0.09 }
      ]
    }
  };
  return design;
}
