import { createStraightHornDesign } from "../model/factory";
import { deriveGasProperties } from "./gases";
import { buildFDTDHybridGrid, computeFDTDHybridCorrection, stepFDTDPressureField } from "./fdtdHybrid";
import { resolveSolverProfile } from "./solverProfiles";

describe("FDTD/Webster hybrid backend", () => {
  it("builds an axisymmetric 2D pressure grid from vector surface geometry", () => {
    const design = createHybridDesign();
    const profile = resolveSolverProfile(design.solverSettings);
    const gas = deriveGasProperties(design.gas);

    const grid = buildFDTDHybridGrid(design, profile, gas);

    expect(grid.activeSegmentIds).toEqual(["seg-main"]);
    expect(grid.axialCellCount).toBeGreaterThanOrEqual(12);
    expect(grid.radialCellCount).toBe(6);
    expect(grid.cells).toHaveLength(grid.axialCellCount * grid.radialCellCount);
    expect(grid.cells[0]).toMatchObject({
      segmentId: "seg-main",
      axialIndex: 0,
      radialIndex: 0
    });
    expect(grid.cells.at(-1)?.areaMeters2).toBeGreaterThan(grid.cells[0].areaMeters2);
  });

  it("chooses a stable Courant-limited timestep for the 2D grid", () => {
    const design = createHybridDesign();
    const profile = resolveSolverProfile({ ...design.solverSettings, accuracyMode: "high" });
    const gas = deriveGasProperties(design.gas);

    const grid = buildFDTDHybridGrid(design, profile, gas);

    expect(grid.courantNumber).toBeGreaterThan(0);
    expect(grid.courantNumber).toBeLessThanOrEqual(0.45);
    expect(grid.timeStepSeconds).toBeLessThanOrEqual(0.45 * grid.cellSizeMeters / gas.speedOfSoundMS);
    expect(grid.simulatedDurationSeconds).toBeCloseTo(grid.timeStepSeconds * grid.axialCellCount * 2, 8);
  });

  it("steps a bounded pressure field with finite outlet samples", () => {
    const design = createHybridDesign();
    const profile = resolveSolverProfile(design.solverSettings);
    const gas = deriveGasProperties(design.gas);
    const grid = buildFDTDHybridGrid(design, profile, gas);

    const result = stepFDTDPressureField(grid, 32);

    expect(result.outletPressureSamples).toHaveLength(32);
    expect(result.pressureEnergy).toBeGreaterThan(0);
    expect(Number.isFinite(result.pressureEnergy)).toBe(true);
    expect(Number.isFinite(result.maxAbsPressure)).toBe(true);
    expect(result.maxAbsPressure).toBeLessThan(10);
  });

  it("changes modal correction when bell expansion changes", () => {
    const narrow = createHybridDesign(0.04);
    const wide = createHybridDesign(0.12);
    const narrowGrid = buildFDTDHybridGrid(narrow, resolveSolverProfile(narrow.solverSettings), deriveGasProperties(narrow.gas));
    const wideGrid = buildFDTDHybridGrid(wide, resolveSolverProfile(wide.solverSettings), deriveGasProperties(wide.gas));

    const narrowCorrection = computeFDTDHybridCorrection(narrowGrid);
    const wideCorrection = computeFDTDHybridCorrection(wideGrid);

    expect(narrowCorrection.gridCellCount).toBe(narrowGrid.cells.length);
    expect(wideCorrection.effectiveRadiusGradient).toBeGreaterThan(narrowCorrection.effectiveRadiusGradient);
    expect(wideCorrection.modalFrequencyScale).not.toBeCloseTo(narrowCorrection.modalFrequencyScale, 5);
    expect(Number.isFinite(wideCorrection.responseGainDb)).toBe(true);
  });
});

function createHybridDesign(outletRadiusMeters = 0.09) {
  const design = createStraightHornDesign();
  design.segments[0] = {
    ...design.segments[0],
    profile: "bell",
    outletRadiusMeters,
    surface: {
      ...design.segments[0].surface,
      dimensionality: "two-d-axisymmetric",
      radialSegments: 6,
      axialSegments: 12,
      controlPoints: [
        { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 },
        { xMeters: 0.55, yMeters: 0, zMeters: 0, radiusMeters: Math.max(0.018, outletRadiusMeters * 0.45) },
        { xMeters: 1, yMeters: 0, zMeters: 0, radiusMeters: outletRadiusMeters }
      ]
    }
  };
  design.solverSettings.sliceCountPerMeter = 12;
  return design;
}
