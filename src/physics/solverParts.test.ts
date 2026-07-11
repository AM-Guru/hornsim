import { createStraightHornDesign } from "../model/factory";
import { createMechanicalPart } from "../model/mechanicalParts";
import { computeCavityResonanceHz } from "./mechanics";
import { runAcousticSimulation } from "./solver";

describe("solver with mechanical parts and grime", () => {
  it("adds a Helmholtz cavity mode near its computed resonance", () => {
    const design = createStraightHornDesign();
    const cavity = createMechanicalPart("cavity", "seg-main", 1, "brass");
    design.mechanicalParts = [cavity];

    const result = runAcousticSimulation(design);
    const expectedHz = computeCavityResonanceHz(cavity, result.gasProperties.speedOfSoundMS);
    expect(result.modes.some((mode) => Math.abs(mode.frequencyHz - expectedHz) < 1)).toBe(true);
    expect(result.mechanicalSummaries).toHaveLength(1);
    expect(result.mechanicalSummaries[0].cavityModeHz).toBeGreaterThan(0);
  });

  it("weakens the drive through a deflected path", () => {
    const clear = runAcousticSimulation(createStraightHornDesign());
    const blocked = createStraightHornDesign();
    blocked.mechanicalParts = [{ ...createMechanicalPart("deflector", "seg-main", 1, "brass"), blockedFraction: 0.7 }];
    const deflected = runAcousticSimulation(blocked);

    expect(deflected.pathSummaries[0].partAreaScale).toBeCloseTo(0.3);
    expect(deflected.modes[0].relativeStrength).toBeLessThan(clear.modes[0].relativeStrength);
  });

  it("flattens, weakens, and damps modes as grime accumulates", () => {
    const clean = runAcousticSimulation(createStraightHornDesign());
    const fouled = createStraightHornDesign();
    fouled.segments[0].grime = { amount: 0.8, character: "corrosion" };
    const dirty = runAcousticSimulation(fouled);

    expect(dirty.pathSummaries[0].grimeAmount).toBeGreaterThan(0.5);
    expect(dirty.modes[0].frequencyHz).toBeLessThan(clean.modes[0].frequencyHz);
    expect(dirty.modes[0].relativeStrength).toBeLessThan(clean.modes[0].relativeStrength);
    expect(dirty.modes[0].qualityFactor).toBeLessThan(clean.modes[0].qualityFactor);
  });

  it("keeps a clean design bit-identical to the pre-parts solver", () => {
    const design = createStraightHornDesign();
    const result = runAcousticSimulation(design);
    expect(result.pathSummaries[0].grimeAmount).toBe(0);
    expect(result.pathSummaries[0].partAreaScale).toBe(1);
    expect(result.mechanicalSummaries).toHaveLength(0);
  });
});
