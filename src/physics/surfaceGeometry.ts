import type { SimulationDimensionality, VectorSurface } from "../model/types";

export interface VectorSurfaceStats {
  dimensionality: SimulationDimensionality;
  controlPointCount: number;
  estimatedPatchCount: number;
  boundingBoxMeters: {
    x: number;
    y: number;
    z: number;
  };
}

export function createDefaultVectorSurface(): VectorSurface {
  return {
    dimensionality: "one-d",
    interpolation: "linear",
    controlPoints: [
      { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 },
      { xMeters: 1, yMeters: 0, zMeters: 0, radiusMeters: 0.012 }
    ],
    radialSegments: 8,
    axialSegments: 16,
    sweepAngleDegrees: 360,
    extrusionDepthMeters: 0,
    bevelRadiusMeters: 0,
    curveTension: 0.5
  };
}

export function estimateVectorSurfaceStats(surface: VectorSurface): VectorSurfaceStats {
  const xs = surface.controlPoints.map((point) => point.xMeters);
  const ys = surface.controlPoints.map((point) => point.yMeters + point.radiusMeters);
  const zs = surface.controlPoints.map((point) => point.zMeters);
  const span = (values: number[]) => Math.max(...values, 0) - Math.min(...values, 0);
  return {
    dimensionality: surface.dimensionality,
    controlPointCount: surface.controlPoints.length,
    estimatedPatchCount: surface.dimensionality === "one-d" ? 0 : Math.max(1, surface.radialSegments) * Math.max(1, surface.axialSegments),
    boundingBoxMeters: {
      x: span(xs),
      y: span(ys),
      z: Math.max(span(zs), surface.extrusionDepthMeters)
    }
  };
}
