import type { AcousticSegment, GrimeCharacter, VectorControlPoint, VectorSurface } from "../model/types";
import { GRIME_CHARACTERS, resolveGrime } from "../model/grime";

interface Props {
  segment: AcousticSegment;
  materialName: string;
  onChange: (patch: Partial<AcousticSegment>) => void;
  onSurfaceChange: (patch: Partial<VectorSurface>) => void;
  onOpenMaterials: () => void;
}

export function Inspector({ segment, materialName, onChange, onSurfaceChange, onOpenMaterials }: Props) {
  return (
    <form className="inspector" aria-label="Segment inspector">
      <h2>Inspector</h2>
      <div className="inspector-material">
        <span className="inspector-material-label">Material</span>
        <span className="inspector-material-name">{materialName}</span>
        <button type="button" onClick={onOpenMaterials}>Change…</button>
      </div>
      <label>
        Simulation surface
        <select value={segment.surface.dimensionality} onChange={(event) => onSurfaceChange({ dimensionality: event.target.value as VectorSurface["dimensionality"] })}>
          <option value="one-d">1D equivalent path</option>
          <option value="two-d-axisymmetric">2D axisymmetric</option>
          <option value="three-d">3D vector surface</option>
        </select>
      </label>
      <label>
        Surface finish
        <select value={segment.surfaceFinish} onChange={(event) => onChange({ surfaceFinish: event.target.value as AcousticSegment["surfaceFinish"] })}>
          <option value="polished">Polished</option>
          <option value="smooth">Smooth</option>
          <option value="machined">Machined</option>
          <option value="brushed">Brushed</option>
          <option value="matte">Matte</option>
          <option value="cast">Cast</option>
          <option value="rough">Rough</option>
        </select>
      </label>
      <label>
        Curve interpolation
        <select value={segment.surface.interpolation} onChange={(event) => onSurfaceChange({ interpolation: event.target.value as VectorSurface["interpolation"] })}>
          <option value="linear">linear</option>
          <option value="quadratic">quadratic</option>
          <option value="cubic-bezier">cubic-bezier</option>
          <option value="catmull-rom">catmull-rom</option>
        </select>
      </label>
      <label>
        Length m
        <input type="number" min="0.01" step="0.01" value={segment.lengthMeters} onChange={(event) => onChange({ lengthMeters: Number(event.target.value) })} />
      </label>
      <label>
        Wall thickness m
        <input type="number" min="0.0001" step="0.0001" value={segment.wallThicknessMeters} onChange={(event) => onChange({ wallThicknessMeters: Number(event.target.value) })} />
      </label>
      <label>
        Inlet radius m
        <input type="number" min="0.001" step="0.001" value={segment.inletRadiusMeters} onChange={(event) => onChange({ inletRadiusMeters: Number(event.target.value) })} />
      </label>
      <label>
        Outlet radius m
        <input type="number" min="0.001" step="0.001" value={segment.outletRadiusMeters} onChange={(event) => onChange({ outletRadiusMeters: Number(event.target.value) })} />
      </label>
      <label>
        Surface roughness m
        <input type="number" min="0" step="0.000001" value={segment.roughnessMeters} onChange={(event) => onChange({ roughnessMeters: Number(event.target.value) })} />
      </label>
      <label className="slider-control">
        <span>Grime / wear <strong>{Math.round(resolveGrime(segment.grime).amount * 100)}%</strong></span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          aria-label="Segment grime"
          value={resolveGrime(segment.grime).amount}
          onChange={(event) => onChange({ grime: { ...resolveGrime(segment.grime), amount: Number(event.target.value) } })}
        />
      </label>
      <label>
        Grime type
        <select
          aria-label="Segment grime type"
          value={resolveGrime(segment.grime).character}
          onChange={(event) => onChange({ grime: { ...resolveGrime(segment.grime), character: event.target.value as GrimeCharacter } })}
        >
          {GRIME_CHARACTERS.map((character) => <option key={character} value={character}>{character}</option>)}
        </select>
      </label>
      <label>
        Extrusion depth m
        <input type="number" min="0" step="0.01" value={segment.surface.extrusionDepthMeters} onChange={(event) => onSurfaceChange({ extrusionDepthMeters: Number(event.target.value) })} />
      </label>
      <label>
        Sweep angle degrees
        <input type="number" min="1" max="360" step="1" value={segment.surface.sweepAngleDegrees} onChange={(event) => onSurfaceChange({ sweepAngleDegrees: Number(event.target.value) })} />
      </label>
      <label>
        Radial segments
        <input type="number" min="1" step="1" value={segment.surface.radialSegments} onChange={(event) => onSurfaceChange({ radialSegments: Number(event.target.value) })} />
      </label>
      <label>
        Axial segments
        <input type="number" min="1" step="1" value={segment.surface.axialSegments} onChange={(event) => onSurfaceChange({ axialSegments: Number(event.target.value) })} />
      </label>
      <label>
        Bevel radius m
        <input type="number" min="0" step="0.001" value={segment.surface.bevelRadiusMeters} onChange={(event) => onSurfaceChange({ bevelRadiusMeters: Number(event.target.value) })} />
      </label>
      <label>
        Curve tension
        <input type="number" min="0" max="1" step="0.05" value={segment.surface.curveTension} onChange={(event) => onSurfaceChange({ curveTension: Number(event.target.value) })} />
      </label>
      <label>
        Vector control points
        <textarea
          value={JSON.stringify(segment.surface.controlPoints, null, 2)}
          onChange={(event) => {
            const points = parseControlPoints(event.target.value);
            if (points) onSurfaceChange({ controlPoints: points });
          }}
        />
      </label>
    </form>
  );
}

function parseControlPoints(value: string): VectorControlPoint[] | null {
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return null;
    if (!parsed.every(isControlPoint)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isControlPoint(value: unknown): value is VectorControlPoint {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return ["xMeters", "yMeters", "zMeters", "radiusMeters"].every((key) => typeof candidate[key] === "number");
}
