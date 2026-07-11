import type { AcousticDesign } from "../model/types";
import { enumerateEmitterOutletPaths } from "../model/topology";
import { deriveBoreProfile } from "./boreProfile";
import { deriveGasProperties } from "./gases";

export const LAMINAR_MAX = 2300;
export const TURBULENT_MIN = 4000;

export type FlowRegime = "laminar" | "transitional" | "turbulent";

export interface FlowStation {
  xMeters: number;
  xFraction: number;
  radiusMeters: number;
  velocityMS: number;
  reynolds: number;
  machNumber: number;
  regime: FlowRegime;
}

export interface FlowField {
  stations: FlowStation[];
  totalLengthMeters: number;
  flowRateM3S: number;
  maxRadiusMeters: number;
  peakVelocityMS: number;
  peakReynolds: number;
  peakMach: number;
  throat: FlowStation | null;
  overallRegime: FlowRegime;
}

function regimeFor(reynolds: number): FlowRegime {
  return reynolds < LAMINAR_MAX ? "laminar" : reynolds < TURBULENT_MIN ? "transitional" : "turbulent";
}

// Steady incompressible pipe-flow estimate along the primary emitter→outlet path:
// velocity = Q/A, Reynolds = rho*v*D/mu. Shared by the flow regime map and the
// vector-field visualizer so both read from the same physics.
export function computeFlowField(design: AcousticDesign, samplesPerSegment = 20): FlowField {
  const gas = deriveGasProperties(design.gas);
  const enabled = design.emitters.filter((emitter) => emitter.enabled);
  const flowRateM3S = enabled.length === 0 ? 0 : Math.max(...enabled.map((emitter) => emitter.flowRateM3S));

  const paths = enumerateEmitterOutletPaths(design);
  const segmentIds = paths[0]?.segmentIds ?? design.segments.map((segment) => segment.id);
  const segmentsById = new Map(design.segments.map((segment) => [segment.id, segment]));

  const stations: FlowStation[] = [];
  let cumulativeLength = 0;
  for (const segmentId of segmentIds) {
    const segment = segmentsById.get(segmentId);
    if (!segment) continue;
    const profile = deriveBoreProfile(segment);
    const minX = profile[0]?.xMeters ?? 0;
    const maxX = profile[profile.length - 1]?.xMeters ?? 1;
    const span = Math.max(maxX - minX, 0.0001);
    for (let i = 0; i <= samplesPerSegment; i += 1) {
      const t = i / samplesPerSegment;
      const radiusMeters = Math.max(radiusAt(profile, minX + t * span), 0.0005);
      const area = Math.PI * radiusMeters * radiusMeters;
      const velocityMS = flowRateM3S / Math.max(area, 1e-9);
      const reynolds = (gas.densityKgM3 * velocityMS * 2 * radiusMeters) / Math.max(gas.dynamicViscosityPaS, 1e-9);
      stations.push({
        xMeters: cumulativeLength + t * segment.lengthMeters,
        xFraction: 0,
        radiusMeters,
        velocityMS,
        reynolds,
        machNumber: velocityMS / Math.max(gas.speedOfSoundMS, 1),
        regime: regimeFor(reynolds)
      });
    }
    cumulativeLength += segment.lengthMeters;
  }

  const totalLengthMeters = stations.length > 0 ? stations[stations.length - 1].xMeters : 1;
  for (const station of stations) station.xFraction = station.xMeters / Math.max(totalLengthMeters, 0.0001);

  const peakReynolds = stations.reduce((max, station) => Math.max(max, station.reynolds), 0);
  return {
    stations,
    totalLengthMeters,
    flowRateM3S,
    maxRadiusMeters: Math.max(0.01, ...stations.map((station) => station.radiusMeters)),
    peakVelocityMS: stations.reduce((max, station) => Math.max(max, station.velocityMS), 0),
    peakReynolds,
    peakMach: stations.reduce((max, station) => Math.max(max, station.machNumber), 0),
    throat: stations.reduce<FlowStation | null>((min, station) => (!min || station.radiusMeters < min.radiusMeters ? station : min), null),
    overallRegime: regimeFor(peakReynolds)
  };
}

function radiusAt(profile: ReturnType<typeof deriveBoreProfile>, xMeters: number): number {
  if (profile.length === 0) return 0;
  if (xMeters <= profile[0].xMeters) return profile[0].radiusMeters;
  const last = profile[profile.length - 1];
  if (xMeters >= last.xMeters) return last.radiusMeters;
  for (let i = 0; i < profile.length - 1; i += 1) {
    const a = profile[i];
    const b = profile[i + 1];
    if (xMeters >= a.xMeters && xMeters <= b.xMeters) {
      const local = (xMeters - a.xMeters) / Math.max(b.xMeters - a.xMeters, 0.0001);
      return a.radiusMeters + (b.radiusMeters - a.radiusMeters) * local;
    }
  }
  return last.radiusMeters;
}

export function stationAtFraction(field: FlowField, fraction: number): FlowStation | null {
  if (field.stations.length === 0) return null;
  const target = fraction * field.totalLengthMeters;
  let closest = field.stations[0];
  for (const station of field.stations) {
    if (Math.abs(station.xMeters - target) < Math.abs(closest.xMeters - target)) closest = station;
  }
  return closest;
}
