import { createStraightHornDesign } from "../model/factory";
import { computeCalibrationFactor, resolveSolverProfile } from "./solverProfiles";

describe("solver profiles", () => {
  it("scales sample and slice counts by accuracy mode", () => {
    const design = createStraightHornDesign();

    const fast = resolveSolverProfile({ ...design.solverSettings, accuracyMode: "fast" });
    const high = resolveSolverProfile({ ...design.solverSettings, accuracyMode: "high" });

    expect(fast.sampleCount).toBeLessThan(high.sampleCount);
    expect(fast.sliceCountPerMeter).toBeLessThan(high.sliceCountPerMeter);
    expect(high.accuracyMode).toBe("high");
  });

  it("computes a calibration factor from measured first mode", () => {
    const design = createStraightHornDesign();
    const profile = resolveSolverProfile({
      ...design.solverSettings,
      calibration: { enabled: true, measuredFirstModeHz: 100 }
    });

    expect(profile.calibration.enabled).toBe(true);
    expect(profile.calibration.measuredFirstModeHz).toBe(100);
  });

  it("returns unity calibration when calibration is disabled", () => {
    expect(computeCalibrationFactor(86, { enabled: false, measuredFirstModeHz: 120 })).toBe(1);
  });
});
