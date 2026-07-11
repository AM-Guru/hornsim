import type { AcousticDesign } from "../model/types";
import { parseDesignJson, serializeDesignJson } from "./designSerialization";

const STORAGE_KEY = "hornsim.projects.v1";

export interface LocalProjectSummary {
  id: string;
  name: string;
  savedAtIso: string;
}

interface StoredProject extends LocalProjectSummary {
  designJson: string;
}

function readStore(): StoredProject[] {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is StoredProject =>
        typeof entry?.id === "string" &&
        typeof entry?.name === "string" &&
        typeof entry?.savedAtIso === "string" &&
        typeof entry?.designJson === "string"
    );
  } catch {
    return [];
  }
}

function writeStore(projects: StoredProject[]): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // Storage may be unavailable (private mode / quota). Fail quietly; the
    // in-memory design is unaffected and the user can still export a file.
  }
}

export function listLocalProjects(): LocalProjectSummary[] {
  return readStore()
    .map(({ id, name, savedAtIso }) => ({ id, name, savedAtIso }))
    .sort((left, right) => right.savedAtIso.localeCompare(left.savedAtIso));
}

// Save (or overwrite by name) the design under a user-chosen name. Returns the
// new summary list so callers can refresh their view.
export function saveLocalProject(name: string, design: AcousticDesign, savedAtIso: string): LocalProjectSummary[] {
  const trimmed = name.trim() || "Untitled design";
  const projects = readStore();
  const existing = projects.find((project) => project.name.toLowerCase() === trimmed.toLowerCase());
  const id = existing?.id ?? `local-${slugify(trimmed)}-${savedAtIso.replace(/[^0-9]/g, "").slice(0, 14)}`;
  const entry: StoredProject = { id, name: trimmed, savedAtIso, designJson: serializeDesignJson(design) };
  const next = existing
    ? projects.map((project) => (project.id === existing.id ? entry : project))
    : [...projects, entry];
  writeStore(next);
  return listLocalProjects();
}

export function loadLocalProject(id: string): AcousticDesign | null {
  const project = readStore().find((candidate) => candidate.id === id);
  if (!project) return null;
  const parsed = parseDesignJson(project.designJson);
  return parsed.ok ? parsed.design : null;
}

export function deleteLocalProject(id: string): LocalProjectSummary[] {
  writeStore(readStore().filter((project) => project.id !== id));
  return listLocalProjects();
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "design";
}
