import { createStraightHornDesign } from "../model/factory";
import { createMechanicalPart } from "../model/mechanicalParts";
import { createValveComponentLayer } from "../model/valves";
import { runAcousticSimulation } from "../physics/solver";
import { deriveHornVoice } from "./brass";

describe("horn voice with parts and grime", () => {
  it("adds fan blade-pass partials on top of the horn modes", () => {
    const design = createStraightHornDesign();
    design.mechanicalParts = [{ ...createMechanicalPart("fan", "seg-main", 1, "brass"), keyBinding: "", rpm: 3000, bladeCount: 6 }];
    const voice = deriveHornVoice(runAcousticSimulation(design), design, 1);
    // 3000/60 × 6 = 300 Hz pass tone.
    expect(voice.partials.some((partial) => Math.abs(partial.frequencyHz - 300) < 1)).toBe(true);
    // The horn's own modes are still voiced (a fan does not replace the horn).
    expect(voice.partials.length).toBeGreaterThan(6);
  });

  it("warbles the tone when a whistle ball is circulating", () => {
    const clean = createStraightHornDesign();
    const whistle = createStraightHornDesign();
    whistle.mechanicalParts = [{ ...createMechanicalPart("ball-whistle", "seg-main", 1, "brass"), keyBinding: "" }];

    const still = deriveHornVoice(runAcousticSimulation(clean), clean, 1);
    const warbling = deriveHornVoice(runAcousticSimulation(whistle), whistle, 1);
    expect(still.modulationDepth).toBe(0);
    expect(warbling.modulationDepth).toBeGreaterThan(0.3);
    expect(warbling.modulationRateHz).toBeGreaterThan(0);
  });

  it("adds noise, widens detune, and dulls the voice as grime grows", () => {
    const clean = createStraightHornDesign();
    const fouled = createStraightHornDesign();
    fouled.segments[0].grime = { amount: 0.9, character: "corrosion" };

    const cleanVoice = deriveHornVoice(runAcousticSimulation(clean), clean, 1);
    const dirtyVoice = deriveHornVoice(runAcousticSimulation(fouled), fouled, 1);
    expect(dirtyVoice.extraNoiseLevel).toBeGreaterThan(cleanVoice.extraNoiseLevel);
    expect(dirtyVoice.detuneSpreadCents).toBeGreaterThan(cleanVoice.detuneSpreadCents);
    expect(dirtyVoice.brightness).toBeLessThan(cleanVoice.brightness);
  });

  it("hisses through a closed metal-on-metal valve but not a gasketed one", () => {
    const metal = createStraightHornDesign();
    metal.valves = [{
      id: "valve-1", label: "Valve 1", segmentId: "seg-main", openFraction: 0.4, travelMeters: 0.01,
      transitionMs: 90, keyBinding: "1", areaCurve: "linear", pressed: false,
      components: [createValveComponentLayer("body", "brass", 1)]
    }];
    const gasketed = structuredClone(metal);
    gasketed.materials.push({ id: "nitrile", name: "Nitrile", category: "rubber", densityKgM3: 1000, youngsModulusPa: 1e7, poissonRatio: 0.49, dampingLossFactor: 0.12, thermalConductivityWmK: 0.25 });
    gasketed.valves[0].components = [createValveComponentLayer("body", "brass", 1), createValveComponentLayer("seal", "nitrile", 1)];

    const metalVoice = deriveHornVoice(runAcousticSimulation(metal), metal, 1);
    const gasketVoice = deriveHornVoice(runAcousticSimulation(gasketed), gasketed, 1);
    expect(metalVoice.leakNoiseLevel).toBeGreaterThan(0);
    expect(gasketVoice.leakNoiseLevel).toBeLessThan(metalVoice.leakNoiseLevel);
  });

  it("pumps the voice with a piston's cycle", () => {
    const design = createStraightHornDesign();
    design.mechanicalParts = [{ ...createMechanicalPart("piston", "seg-main", 1, "brass"), keyBinding: "", cycleRateHz: 6 }];
    const voice = deriveHornVoice(runAcousticSimulation(design), design, 1);
    expect(voice.modulationRateHz).toBe(6);
    expect(voice.modulationDepth).toBeGreaterThan(0);
  });
});
