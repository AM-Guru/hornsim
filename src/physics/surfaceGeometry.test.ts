import { createStraightHornDesign } from "../model/factory";
import { createDefaultVectorSurface, estimateVectorSurfaceStats } from "./surfaceGeometry";

describe("surface geometry metadata", () => {
  it("creates a default one-dimensional vector surface", () => {
    const surface = createDefaultVectorSurface();
    const stats = estimateVectorSurfaceStats(surface);

    expect(surface).toMatchObject({
      bevelRadiusMeters: 0,
      curveTension: 0.5
    });
    expect(stats.dimensionality).toBe("one-d");
    expect(stats.controlPointCount).toBeGreaterThanOrEqual(2);
    expect(stats.estimatedPatchCount).toBe(0);
  });

  it("estimates patch counts for three-dimensional surfaces", () => {
    const design = createStraightHornDesign();
    const surface = {
      ...design.segments[0].surface,
      dimensionality: "three-d" as const,
      radialSegments: 12,
      axialSegments: 24
    };

    expect(estimateVectorSurfaceStats(surface)).toMatchObject({
      dimensionality: "three-d",
      estimatedPatchCount: 288
    });
  });

  it("includes extrusion depth in vector surface bounds", () => {
    const stats = estimateVectorSurfaceStats({
      ...createDefaultVectorSurface(),
      dimensionality: "three-d",
      extrusionDepthMeters: 0.2,
      bevelRadiusMeters: 0.002,
      curveTension: 0.75
    });

    expect(stats.boundingBoxMeters.z).toBeGreaterThan(0);
  });
});
