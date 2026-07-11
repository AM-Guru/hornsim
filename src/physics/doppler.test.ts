import { calculateDopplerShift } from "./doppler";

describe("doppler preview", () => {
  it("raises observed frequency when the source moves toward the observer", () => {
    const preview = calculateDopplerShift({
      emittedFrequencyHz: 1000,
      speedOfSoundMS: 340,
      sourceVelocityMS: 34,
      observerVelocityMS: 0
    });

    expect(preview.shiftedFrequencyHz).toBeGreaterThan(1000);
    expect(preview.ratio).toBeGreaterThan(1);
    expect(preview.cents).toBeGreaterThan(0);
  });

  it("lowers observed frequency when the source moves away from the observer", () => {
    const preview = calculateDopplerShift({
      emittedFrequencyHz: 1000,
      speedOfSoundMS: 340,
      sourceVelocityMS: -34,
      observerVelocityMS: 0
    });

    expect(preview.shiftedFrequencyHz).toBeLessThan(1000);
    expect(preview.ratio).toBeLessThan(1);
    expect(preview.cents).toBeLessThan(0);
  });

  it("keeps the calculation finite near the speed of sound", () => {
    const preview = calculateDopplerShift({
      emittedFrequencyHz: 440,
      speedOfSoundMS: 340,
      sourceVelocityMS: 500,
      observerVelocityMS: 0
    });

    expect(Number.isFinite(preview.shiftedFrequencyHz)).toBe(true);
    expect(preview.shiftedFrequencyHz).toBeGreaterThan(0);
  });
});
