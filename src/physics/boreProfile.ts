import type { AcousticSegment, SegmentProfile, VectorControlPoint } from "../model/types";

const SMOOTH_SAMPLE_COUNT = 6;
const MIN_RADIUS_METERS = 0.0005;

// The bore is authored as vector control points, but presets often describe a
// segment only by its `profile` enum plus inlet/outlet radius and leave the
// control points flat. `deriveBoreProfile` is the single source of truth both
// the Curve editor and the solver read from: it returns the authored control
// points when they carry real shape, otherwise it synthesizes the profile
// curve so the drawing and the acoustics always agree.
export function deriveBoreProfile(segment: AcousticSegment): VectorControlPoint[] {
  const points = segment.surface.controlPoints;
  if (points.length >= 2) {
    const radii = points.map((point) => point.radiusMeters);
    if (Math.max(...radii) - Math.min(...radii) > 0.0001) {
      return [...points].sort((left, right) => left.xMeters - right.xMeters);
    }
  }
  return synthesizeProfile(segment);
}

function synthesizeProfile(segment: AcousticSegment): VectorControlPoint[] {
  const lengthMeters = Math.max(segment.lengthMeters, 0.0001);
  const template = segment.surface.controlPoints[0] ?? { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: segment.inletRadiusMeters };
  const linear = segment.profile === "cylinder" || segment.profile === "cone";
  const sampleCount = linear ? 2 : SMOOTH_SAMPLE_COUNT;
  return Array.from({ length: sampleCount }, (_, index) => {
    const t = index / (sampleCount - 1);
    return {
      xMeters: t * lengthMeters,
      yMeters: template.yMeters,
      zMeters: template.zMeters,
      radiusMeters: radiusForProfile(segment.profile, segment.inletRadiusMeters, segment.outletRadiusMeters, t)
    };
  });
}

// Sample the bore as a smooth curve through the control points. Non-linear
// interpolations use a Cardinal (Catmull-Rom) spline whose slackness follows the
// surface's curve tension, giving vector-editor-style smooth curves that both
// render and feed the solver, so a curved bore actually sounds curved.
export function sampleBoreProfile(segment: AcousticSegment, count = 48): Array<{ xMeters: number; radiusMeters: number }> {
  const points = [...deriveBoreProfile(segment)].sort((left, right) => left.xMeters - right.xMeters);
  if (points.length < 2) {
    return [{ xMeters: 0, radiusMeters: points[0]?.radiusMeters ?? 0.01 }];
  }
  const minX = points[0].xMeters;
  const maxX = points[points.length - 1].xMeters;
  const span = Math.max(maxX - minX, 0.0001);
  const smooth = segment.surface.interpolation !== "linear" && points.length >= 3;
  const tension = Math.min(1, Math.max(0, segment.surface.curveTension));
  const result: Array<{ xMeters: number; radiusMeters: number }> = [];
  for (let i = 0; i <= count; i += 1) {
    const xMeters = minX + (i / count) * span;
    result.push({ xMeters, radiusMeters: smooth ? cardinalRadiusAt(points, xMeters, tension) : linearRadiusAt(points, xMeters) });
  }
  return result;
}

function linearRadiusAt(points: Array<{ xMeters: number; radiusMeters: number }>, x: number): number {
  if (x <= points[0].xMeters) return points[0].radiusMeters;
  const last = points[points.length - 1];
  if (x >= last.xMeters) return last.radiusMeters;
  for (let i = 0; i < points.length - 1; i += 1) {
    if (x >= points[i].xMeters && x <= points[i + 1].xMeters) {
      const local = (x - points[i].xMeters) / Math.max(points[i + 1].xMeters - points[i].xMeters, 1e-6);
      return points[i].radiusMeters + (points[i + 1].radiusMeters - points[i].radiusMeters) * local;
    }
  }
  return last.radiusMeters;
}

function cardinalRadiusAt(points: Array<{ xMeters: number; radiusMeters: number }>, x: number, tension: number): number {
  if (x <= points[0].xMeters) return points[0].radiusMeters;
  const last = points[points.length - 1];
  if (x >= last.xMeters) return last.radiusMeters;
  let j = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    if (x >= points[i].xMeters && x <= points[i + 1].xMeters) {
      j = i;
      break;
    }
  }
  const p0 = points[Math.max(0, j - 1)].radiusMeters;
  const p1 = points[j].radiusMeters;
  const p2 = points[j + 1].radiusMeters;
  const p3 = points[Math.min(points.length - 1, j + 2)].radiusMeters;
  const u = (x - points[j].xMeters) / Math.max(points[j + 1].xMeters - points[j].xMeters, 1e-6);
  // Cardinal spline: tension 0 => loose Catmull-Rom, tension 1 => straight.
  const s = (1 - tension) * 0.5;
  const m1 = s * (p2 - p0);
  const m2 = s * (p3 - p1);
  const u2 = u * u;
  const u3 = u2 * u;
  const radius = (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * m2;
  return Math.max(radius, 0.0005);
}

function radiusForProfile(profile: SegmentProfile, inletRadius: number, outletRadius: number, t: number): number {
  const r0 = Math.max(inletRadius, MIN_RADIUS_METERS);
  const r1 = Math.max(outletRadius, MIN_RADIUS_METERS);
  switch (profile) {
    case "exponential":
      // Area grows exponentially, so radius grows as its geometric mean path.
      return r0 * Math.pow(r1 / r0, t);
    case "bell":
      // Mostly straight, then a rapid flare toward the mouth.
      return r0 + (r1 - r0) * Math.pow(t, 2.5);
    case "chamber": {
      // A resonating cavity: bulge outward through the middle of the segment.
      const base = r0 + (r1 - r0) * t;
      return base + 0.5 * Math.max(r0, r1) * Math.sin(Math.PI * t);
    }
    case "cone":
    case "cylinder":
    default:
      return r0 + (r1 - r0) * t;
  }
}
