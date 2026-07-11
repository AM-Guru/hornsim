import { createStraightHornDesign } from "../model/factory";
import { deriveBoreProfile, sampleBoreProfile } from "./boreProfile";

describe("deriveBoreProfile", () => {
  it("returns authored control points when they carry real shape", () => {
    const segment = { ...createStraightHornDesign().segments[0] };
    segment.surface = {
      ...segment.surface,
      controlPoints: [
        { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.01 },
        { xMeters: 0.5, yMeters: 0, zMeters: 0, radiusMeters: 0.03 }
      ]
    };

    const profile = deriveBoreProfile(segment);

    expect(profile).toHaveLength(2);
    expect(profile[1].radiusMeters).toBeCloseTo(0.03);
  });

  it("synthesizes a rising exponential bore from flat control points", () => {
    const segment = { ...createStraightHornDesign().segments[0], profile: "exponential" as const, outletRadiusMeters: 0.09 };

    const profile = deriveBoreProfile(segment);

    expect(profile.length).toBeGreaterThan(2);
    expect(profile[0].radiusMeters).toBeCloseTo(segment.inletRadiusMeters);
    expect(profile[profile.length - 1].radiusMeters).toBeCloseTo(0.09);
    // Exponential growth is monotonic and concave-up in radius.
    for (let i = 1; i < profile.length; i += 1) {
      expect(profile[i].radiusMeters).toBeGreaterThan(profile[i - 1].radiusMeters);
    }
  });

  it("keeps a cylinder flat", () => {
    const profile = deriveBoreProfile(createStraightHornDesign().segments[0]);
    const radii = profile.map((point) => point.radiusMeters);
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(1e-6);
  });

  it("smoothly samples a bore and differs from the linear reading when curved", () => {
    const segment = { ...createStraightHornDesign().segments[0] };
    segment.surface = {
      ...segment.surface,
      interpolation: "catmull-rom",
      controlPoints: [
        { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 },
        { xMeters: 0.5, yMeters: 0, zMeters: 0, radiusMeters: 0.05 },
        { xMeters: 1, yMeters: 0, zMeters: 0, radiusMeters: 0.02 }
      ]
    };
    const linearSegment = { ...segment, surface: { ...segment.surface, interpolation: "linear" as const } };

    const smooth = sampleBoreProfile(segment, 40);
    const linear = sampleBoreProfile(linearSegment, 40);

    expect(smooth.length).toBe(41);
    expect(smooth.every((point) => point.radiusMeters > 0)).toBe(true);
    // A Catmull-Rom curve overshoots/rounds the corner, so at least one sample
    // differs from the straight-line reading.
    const differs = smooth.some((point, index) => Math.abs(point.radiusMeters - linear[index].radiusMeters) > 0.001);
    expect(differs).toBe(true);
  });
});
