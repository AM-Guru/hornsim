import { createStraightHornDesign } from "../model/factory";
import { createMechanicalPart } from "../model/mechanicalParts";
import { computeBallOrbitRateHz, computeCavityResonanceHz, computeMechanicalContributions } from "./mechanics";

function designWithPart(part: ReturnType<typeof createMechanicalPart>) {
  const design = createStraightHornDesign();
  design.mechanicalParts = [part];
  return design;
}

describe("mechanical part physics", () => {
  it("computes a classic Helmholtz resonance", () => {
    // A 1-liter bottle with a 2 cm-diameter, 5 cm-long neck sits near 120 Hz.
    const cavity = {
      ...createMechanicalPart("cavity", "seg-main", 1, "brass"),
      cavityVolumeM3: 0.001,
      neckRadiusMeters: 0.01,
      neckLengthMeters: 0.05
    };
    const frequencyHz = computeCavityResonanceHz(cavity, 343);
    expect(frequencyHz).toBeGreaterThan(100);
    expect(frequencyHz).toBeLessThan(140);
    // A bigger cavity resonates lower.
    expect(computeCavityResonanceHz({ ...cavity, cavityVolumeM3: 0.004 }, 343)).toBeLessThan(frequencyHz);
  });

  it("orbits the whistle ball faster with more airflow and clamps the rate", () => {
    const ball = createMechanicalPart("ball-whistle", "seg-main", 1, "brass");
    const slow = computeBallOrbitRateHz(ball, 0.001, 0.01);
    const fast = computeBallOrbitRateHz(ball, 0.01, 0.01);
    expect(fast).toBeGreaterThan(slow);
    expect(computeBallOrbitRateHz(ball, 100, 0.001)).toBeLessThanOrEqual(60);
    expect(computeBallOrbitRateHz(ball, 0, 0.01)).toBe(0);
  });

  it("gives fans a blade pass tone and turbines a brighter, denser whine", () => {
    const fan = { ...createMechanicalPart("fan", "seg-main", 1, "brass"), keyBinding: "", rpm: 1800, bladeCount: 6 };
    const turbine = { ...createMechanicalPart("turbine", "seg-main", 1, "brass"), keyBinding: "", rpm: 9000, bladeCount: 18 };
    const [fanOut] = computeMechanicalContributions(designWithPart(fan), 343);
    const [turbineOut] = computeMechanicalContributions(designWithPart(turbine), 343);
    expect(fanOut.passToneHz).toBeCloseTo(180); // 1800/60 × 6
    expect(turbineOut.passToneHz).toBeCloseTo(2700); // 9000/60 × 18
    expect(turbineOut.harmonicRolloff).toBeLessThan(fanOut.harmonicRolloff);
  });

  it("keeps a key-bound part silent until pressed", () => {
    const fan = { ...createMechanicalPart("fan", "seg-main", 1, "brass"), keyBinding: "f", pressed: false };
    const [idle] = computeMechanicalContributions(designWithPart(fan), 343);
    const [running] = computeMechanicalContributions(designWithPart({ ...fan, pressed: true }), 343);
    expect(idle.passToneHz).toBe(0);
    expect(running.passToneHz).toBeGreaterThan(0);
  });

  it("models a deflector as blocked area plus turbulence noise", () => {
    const deflector = { ...createMechanicalPart("deflector", "seg-main", 1, "brass"), blockedFraction: 0.6 };
    const [out] = computeMechanicalContributions(designWithPart(deflector), 343);
    expect(out.areaScale).toBeCloseTo(0.4);
    expect(out.broadbandLevel).toBeGreaterThan(0);
  });

  it("gives pistons and whistle balls an amplitude modulation", () => {
    const piston = { ...createMechanicalPart("piston", "seg-main", 1, "brass"), keyBinding: "", cycleRateHz: 8 };
    const ball = { ...createMechanicalPart("ball-whistle", "seg-main", 1, "brass"), keyBinding: "" };
    const [pistonOut] = computeMechanicalContributions(designWithPart(piston), 343);
    const [ballOut] = computeMechanicalContributions(designWithPart(ball), 343);
    expect(pistonOut.modulationRateHz).toBe(8);
    expect(pistonOut.modulationDepth).toBeGreaterThan(0);
    expect(ballOut.modulationRateHz).toBeGreaterThan(0);
    expect(ballOut.modulationDepth).toBeGreaterThan(0.3);
  });

  it("honors timeline rate overrides", () => {
    const fan = { ...createMechanicalPart("fan", "seg-main", 1, "brass"), keyBinding: "", rpm: 1800, bladeCount: 6 };
    const design = designWithPart(fan);
    const [overridden] = computeMechanicalContributions(design, 343, { [fan.id]: 60 });
    expect(overridden.passToneHz).toBeCloseTo(360); // 60 rev/s × 6 blades
  });
});
