import { useMemo, useRef, useState } from "react";
import type { AcousticDesign } from "../model/types";
import type { LocalProjectSummary } from "../io/localProjects";
import { Modal } from "./Modal";

interface Props {
  presets: AcousticDesign[];
  localProjects: LocalProjectSummary[];
  activeDesignId: string;
  activeDesignName: string;
  designJson: string;
  importError: string;
  onLoadPreset: (presetId: string) => void;
  onLoadLocalProject: (projectId: string) => void;
  onDeleteLocalProject: (projectId: string) => void;
  onSaveProject: (name: string) => void;
  onImportJson: (json: string) => void;
  onClose: () => void;
}

export function PresetsModal({
  presets,
  localProjects,
  activeDesignId,
  activeDesignName,
  designJson,
  importError,
  onLoadPreset,
  onLoadLocalProject,
  onDeleteLocalProject,
  onSaveProject,
  onImportJson,
  onClose
}: Props) {
  const [query, setQuery] = useState("");
  const [saveName, setSaveName] = useState(activeDesignName);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredPresets = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return presets;
    return presets.filter((preset) => presetSearchText(preset).includes(normalized));
  }, [presets, query]);

  const filteredProjects = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return localProjects;
    return localProjects.filter((project) => project.name.toLowerCase().includes(normalized));
  }, [localProjects, query]);

  function exportDesign() {
    const blob = new Blob([designJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slug(activeDesignName)}.hornsim.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  async function importFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    onImportJson(text);
  }

  return (
    <Modal
      title="Design library"
      onClose={onClose}
      wide
      footer={
        <>
          <input
            aria-label="Project name"
            className="modal-name-input"
            value={saveName}
            placeholder="Project name"
            onChange={(event) => setSaveName(event.target.value)}
          />
          <button type="button" onClick={() => onSaveProject(saveName)}>Save to browser</button>
          <button type="button" onClick={() => fileInputRef.current?.click()}>Import file…</button>
          <button type="button" onClick={exportDesign}>Export file</button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            aria-label="Import design file"
            onChange={(event) => {
              importFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </>
      }
    >
      <label className="modal-search">
        <span>Search designs</span>
        <input value={query} placeholder="Search by name, maker, note…" onChange={(event) => setQuery(event.target.value)} autoFocus />
      </label>

      {importError && <p className="modal-error" role="alert">{importError}</p>}

      {filteredProjects.length > 0 && (
        <section className="modal-section" aria-label="Saved projects">
          <h3>Saved on this browser</h3>
          <div className="preset-grid">
            {filteredProjects.map((project) => (
              <article key={project.id} className="preset-tile">
                <div className="preset-tile-thumb preset-tile-thumb--generic" aria-hidden="true">◈</div>
                <div className="preset-tile-body">
                  <strong>{project.name}</strong>
                  <small>Saved {formatDate(project.savedAtIso)}</small>
                </div>
                <div className="preset-tile-actions">
                  <button type="button" onClick={() => { onLoadLocalProject(project.id); onClose(); }}>Load</button>
                  <button type="button" className="ghost-danger" onClick={() => onDeleteLocalProject(project.id)}>Delete</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="modal-section" aria-label="Built-in presets">
        <h3>Instrument &amp; horn presets</h3>
        <div className="preset-grid">
          {filteredPresets.map((preset) => (
            <article key={preset.id} className={`preset-tile${preset.id === activeDesignId ? " is-active" : ""}`}>
              <div className="preset-tile-thumb">
                {preset.presetMetadata ? (
                  <svg role="img" aria-label={`${preset.name} silhouette`} viewBox="0 0 170 230"><path d={preset.presetMetadata.vectorSilhouettePath} /></svg>
                ) : (
                  <span className="preset-tile-thumb--generic" aria-hidden="true">〰</span>
                )}
              </div>
              <div className="preset-tile-body">
                <strong>{preset.name}</strong>
                <small>{preset.presetMetadata ? `${preset.presetMetadata.manufacturer ?? ""} ${preset.presetMetadata.model ?? ""}`.trim() || preset.description : preset.description}</small>
                {preset.presetMetadata && (
                  <small className="preset-tile-freqs">
                    {preset.presetMetadata.frequencyEstimates.slice(0, 5).map((estimate) => estimate.note ?? estimate.label).join(" · ")}
                  </small>
                )}
              </div>
              <div className="preset-tile-actions">
                <button type="button" onClick={() => { onLoadPreset(preset.id); onClose(); }}>Load</button>
              </div>
            </article>
          ))}
          {filteredPresets.length === 0 && filteredProjects.length === 0 && <p className="modal-empty">No designs match “{query}”.</p>}
        </div>
      </section>
    </Modal>
  );
}

function presetSearchText(preset: AcousticDesign): string {
  const metadata = preset.presetMetadata;
  return [
    preset.name,
    preset.description,
    metadata?.category,
    metadata?.manufacturer,
    metadata?.model,
    metadata?.materialComposition,
    ...(metadata?.frequencyEstimates.map((estimate) => `${estimate.label} ${estimate.note ?? ""}`) ?? [])
  ].filter(Boolean).join(" ").toLowerCase();
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "design";
}
