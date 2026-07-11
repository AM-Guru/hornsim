import type { AcousticSegment } from "../model/types";

export interface SegmentSlice {
  index: number;
  centerMeters: number;
  radiusMeters: number;
  areaM2: number;
}

export function radiusAt(segment: AcousticSegment, t: number): number {
  if (segment.profile === "exponential") {
    const start = Math.max(segment.inletRadiusMeters, 0.000001);
    const end = Math.max(segment.outletRadiusMeters, 0.000001);
    return start * Math.pow(end / start, t);
  }

  if (segment.profile === "bell") {
    const eased = t * t * (3 - 2 * t);
    return segment.inletRadiusMeters + (segment.outletRadiusMeters - segment.inletRadiusMeters) * eased;
  }

  if (segment.profile === "chamber") {
    return Math.max(segment.inletRadiusMeters, segment.outletRadiusMeters);
  }

  if (segment.profile === "cone") {
    return segment.inletRadiusMeters + (segment.outletRadiusMeters - segment.inletRadiusMeters) * t;
  }

  return segment.inletRadiusMeters;
}

export function discretizeSegment(segment: AcousticSegment, sliceCount: number): SegmentSlice[] {
  return Array.from({ length: sliceCount }, (_, index) => {
    const t = (index + 0.5) / sliceCount;
    const radiusMeters = radiusAt(segment, t);
    return {
      index,
      centerMeters: segment.lengthMeters * t,
      radiusMeters,
      areaM2: Math.PI * radiusMeters * radiusMeters
    };
  });
}
