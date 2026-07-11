import type { AcousticSegment, Material, SegmentProfile, VectorSurface } from "../model/types";
import { Modal } from "./Modal";

interface Props {
  segment: AcousticSegment;
  materials: Material[];
  onChange: (patch: Partial<AcousticSegment>) => void;
  onSurfaceChange: (patch: Partial<VectorSurface>) => void;
  onOpenMaterials: () => void;
  onClose: () => void;
}

const PROFILES: SegmentProfile[] = ["cylinder", "cone", "exponential", "bell", "chamber"];

// A focused editor for one component, opened by clicking a node/part in the
// modeling views. Type any parameter for that area directly.
export function SegmentEditorModal({ segment, materials, onChange, onSurfaceChange, onOpenMaterials, onClose }: Props) {
  const material = materials.find((candidate) => candidate.id === segment.materialId);
  return (
    <Modal title={`Edit ${segment.label}`} onClose={onClose} footer={<button type="button" onClick={onClose}>Done</button>}>
      <div className="segment-editor-grid">
        <label>
          Name
          <input value={segment.label} onChange={(event) => onChange({ label: event.target.value })} />
        </label>
        <label>
          Profile
          <select value={segment.profile} onChange={(event) => onChange({ profile: event.target.value as SegmentProfile })}>
            {PROFILES.map((profile) => <option key={profile} value={profile}>{profile}</option>)}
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
          Curve interpolation
          <select value={segment.surface.interpolation} onChange={(event) => onSurfaceChange({ interpolation: event.target.value as VectorSurface["interpolation"] })}>
            <option value="linear">linear</option>
            <option value="quadratic">quadratic</option>
            <option value="cubic-bezier">cubic-bezier</option>
            <option value="catmull-rom">catmull-rom</option>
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
      </div>
      <div className="segment-editor-material">
        <span>Material</span>
        <select value={segment.materialId} onChange={(event) => onChange({ materialId: event.target.value })}>
          {materials.slice(0, 60).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
        </select>
        <button type="button" onClick={onOpenMaterials}>More / blend…</button>
      </div>
      <p className="segment-editor-note">{material ? `${material.name} · ${Math.round(material.densityKgM3)} kg/m³` : ""}</p>
    </Modal>
  );
}
