import { createStraightHornDesign } from "../model/factory";
import { deriveGasProperties } from "./gases";
import { buildMesh3DFemModel, computeMesh3DFemCorrection, estimateMesh3DFemModes } from "./mesh3dFem";
import { resolveSolverProfile } from "./solverProfiles";

describe("3D mesh FEM experimental backend", () => {
  it("builds a coarse 3D mesh from three-dimensional vector surfaces", () => {
    const design = createMeshDesign();
    const model = buildMesh3DFemModel(design, resolveSolverProfile(design.solverSettings), deriveGasProperties(design.gas));

    expect(model.activeSegmentIds).toEqual(["seg-main"]);
    expect(model.nodeCount).toBeGreaterThan(0);
    expect(model.elementCount).toBeGreaterThan(0);
    expect(model.nodes.every((node) => Number.isFinite(node.xMeters) && Number.isFinite(node.yMeters) && Number.isFinite(node.zMeters))).toBe(true);
    expect(model.elements.every((element) => element.volumeMeters3 > 0 && element.nodeIds.length >= 4)).toBe(true);
  });

  it("scales mesh density with axial, radial, sweep, and extrusion parameters", () => {
    const coarse = createMeshDesign();
    coarse.segments[0].surface.axialSegments = 4;
    coarse.segments[0].surface.radialSegments = 4;
    coarse.segments[0].surface.sweepAngleDegrees = 90;
    coarse.segments[0].surface.extrusionDepthMeters = 0.04;

    const dense = createMeshDesign();
    dense.segments[0].surface.axialSegments = 12;
    dense.segments[0].surface.radialSegments = 8;
    dense.segments[0].surface.sweepAngleDegrees = 360;
    dense.segments[0].surface.extrusionDepthMeters = 0.18;

    const coarseModel = buildMesh3DFemModel(coarse, resolveSolverProfile(coarse.solverSettings), deriveGasProperties(coarse.gas));
    const denseModel = buildMesh3DFemModel(dense, resolveSolverProfile(dense.solverSettings), deriveGasProperties(dense.gas));

    expect(denseModel.nodeCount).toBeGreaterThan(coarseModel.nodeCount);
    expect(denseModel.elementCount).toBeGreaterThan(coarseModel.elementCount);
    expect(denseModel.volumeMeters3).toBeGreaterThan(coarseModel.volumeMeters3);
  });

  it("computes finite modal corrections and eigen preview modes", () => {
    const design = createMeshDesign();
    const model = buildMesh3DFemModel(design, resolveSolverProfile(design.solverSettings), deriveGasProperties(design.gas));

    const correction = computeMesh3DFemCorrection(model);
    const modes = estimateMesh3DFemModes(model, 4);

    expect(correction.modalFrequencyScale).toBeGreaterThan(0.75);
    expect(correction.modalFrequencyScale).toBeLessThan(1.25);
    expect(Number.isFinite(correction.responseGainDb)).toBe(true);
    expect(correction.structuralDamping).toBeGreaterThan(0);
    expect(modes).toHaveLength(4);
    expect(modes.every((mode) => Number.isFinite(mode.frequencyHz) && mode.frequencyHz > 0)).toBe(true);
  });

  it("reacts to material density, stiffness, and wall thickness", () => {
    const brass = createMeshDesign();
    const heavy = createMeshDesign();
    heavy.segments[0].materialId = "uranium";
    heavy.segments[0].wallThicknessMeters = 0.004;

    const brassCorrection = computeMesh3DFemCorrection(buildMesh3DFemModel(brass, resolveSolverProfile(brass.solverSettings), deriveGasProperties(brass.gas)));
    const heavyCorrection = computeMesh3DFemCorrection(buildMesh3DFemModel(heavy, resolveSolverProfile(heavy.solverSettings), deriveGasProperties(heavy.gas)));

    expect(heavyCorrection.materialFrequencyHz).not.toBeCloseTo(brassCorrection.materialFrequencyHz, 2);
    expect(heavyCorrection.modalFrequencyScale).not.toBeCloseTo(brassCorrection.modalFrequencyScale, 4);
  });
});

function createMeshDesign() {
  const design = createStraightHornDesign();
  design.solverSettings.backend = "mesh-3d-fem";
  design.solverSettings.sliceCountPerMeter = 10;
  design.segments[0] = {
    ...design.segments[0],
    profile: "bell",
    lengthMeters: 0.8,
    inletRadiusMeters: 0.012,
    outletRadiusMeters: 0.085,
    wallThicknessMeters: 0.0014,
    surface: {
      ...design.segments[0].surface,
      dimensionality: "three-d",
      radialSegments: 6,
      axialSegments: 8,
      sweepAngleDegrees: 270,
      extrusionDepthMeters: 0.12,
      bevelRadiusMeters: 0.002,
      controlPoints: [
        { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 },
        { xMeters: 0.35, yMeters: 0.01, zMeters: 0.02, radiusMeters: 0.03 },
        { xMeters: 0.8, yMeters: 0, zMeters: 0.04, radiusMeters: 0.085 }
      ]
    }
  };
  return design;
}
