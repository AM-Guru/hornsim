import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { AcousticSegment, VectorControlPoint, VectorSurface } from "../model/types";
import { deriveBoreProfile, sampleBoreProfile } from "../physics/boreProfile";

interface Props {
  segment: AcousticSegment;
  wallColor: string;
  materialName: string;
  onSelectSegment: (segmentId: string) => void;
  onSurfaceChange: (patch: Partial<VectorSurface>) => void;
}

const VIEW_WIDTH = 520;
const VIEW_HEIGHT = 240;
const CENTER_Y = VIEW_HEIGHT / 2;
const X_MARGIN = 36;
const X_SPAN = VIEW_WIDTH - X_MARGIN * 2;
const MIN_RADIUS_METERS = 0.001;

// A blueprint-style cross-section: the bore interior (air) is open and hatched,
// the material wall is drawn solid at its real thickness, and the inner/outer
// profiles show the wall shape and curves. Control points on the inner wall are
// draggable so the bore can be shaped directly.
export function CurveEditor({ segment, wallColor, materialName, onSelectSegment, onSurfaceChange }: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragIndex = useRef<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const points = useMemo(() => deriveBoreProfile(segment), [segment]);
  const lengthMeters = Math.max(segment.lengthMeters, 0.001);
  const wallThickness = Math.max(segment.wallThicknessMeters, 0);

  const maxOuter = useMemo(() => {
    const outer = points.map((point) => point.radiusMeters + wallThickness);
    return Math.max(segment.inletRadiusMeters + wallThickness, segment.outletRadiusMeters + wallThickness, ...outer, 0.01);
  }, [points, wallThickness, segment.inletRadiusMeters, segment.outletRadiusMeters]);
  const verticalRangeMeters = Math.max(maxOuter * 1.15, 0.02);
  const vScale = (CENTER_Y - 16) / verticalRangeMeters;

  // Anchors (draggable handles) stay at the authored control points; the drawn
  // wall follows the smooth spline sample so curved bores read as smooth vector
  // paths and match what the solver hears.
  const smooth = useMemo(() => sampleBoreProfile(segment, 72), [segment]);
  const toX = (xMeters: number) => X_MARGIN + (clamp(xMeters, 0, lengthMeters) / lengthMeters) * X_SPAN;

  // Draw the wall at its true scale but never thinner than a few pixels, so a
  // thin brass wall stays legible on a wide bore. The true thickness is labeled.
  const wallPx = Math.max(wallThickness * vScale, 4);
  const geom = smooth.map((point) => {
    const x = toX(point.xMeters);
    const inner = point.radiusMeters * vScale;
    return { x, innerTop: CENTER_Y - inner, innerBottom: CENTER_Y + inner, outerTop: CENTER_Y - inner - wallPx, outerBottom: CENTER_Y + inner + wallPx };
  });

  const boreInterior = [
    ...geom.map((g) => `${g.x},${g.innerTop}`),
    ...[...geom].reverse().map((g) => `${g.x},${g.innerBottom}`)
  ].join(" ");
  const topWall = [
    ...geom.map((g) => `${g.x},${g.outerTop}`),
    ...[...geom].reverse().map((g) => `${g.x},${g.innerTop}`)
  ].join(" ");
  const bottomWall = [
    ...geom.map((g) => `${g.x},${g.innerBottom}`),
    ...[...geom].reverse().map((g) => `${g.x},${g.outerBottom}`)
  ].join(" ");

  function clientToMeters(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const vx = ((clientX - rect.left) / rect.width) * VIEW_WIDTH;
    const vy = ((clientY - rect.top) / rect.height) * VIEW_HEIGHT;
    return {
      xMeters: clamp(((vx - X_MARGIN) / X_SPAN) * lengthMeters, 0, lengthMeters),
      radiusMeters: clamp(Math.abs(CENTER_Y - vy) / vScale, MIN_RADIUS_METERS, verticalRangeMeters)
    };
  }

  function updatePoint(index: number, patch: Partial<VectorControlPoint>) {
    onSurfaceChange({ controlPoints: points.map((point, i) => (i === index ? { ...point, ...patch } : point)) });
  }

  function deletePoint(index: number) {
    if (points.length <= 2) return;
    onSurfaceChange({ controlPoints: points.filter((_, i) => i !== index) });
    setSelectedIndex((current) => Math.max(0, Math.min(current, points.length - 2)));
  }

  function addControlPoint() {
    onSurfaceChange({ controlPoints: insertMidpoint(points) });
    setSelectedIndex(points.length);
  }

  function addPointAt(clientX: number, clientY: number) {
    const meters = clientToMeters(clientX, clientY);
    if (!meters) return;
    const template = points[0] ?? { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 };
    const next = [...points, { xMeters: meters.xMeters, yMeters: template.yMeters, zMeters: template.zMeters, radiusMeters: meters.radiusMeters }];
    onSurfaceChange({ controlPoints: next });
    setSelectedIndex(next.length - 1);
  }

  useEffect(() => {
    function onMove(event: PointerEvent) {
      if (dragIndex.current === null) return;
      const meters = clientToMeters(event.clientX, event.clientY);
      if (meters) updatePoint(dragIndex.current, meters);
    }
    function onUp() {
      dragIndex.current = null;
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  function nudge(index: number, event: ReactKeyboardEvent) {
    const point = points[index];
    if (!point) return;
    const xStep = lengthMeters * 0.02;
    const rStep = verticalRangeMeters * 0.02;
    if (event.key === "ArrowLeft") updatePoint(index, { xMeters: clamp(point.xMeters - xStep, 0, lengthMeters) });
    else if (event.key === "ArrowRight") updatePoint(index, { xMeters: clamp(point.xMeters + xStep, 0, lengthMeters) });
    else if (event.key === "ArrowUp") updatePoint(index, { radiusMeters: clamp(point.radiusMeters + rStep, MIN_RADIUS_METERS, verticalRangeMeters) });
    else if (event.key === "ArrowDown") updatePoint(index, { radiusMeters: clamp(point.radiusMeters - rStep, MIN_RADIUS_METERS, verticalRangeMeters) });
    else if (event.key === "Delete" || event.key === "Backspace") deletePoint(index);
    else return;
    event.preventDefault();
  }

  const active = points[selectedIndex];

  return (
    <section className="curve-editor" aria-label="Vector curve editor" onClick={() => onSelectSegment(segment.id)}>
      <header>
        <h2>{segment.label} · cross-section</h2>
        <button type="button" onClick={(event) => { event.stopPropagation(); addControlPoint(); }}>Add control point</button>
      </header>
      <div className="curve-stage blueprint-stage">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${segment.label} bore cross-section, wall ${(wallThickness * 1000).toFixed(1)} mm of ${materialName}`}
          onPointerDown={(event) => {
            if (event.target === event.currentTarget || (event.target as Element).classList.contains("bp-hit")) {
              event.stopPropagation();
              addPointAt(event.clientX, event.clientY);
            }
          }}
        >
          <defs>
            <pattern id="bp-air" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="10" stroke="#463d63" strokeWidth="1" />
            </pattern>
          </defs>
          <rect className="bp-hit" x="0" y="0" width={VIEW_WIDTH} height={VIEW_HEIGHT} fill="url(#bp-air)" opacity="0" />
          <BlueprintGrid />
          <polygon className="bp-interior" points={boreInterior} />
          <polygon className="bp-wall" points={topWall} fill={wallColor} />
          <polygon className="bp-wall" points={bottomWall} fill={wallColor} />
          <polyline className="bp-outline" fill="none" points={geom.map((g) => `${g.x},${g.outerTop}`).join(" ")} />
          <polyline className="bp-outline" fill="none" points={geom.map((g) => `${g.x},${g.outerBottom}`).join(" ")} />
          <polyline className="bp-inline" fill="none" points={geom.map((g) => `${g.x},${g.innerTop}`).join(" ")} />
          <polyline className="bp-inline" fill="none" points={geom.map((g) => `${g.x},${g.innerBottom}`).join(" ")} />
          <line className="curve-centerline" x1={X_MARGIN} y1={CENTER_Y} x2={VIEW_WIDTH - X_MARGIN} y2={CENTER_Y} />
        </svg>
        {points.map((point, index) => {
          const x = toX(point.xMeters);
          const innerTop = CENTER_Y - point.radiusMeters * vScale;
          return (
            <button
              key={index}
              type="button"
              className={`curve-handle${index === selectedIndex ? " is-selected" : ""}`}
              style={{ left: `${(x / VIEW_WIDTH) * 100}%`, top: `${(innerTop / VIEW_HEIGHT) * 100}%` }}
              aria-label={`Control point ${index + 1}`}
              onPointerDown={(event) => {
                event.stopPropagation();
                dragIndex.current = index;
                setSelectedIndex(index);
                onSelectSegment(segment.id);
              }}
              onClick={(event) => event.stopPropagation()}
              onDoubleClick={(event) => { event.stopPropagation(); deletePoint(index); }}
              onKeyDown={(event) => nudge(index, event)}
              onFocus={() => setSelectedIndex(index)}
            />
          );
        })}
      </div>
      <div className="blueprint-legend">
        <span><i className="bp-swatch bp-swatch-air" /> Bore (air)</span>
        <span><i className="bp-swatch" style={{ background: wallColor }} /> {materialName} wall {(wallThickness * 1000).toFixed(1)} mm</span>
      </div>
      <p>
        {points.length} points, {segment.surface.interpolation} interpolation
        {active ? ` · point ${selectedIndex + 1}: ${(active.xMeters * 1000).toFixed(0)} mm along, ${(active.radiusMeters * 1000).toFixed(1)} mm radius` : ""}
      </p>
      <p className="curve-hint">Drag the inner-wall handles to reshape the bore. Click inside to add a point, double-click or press Delete to remove one, arrow keys nudge.</p>
    </section>
  );
}

function BlueprintGrid() {
  const lines = [];
  for (let x = X_MARGIN; x <= VIEW_WIDTH - X_MARGIN; x += (X_SPAN) / 10) {
    lines.push(<line key={`v${x}`} x1={x} y1={12} x2={x} y2={VIEW_HEIGHT - 12} className="bp-grid" />);
  }
  for (let y = 24; y <= VIEW_HEIGHT - 12; y += 36) {
    lines.push(<line key={`h${y}`} x1={X_MARGIN} y1={y} x2={VIEW_WIDTH - X_MARGIN} y2={y} className="bp-grid" />);
  }
  return <g aria-hidden="true">{lines}</g>;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function insertMidpoint(points: VectorControlPoint[]): VectorControlPoint[] {
  if (points.length < 2) {
    return [...points, { xMeters: 1, yMeters: 0, zMeters: 0, radiusMeters: 0.012 }];
  }
  const sorted = [...points].sort((left, right) => left.xMeters - right.xMeters);
  let insertionIndex = 1;
  let widestGap = -Infinity;
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const gap = sorted[index + 1].xMeters - sorted[index].xMeters;
    if (gap > widestGap) {
      widestGap = gap;
      insertionIndex = index + 1;
    }
  }
  const before = sorted[insertionIndex - 1];
  const after = sorted[insertionIndex];
  const midpoint: VectorControlPoint = {
    xMeters: (before.xMeters + after.xMeters) / 2,
    yMeters: (before.yMeters + after.yMeters) / 2,
    zMeters: (before.zMeters + after.zMeters) / 2,
    radiusMeters: (before.radiusMeters + after.radiusMeters) / 2
  };
  return [...sorted.slice(0, insertionIndex), midpoint, ...sorted.slice(insertionIndex)];
}
