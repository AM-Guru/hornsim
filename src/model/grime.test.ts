import { aggregateGrime, grimeDampingAdd, grimeDetuneSpreadCents, grimeFrequencyScale, grimeNoiseLevel, resolveGrime } from "./grime";

describe("grime model", () => {
  it("resolves a missing grime setting to factory-clean", () => {
    expect(resolveGrime(undefined)).toEqual({ amount: 0, character: "dust" });
  });

  it("clamps out-of-range amounts", () => {
    expect(resolveGrime({ amount: 4, character: "dust" }).amount).toBe(1);
    expect(resolveGrime({ amount: -1, character: "dust" }).amount).toBe(0);
  });

  it("is silent and lossless when clean", () => {
    expect(grimeDampingAdd(undefined)).toBe(0);
    expect(grimeNoiseLevel(undefined)).toBe(0);
    expect(grimeDetuneSpreadCents(undefined)).toBe(0);
    expect(grimeFrequencyScale(undefined)).toBe(1);
  });

  it("adds damping, noise, detune, and pitch drop as grime grows", () => {
    const light = { amount: 0.2, character: "corrosion" as const };
    const heavy = { amount: 0.9, character: "corrosion" as const };
    expect(grimeDampingAdd(heavy)).toBeGreaterThan(grimeDampingAdd(light));
    expect(grimeNoiseLevel(heavy)).toBeGreaterThan(grimeNoiseLevel(light));
    expect(grimeDetuneSpreadCents(heavy)).toBeGreaterThan(grimeDetuneSpreadCents(light));
    expect(grimeFrequencyScale(heavy)).toBeLessThan(grimeFrequencyScale(light));
    expect(grimeFrequencyScale(heavy)).toBeLessThan(1);
  });

  it("weights the aggregate by component size", () => {
    const filthyShort = aggregateGrime([
      { grime: { amount: 1, character: "dust" }, weight: 0.05 },
      { grime: undefined, weight: 2 }
    ]);
    const filthyLong = aggregateGrime([
      { grime: { amount: 1, character: "dust" }, weight: 2 },
      { grime: undefined, weight: 0.05 }
    ]);
    expect(filthyShort.amount).toBeLessThan(filthyLong.amount);
    expect(filthyShort.frequencyScale).toBeGreaterThan(filthyLong.frequencyScale);
  });

  it("returns a clean aggregate for no entries", () => {
    expect(aggregateGrime([]).amount).toBe(0);
    expect(aggregateGrime([]).frequencyScale).toBe(1);
  });
});
