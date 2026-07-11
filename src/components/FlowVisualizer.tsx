import { useMemo } from "react";
import type { AcousticDesign } from "../model/types";
import { deriveGasProperties } from "../physics/gases";
import { deriveBoreProfile } from "../physics/boreProfile";
import { enumerateEmitterOutletPaths } from "../model/topology";

interface Props {
  design: AcousticDesign;
}

const VIEW_WIDTH = 520;
const VIEW_HEIGHT = 240;
const CENTER_Y = VIEW_HEIGHT / 2;
const X_MARGIN = 30;
const X_SPAN = VIEW_WIDTH - X_MARGIN * 2;

// Pipe-flow transition thresholds (Reynolds number).
const LAMINAR_MAX = 2300;
const TURBULENT_MIN = 4000;

const REGIME_COLORS = {
  laminar: "#6ea8ff",
  transitional: "#ffc247",
  turbulent: "#ff7373"
} as const;

interface Station {
  xMeters: number;
  radiusMeters: number;
  velocityMS: number;
  reynolds: number;
  machNumber: number;
  regime: keyof typeof REGIME_COLORS;
}

export function FlowVisualizer({ design }: Props) {
  const gas = useMemo(() => deriveGasProperties(design.gas), [design.gas]);

  const flowRateM3S = useMemo(() => {
    const enabled = design.emitters.filter((emitter) => emitter.enabled);
    if (enabled.length === 0) return 0;
    return Math.max(...enabled.map((emitter) => emitter.flowRateM3S));
  }, [design.emitters]);

  const stations = useMemo(() => {
    const paths = enumerateEmitterOutletPaths(design);
    const segmentIds = paths[0]?.segmentIds ?? design.segments.map((segment) => segment.id);
    const segmentsById = new Map(design.segments.map((segment) => [segment.id, segment]));
    const result: Station[] = [];
    let cumulativeLength = 0;
    for (const segmentId of segmentIds) {
      const segment = segmentsById.get(segmentId);
      if (!segment) continue;
      const profile = deriveBoreProfile(segment);
      const minX = profile[0]?.xMeters ?? 0;
      const maxX = profile[profile.length - 1]?.xMeters ?? 1;
      const span = Math.max(maxX - minX, 0.0001);
      const samples = 24;
      for (let i = 0; i <= samples; i += 1) {
        const t = i / samples;
        const radiusMeters = Math.max(radiusAt(profile, minX + t * span), 0.0005);
        const area = Math.PI * radiusMeters * radiusMeters;
        const velocityMS = flowRateM3S / Math.max(area, 1e-9);
        const diameter = 2 * radiusMeters;
        const reynolds = (gas.densityKgM3 * velocityMS * diameter) / Math.max(gas.dynamicViscosityPaS, 1e-9);
        const machNumber = velocityMS / Math.max(gas.speedOfSoundMS, 1);
        result.push({
          xMeters: cumulativeLength + t * segment.lengthMeters,
          radiusMeters,
          velocityMS,
          reynolds,
          machNumber,
          regime: reynolds < LAMINAR_MAX ? "laminar" : reynolds < TURBULENT_MIN ? "transitional" : "turbulent"
        });
      }
      cumulativeLength += segment.lengthMeters;
    }
    return result;
  }, [design, gas, flowRateM3S]);

  const totalLength = stations.length > 0 ? stations[stations.length - 1].xMeters : 1;
  const maxRadius = Math.max(0.01, ...stations.map((station) => station.radiusMeters));
  const vScale = (CENTER_Y - 16) / (maxRadius * 1.1);

  const peakReynolds = stations.reduce((max, station) => Math.max(max, station.reynolds), 0);
  const peakVelocity = stations.reduce((max, station) => Math.max(max, station.velocityMS), 0);
  const peakMach = stations.reduce((max, station) => Math.max(max, station.machNumber), 0);
  const throat = stations.reduce<Station | null>((min, station) => (!min || station.radiusMeters < min.radiusMeters ? station : min), null);
  const overallRegime = peakReynolds >= TURBULENT_MIN ? "turbulent" : peakReynolds >= LAMINAR_MAX ? "transitional" : "laminar";

  const toX = (xMeters: number) => X_MARGIN + (xMeters / Math.max(totalLength, 0.0001)) * X_SPAN;

  return (
    <section className="flow-visualizer" aria-label="Airflow visualizer">
      <header>
        <h2>Airflow &amp; turbulence</h2>
        <span className={`flow-regime-badge flow-${overallRegime}`}>{overallRegime}</span>
      </header>
      <div className="flow-stage">
        <svg viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="none" role="img" aria-label="Bore flow regime map">
          {stations.slice(0, -1).map((station, index) => {
            const next = stations[index + 1];
            const x1 = toX(station.xMeters);
            const x2 = toX(next.xMeters);
            const top1 = CENTER_Y - station.radiusMeters * vScale;
            const top2 = CENTER_Y - next.radiusMeters * vScale;
            const bottom1 = CENTER_Y + station.radiusMeters * vScale;
            const bottom2 = CENTER_Y + next.radiusMeters * vScale;
            return (
              <polygon
                key={index}
                points={`${x1},${top1} ${x2},${top2} ${x2},${bottom2} ${x1},${bottom1}`}
                fill={REGIME_COLORS[station.regime]}
                opacity={0.85}
              />
            );
          })}
          <line className="flow-centerline" x1={X_MARGIN} y1={CENTER_Y} x2={VIEW_WIDTH - X_MARGIN} y2={CENTER_Y} />
        </svg>
      </div>
      <ul className="flow-legend" aria-label="Flow regime legend">
        <li><span className="flow-swatch flow-laminar" /> Laminar (Re &lt; {LAMINAR_MAX})</li>
        <li><span className="flow-swatch flow-transitional" /> Transitional</li>
        <li><span className="flow-swatch flow-turbulent" /> Turbulent (Re &gt; {TURBULENT_MIN})</li>
      </ul>
      <div className="flow-metrics">
        <span>Design airflow {(flowRateM3S * 1000).toFixed(2)} L/s</span>
        <span>Peak velocity {peakVelocity.toFixed(1)} m/s</span>
        <span>Peak Reynolds {Math.round(peakReynolds).toLocaleString()}</span>
        <span>Peak Mach {peakMach.toFixed(3)}</span>
        {throat ? <span>Throat radius {(throat.radiusMeters * 1000).toFixed(1)} mm</span> : null}
      </div>
      <p className="flow-hint">
        Reynolds number is estimated from steady incompressible pipe flow (Re = ρvD/μ) at the design airflow; the constricted throat drives the highest velocity and turbulence. Acoustic turbulence noise is not yet resolved.
      </p>
    </section>
  );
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
