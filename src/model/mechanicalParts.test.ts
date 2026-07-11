import { createMechanicalPart, getNextPartIndex, isMovingPartKind, partBaseRateHz, setPartPressed } from "./mechanicalParts";
import { isPartEngaged } from "../physics/mechanics";

describe("mechanical parts model", () => {
  it("creates kind-appropriate defaults", () => {
    const fan = createMechanicalPart("fan", "seg-main", 1, "brass");
    const turbine = createMechanicalPart("turbine", "seg-main", 1, "brass");
    expect(fan.kind).toBe("fan");
    expect(turbine.bladeCount).toBeGreaterThan(fan.bladeCount);
    expect(turbine.rpm).toBeGreaterThan(fan.rpm);
    expect(fan.segmentId).toBe("seg-main");
    expect(fan.materialId).toBe("brass");
  });

  it("classifies static kinds as non-moving with no key binding", () => {
    expect(isMovingPartKind("deflector")).toBe(false);
    expect(isMovingPartKind("cavity")).toBe(false);
    expect(isMovingPartKind("ball-whistle")).toBe(true);
    expect(createMechanicalPart("cavity", "seg-main", 1, "brass").keyBinding).toBe("");
  });

  it("derives base rates from rpm and cycle rate", () => {
    const fan = { ...createMechanicalPart("fan", "seg-main", 1, "brass"), rpm: 1800 };
    const piston = { ...createMechanicalPart("piston", "seg-main", 1, "brass"), cycleRateHz: 12 };
    expect(partBaseRateHz(fan)).toBeCloseTo(30);
    expect(partBaseRateHz(piston)).toBe(12);
    expect(partBaseRateHz(createMechanicalPart("deflector", "seg-main", 1, "brass"))).toBe(0);
  });

  it("only presses moving parts", () => {
    const fan = createMechanicalPart("fan", "seg-main", 1, "brass");
    const cavity = createMechanicalPart("cavity", "seg-main", 1, "brass");
    expect(setPartPressed(fan, true).pressed).toBe(true);
    expect(setPartPressed(cavity, true).pressed).toBe(false);
  });

  it("computes the next id index per kind", () => {
    const parts = [createMechanicalPart("fan", "seg-main", 1, "brass"), createMechanicalPart("fan", "seg-main", 2, "brass")];
    expect(getNextPartIndex(parts, "fan")).toBe(3);
    expect(getNextPartIndex(parts, "cavity")).toBe(1);
  });
});

describe("part engagement defaults", () => {
  it("free-runs a freshly added fan so it is audible immediately", () => {
    const fan = createMechanicalPart("fan", "seg-main", 1, "brass");
    expect(fan.keyBinding).toBe("");
    expect(isPartEngaged(fan)).toBe(true);
  });

  it("gates a part behind its key only once a key is bound", () => {
    const fan = { ...createMechanicalPart("fan", "seg-main", 1, "brass"), keyBinding: "f" };
    expect(isPartEngaged(fan)).toBe(false);
    expect(isPartEngaged({ ...fan, pressed: true })).toBe(true);
  });
});
