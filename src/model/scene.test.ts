import { computePropagation, createDefaultScene } from "./scene";

describe("acoustic scene propagation", () => {
  it("raises pitch for an approaching source and lowers it for a receding one", () => {
    const approaching = computePropagation({ ...createDefaultScene(), sourceVelocityMS: 30 }, 343, 0.4);
    const receding = computePropagation({ ...createDefaultScene(), sourceVelocityMS: -30 }, 343, 0.4);
    expect(approaching.dopplerRatio).toBeGreaterThan(1);
    expect(receding.dopplerRatio).toBeLessThan(1);
  });

  it("attenuates and darkens with distance and adds reverb", () => {
    const near = computePropagation({ ...createDefaultScene(), listenerDistanceMeters: 5 }, 343, 0.4);
    const far = computePropagation({ ...createDefaultScene(), listenerDistanceMeters: 120 }, 343, 0.4);
    expect(far.distanceGain).toBeLessThan(near.distanceGain);
    expect(far.airCutoffHz).toBeLessThan(near.airCutoffHz);
    expect(far.reverbAmount).toBeGreaterThan(near.reverbAmount);
  });

  it("pans with azimuth and adds wind with wind speed", () => {
    const left = computePropagation({ ...createDefaultScene(), listenerAzimuthDeg: -60 }, 343, 0.4);
    const right = computePropagation({ ...createDefaultScene(), listenerAzimuthDeg: 60 }, 343, 0.4);
    expect(left.pan).toBeLessThan(0);
    expect(right.pan).toBeGreaterThan(0);
    expect(computePropagation({ ...createDefaultScene(), windSpeedMS: 15 }, 343, 0.4).windLevel).toBeGreaterThan(0);
  });
});
