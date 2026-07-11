import { evaluateControlCurve } from "./controlCurves";

describe("control curves", () => {
  it("evaluates linear and eased control curves", () => {
    expect(evaluateControlCurve("linear", 0.5)).toBeCloseTo(0.5);
    expect(evaluateControlCurve("ease-in", 0.5)).toBeLessThan(evaluateControlCurve("ease-out", 0.5));
    expect(evaluateControlCurve("quick-start", 0.25)).toBeGreaterThan(0.25);
  });

  it("clamps curve progress to the 0 to 1 range", () => {
    expect(evaluateControlCurve("linear", -1)).toBe(0);
    expect(evaluateControlCurve("linear", 2)).toBe(1);
  });
});
