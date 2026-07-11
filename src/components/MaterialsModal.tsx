import { useMemo, useState } from "react";
import type { Material } from "../model/types";
import { Modal } from "./Modal";

interface Props {
  materials: Material[];
  currentMaterialId: string;
  selectedSegmentLabel: string;
  onAssignMaterial: (materialId: string) => void;
  onAddCustomMaterial: (material: Material) => void;
  onClose: () => void;
}

interface MixRow {
  materialId: string;
  weight: number;
}

export function MaterialsModal({ materials, currentMaterialId, selectedSegmentLabel, onAssignMaterial, onAddCustomMaterial, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [mix, setMix] = useState<MixRow[]>([]);
  const [mixName, setMixName] = useState("Custom material");

  const byId = useMemo(() => new Map(materials.map((material) => [material.id, material])), [materials]);
  const current = byId.get(currentMaterialId);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const base = normalized ? materials.filter((material) => `${material.name} ${material.category}`.toLowerCase().includes(normalized)) : materials;
    return base.slice(0, 80);
  }, [materials, query]);

  const mixTotal = mix.reduce((sum, row) => sum + Math.max(row.weight, 0), 0);

  function saveMixture() {
    if (mix.length === 0) return;
    const components = mix.map((row) => ({ materialId: row.materialId, fraction: mixTotal > 0 ? Math.max(row.weight, 0) / mixTotal : 0 }));
    const material = blendMaterials(`mat-${slug(mixName)}-${materials.length}`, mixName, components, byId);
    onAddCustomMaterial(material);
    setMix([]);
  }

  return (
    <Modal
      title="Materials"
      onClose={onClose}
      wide
      footer={<button type="button" onClick={onClose}>Done</button>}
    >
      <p className="modal-subtitle">
        Assigning to <strong>{selectedSegmentLabel}</strong>{current ? ` · currently ${current.name}` : ""}
      </p>
      <div className="mix-columns">
        <section className="mix-catalog" aria-label="Material catalog">
          <label className="modal-search">
            <span>Search materials</span>
            <input value={query} placeholder="Search elements, alloys, composites…" onChange={(event) => setQuery(event.target.value)} autoFocus />
          </label>
          <ul className="catalog-list catalog-list--tall">
            {filtered.map((material) => (
              <li key={material.id} className={material.id === currentMaterialId ? "is-active" : ""}>
                <div className="catalog-item">
                  <div className="catalog-item-body">
                    <span>{material.name}</span>
                    <small>{material.category} · {Math.round(material.densityKgM3)} kg/m³</small>
                  </div>
                  <div className="catalog-item-actions">
                    <button type="button" onClick={() => onAssignMaterial(material.id)}>Assign</button>
                    <button type="button" className="ghost" onClick={() => setMix((rows) => rows.some((row) => row.materialId === material.id) ? rows : [...rows, { materialId: material.id, weight: rows.length === 0 ? 100 : 25 }])}>+ mix</button>
                  </div>
                </div>
              </li>
            ))}
            {filtered.length === 0 && <li className="modal-empty">No materials match “{query}”.</li>}
          </ul>
        </section>

        <section className="mix-current" aria-label="Custom material mixture">
          <h3>Custom mixture</h3>
          {mix.length === 0 && <p className="modal-empty">Add materials with “+ mix” to blend a custom material.</p>}
          <ul className="mix-list">
            {mix.map((row) => {
              const percent = mixTotal > 0 ? (Math.max(row.weight, 0) / mixTotal) * 100 : 0;
              return (
                <li key={row.materialId} className="mix-row">
                  <span className="mix-name">{byId.get(row.materialId)?.name ?? row.materialId}</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    aria-label={`${byId.get(row.materialId)?.name ?? row.materialId} amount`}
                    value={row.weight}
                    onChange={(event) => setMix((rows) => rows.map((candidate) => candidate.materialId === row.materialId ? { ...candidate, weight: Number(event.target.value) } : candidate))}
                  />
                  <span className="mix-percent">{percent.toFixed(1)}%</span>
                  <button type="button" className="ghost-danger" aria-label={`Remove ${byId.get(row.materialId)?.name ?? row.materialId}`} onClick={() => setMix((rows) => rows.filter((candidate) => candidate.materialId !== row.materialId))}>×</button>
                </li>
              );
            })}
          </ul>
          {mix.length > 0 && (
            <div className="mix-save">
              <input aria-label="Custom material name" value={mixName} onChange={(event) => setMixName(event.target.value)} />
              <button type="button" onClick={saveMixture}>Save &amp; assign</button>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}

// Blend selected materials by fraction: mass-like properties are volume-weighted
// averages; stiffness/conductivity use a harmonic (series) average.
function blendMaterials(id: string, name: string, components: Array<{ materialId: string; fraction: number }>, byId: Map<string, Material>): Material {
  const resolved = components
    .map((component) => ({ material: byId.get(component.materialId), fraction: component.fraction }))
    .filter((entry): entry is { material: Material; fraction: number } => Boolean(entry.material));
  const avg = (key: "densityKgM3" | "poissonRatio" | "dampingLossFactor") =>
    resolved.reduce((sum, entry) => sum + entry.material[key] * entry.fraction, 0);
  const harmonic = (key: "youngsModulusPa" | "thermalConductivityWmK") => {
    const denominator = resolved.reduce((sum, entry) => sum + entry.fraction / Math.max(entry.material[key], 1e-9), 0);
    return denominator > 0 ? 1 / denominator : 0;
  };
  return {
    id,
    name: name.trim() || "Custom material",
    category: "mixture",
    densityKgM3: avg("densityKgM3"),
    youngsModulusPa: harmonic("youngsModulusPa"),
    poissonRatio: avg("poissonRatio"),
    dampingLossFactor: avg("dampingLossFactor"),
    thermalConductivityWmK: harmonic("thermalConductivityWmK"),
    components: components.map((component) => ({ materialId: component.materialId, fraction: component.fraction }))
  };
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "material";
}
