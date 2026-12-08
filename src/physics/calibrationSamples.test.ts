/// <reference types="node" />

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { presetDesigns } from "../presets/presets";
import { physicalPresets } from "../presets/physicalPresets";

type HornType =
  | "train-horn"
  | "siren"
  | "steam-whistle"
  | "wind-instrument"
  | "vuvuzela"
  | "rocket-nozzle"
  | "generic-horn";

type MatchType = "exact-model" | "same-family" | "same-mechanism" | "environment-variant" | "acoustic-analog";

interface CalibrationSampleIndex {
  schemaVersion: number;
  generatedAt: string;
  samples: CalibrationSample[];
}

interface PresetMapping {
  presetId: string;
  matchType: MatchType;
  confidence: "sourced" | "engineering-estimate" | "approximation";
  notes: string;
}

interface CalibrationSample {
  id: string;
  hornType: HornType;
  displayName: string;
  file: string;
  format: string;
  durationSeconds: number;
  sampleRateHz: number;
  channels: number;
  bitrateKbps: number;
  presetMappings: PresetMapping[];
  source: {
    title: string;
    pageUrl: string;
    downloadUrl: string;
    sourceName: string;
    creator: string;
    license: string;
    attribution: string;
    usageTerms: string;
  };
  classification: {
    family: string;
    mechanism: string;
    manufacturer: string;
    model: string;
    variant?: string;
  };
  recordingContext: {
    environment: string;
    microphoneOrEnvironment: string;
    isSynthesized: boolean;
    isExcerpt: boolean;
  };
  analysisNotes: string[];
  warnings?: string[];
}

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sampleRoot = join(repoRoot, "public", "calibration-samples");
const indexPath = join(sampleRoot, "index.json");
const thirdPartyNoticesPath = join(repoRoot, "THIRD_PARTY_NOTICES.md");
const validHornTypes: HornType[] = ["train-horn", "siren", "steam-whistle", "wind-instrument", "vuvuzela", "rocket-nozzle", "generic-horn"];
const validMatchTypes: MatchType[] = ["exact-model", "same-family", "same-mechanism", "environment-variant", "acoustic-analog"];
const presetIds = new Set(presetDesigns.map((preset) => preset.id));

function readIndex(): CalibrationSampleIndex {
  return JSON.parse(readFileSync(indexPath, "utf8")) as CalibrationSampleIndex;
}

function listMediaFiles(directory: string, prefix = ""): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return listMediaFiles(join(directory, entry.name), relativePath);
    return /\.(?:mp3|ogg|wav|m4a)$/.test(entry.name) ? [relativePath] : [];
  });
}

describe("preset-linked calibration sample library", () => {
  it("uses the expanded schema and provides a broad source library", () => {
    const index = readIndex();

    expect(index.schemaVersion).toBe(2);
    expect(index.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(index.samples.length).toBeGreaterThanOrEqual(35);

    const hornTypes = new Set(index.samples.map((sample) => sample.hornType));
    for (const hornType of validHornTypes) {
      expect(hornTypes.has(hornType)).toBe(true);
    }
  });

  it("maps every built-in preset to at least two reference samples", () => {
    const index = readIndex();
    const sampleCountsByPreset = new Map<string, number>();

    for (const sample of index.samples) {
      for (const mapping of sample.presetMappings) {
        sampleCountsByPreset.set(mapping.presetId, (sampleCountsByPreset.get(mapping.presetId) ?? 0) + 1);
      }
    }

    // Presets authored purely from physics (no source recordings) are exempt.
    const physicsOnly = new Set(physicalPresets.map((preset) => preset.id));
    for (const preset of presetDesigns.filter((candidate) => !physicsOnly.has(candidate.id))) {
      expect(sampleCountsByPreset.get(preset.id) ?? 0, `${preset.id} should have mapped samples`).toBeGreaterThanOrEqual(2);
    }
  });

  it("uses valid IDs, preset mappings, and match semantics", () => {
    const index = readIndex();
    const ids = new Set<string>();

    for (const sample of index.samples) {
      expect(ids.has(sample.id)).toBe(false);
      ids.add(sample.id);
      expect(sample.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(validHornTypes).toContain(sample.hornType);
      expect(sample.presetMappings.length).toBeGreaterThan(0);

      for (const mapping of sample.presetMappings) {
        expect(presetIds.has(mapping.presetId), `${sample.id} maps unknown preset ${mapping.presetId}`).toBe(true);
        expect(validMatchTypes).toContain(mapping.matchType);
        expect(["sourced", "engineering-estimate", "approximation"]).toContain(mapping.confidence);
        expect(mapping.notes.trim().length).toBeGreaterThan(10);
      }
    }
  });

  it("points every index entry at an existing local media file", () => {
    const index = readIndex();

    for (const sample of index.samples) {
      expect(sample.file.includes("..")).toBe(false);
      const filePath = join(sampleRoot, sample.file);
      expect(existsSync(filePath), `${sample.file} should exist`).toBe(true);
      expect(statSync(filePath).size).toBeGreaterThan(8_000);
    }
  });

  it("records source, classification, recording context, and analysis metadata for every sample", () => {
    const index = readIndex();

    for (const sample of index.samples) {
      expect(sample.displayName.trim()).not.toBe("");
      expect(["ogg", "mp3", "wav", "m4a"].includes(sample.format)).toBe(true);
      expect(sample.durationSeconds).toBeGreaterThan(0.5);
      expect(sample.durationSeconds).toBeLessThanOrEqual(180);
      expect(sample.sampleRateHz).toBeGreaterThan(0);
      expect(sample.channels).toBeGreaterThan(0);
      expect(sample.bitrateKbps).toBeGreaterThan(0);

      expect(sample.source.title.trim()).not.toBe("");
      expect(sample.source.pageUrl).toMatch(/^https?:\/\//);
      expect(sample.source.downloadUrl).toMatch(/^https?:\/\//);
      expect(sample.source.sourceName.trim()).not.toBe("");
      expect(sample.source.creator.trim()).not.toBe("");
      expect(sample.source.license.trim()).not.toBe("");
      expect(sample.source.license).not.toMatch(/not specified|unknown/i);
      expect(sample.source.attribution.trim()).not.toBe("");
      expect(sample.source.usageTerms.trim()).not.toBe("");

      expect(sample.classification.family.trim()).not.toBe("");
      expect(sample.classification.mechanism.trim()).not.toBe("");
      expect(sample.classification.manufacturer.trim()).not.toBe("");
      expect(sample.classification.model.trim()).not.toBe("");
      expect(sample.recordingContext.environment.trim()).not.toBe("");
      expect(sample.recordingContext.microphoneOrEnvironment.trim()).not.toBe("");
      expect(typeof sample.recordingContext.isSynthesized).toBe("boolean");
      expect(typeof sample.recordingContext.isExcerpt).toBe("boolean");
      expect(sample.analysisNotes.length).toBeGreaterThan(0);
      expect(sample.analysisNotes.every((note) => note.trim().length > 10)).toBe(true);
    }
  });

  it("preserves a third-party notice for every bundled recording", () => {
    const notices = readFileSync(thirdPartyNoticesPath, "utf8");

    for (const file of listMediaFiles(sampleRoot)) {
      expect(notices, `${file} should be listed in THIRD_PARTY_NOTICES.md`).toContain(`\`${file}\``);
    }
  });
});
