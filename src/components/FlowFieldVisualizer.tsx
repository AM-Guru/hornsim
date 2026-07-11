import { useMemo } from "react";
import type { AcousticDesign } from "../model/types";
import { computeFlowField, stationAtFraction, type FlowRegime } from "../physics/flowField";

interface Props {
  design: AcousticDesign;
}

const WIDTH = 720;
const HEIGHT = 220;
const CENTER_Y = HEIGHT / 2;
const X_MARGIN = 30;
const X_SPAN = WIDTH - X_MARGIN * 2;
const COLS = 30;
const ROWS = 5;

const REGIME_COLOR: Record<FlowRegime, string> = {
  laminar: "#6ea8ff",
  transitional: "#ffc247",
  turbulent: "#ff7373"
};

export function FlowFieldVisualizer({ design }: Props) {
  const field = useMemo(() => computeFlowField(design), [design]);
  const vScale = (CENTER_Y - 14) / (field.maxRadiusMeters * 1.1);
  const peakVelocity = Math.max(field.peakVelocityMS, 0.0001);

  const boreTop = field.stations.map((station) => `${X_MARGIN + station.xFraction * X_SPAN},${CENTER_Y - station.radiusMeters * vScale}`).join(" ");
  const boreBottom = field.stations.map((station) => `${X_MARGIN + station.xFraction * X_SPAN},${CENTER_Y + station.radiusMeters * vScale}`).join(" ");

  const arrows = [];
  const vortices = [];
  for (let col = 0; col < COLS; col += 1) {
    const xFrac = col / (COLS - 1);
    const station = stationAtFraction(field, xFrac);
    if (!station) continue;
    const x = X_MARGIN + xFrac * X_SPAN;
    const velFactor = station.velocityMS / peakVelocity;
    const color = REGIME_COLOR[station.regime];
    for (let row = 0; row < ROWS; row += 1) {
      const rNorm = (row / (ROWS - 1)) * 2 - 1;
      const y = CENTER_Y - rNorm * station.radiusMeters * vScale;
      const nearWall = Math.abs(rNorm);
      const jitterMag = station.regime === "laminar" ? 0 : station.regime === "transitional" ? 12 : 26;
      const angle = jitterMag * hash(col, row) * (0.35 + 0.65 * nearWall);
      const length = 7 + velFactor * 22;
      arrows.push(
        <g key={`a${col}-${row}`} transform={`translate(${x} ${y}) rotate(${angle})`} stroke={color} fill={color}>
          <line x1={-length / 2} y1={0} x2={length / 2} y2={0} strokeWidth={1.6} />
          <polygon points={`${length / 2},0 ${length / 2 - 5},-3 ${length / 2 - 5},3`} stroke="none" />
        </g>
      );
    }
    // Vortices shed near the wall in turbulent regions.
    if (station.regime === "turbulent" && col % 3 === 0) {
      for (const side of [-1, 1]) {
        const y = CENTER_Y - side * station.radiusMeters * 0.7 * vScale;
        vortices.push(
          <path
            key={`v${col}-${side}`}
            className="flow-vortex"
            d={describeVortex(x, y, 7, side * hash(col, side))}
          />
        );
      }
    }
  }

  return (
    <section className="viz-panel" aria-label="Airflow vector field">
      <div className="viz-head">
        <h3>Airflow &amp; turbulence field</h3>
        <span className="viz-note">Arrow size ∝ speed · angle &amp; vortices show turbulence</span>
      </div>
      <svg className="viz-svg" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label="Airflow vector field">
        <polyline className="flow-bore" fill="none" points={boreTop} />
        <polyline className="flow-bore" fill="none" points={boreBottom} />
        {arrows}
        {vortices}
      </svg>
      <ul className="flow-legend" aria-label="Flow regime legend">
        <li><span className="flow-swatch flow-laminar" /> Laminar (clean, aligned)</li>
        <li><span className="flow-swatch flow-transitional" /> Transitional</li>
        <li><span className="flow-swatch flow-turbulent" /> Turbulent (chaotic, vortices)</li>
      </ul>
      <div className="flow-metrics">
        <span>Design airflow {(field.flowRateM3S * 1000).toFixed(2)} L/s</span>
        <span>Peak speed {field.peakVelocityMS.toFixed(1)} m/s</span>
        <span>Peak Reynolds {Math.round(field.peakReynolds).toLocaleString()}</span>
        {field.throat ? <span>Throat {(field.throat.radiusMeters * 1000).toFixed(1)} mm</span> : null}
      </div>
    </section>
  );
}

// Stable pseudo-random in [-1, 1] from two integers (no Math.random, so the
// field is steady across renders instead of flickering).
function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

function describeVortex(cx: number, cy: number, radius: number, direction: number): string {
  const sweep = direction >= 0 ? 1 : 0;
  const start = `${cx + radius},${cy}`;
  return `M ${start} A ${radius} ${radius} 0 1 ${sweep} ${cx - radius * 0.2},${cy - radius * 0.98}`;
}
