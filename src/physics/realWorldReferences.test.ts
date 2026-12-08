/// <reference types="node" />

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { presetDesigns } from "../presets/presets";
import { voicePresetPhysically } from "../presets/voicing";
import { compileCalibrated } from "./engine/render";
import { findRealWorldReference, matchReference, modelTonesHz, realWorldReferences, worstCents } from "./realWorldReferences";

const samplesRoot = join(dirname(fileURLToPath(import.meta.url)), "../../public/calibration-samples");

describe("real-world references", () => {
  it("point at presets and recordings that exist", () => {
    for (const reference of realWorldReferences) {
      expect(presetDesigns.some((preset) => preset.id === reference.presetId), reference.presetId).toBe(true);
      expect(reference.published || reference.recording, reference.presetId).toBeTruthy();
      if (reference.recording) expect(existsSync(join(samplesRoot, reference.recording.file)), reference.recording.file).toBe(true);
    }
    expect(new Set(realWorldReferences.map((reference) => reference.presetId)).size).toBe(realWorldReferences.length);
  });

  it("keeps each preset's documented tones in step with the published notes", () => {
    for (const reference of realWorldReferences) {
      if (!reference.published || reference.compare !== "voices") continue;
      const preset = presetDesigns.find((candidate) => candidate.id === reference.presetId)!;
      const estimates = (preset.presetMetadata?.frequencyEstimates ?? []).map((estimate) => estimate.frequencyHz);
      // Lip-blown presets document no fixed chord: their note is the player's choice.
      if (estimates.length === 0) continue;
      expect(estimates.length, reference.presetId).toBe(reference.published.frequenciesHz.length);
      reference.published.frequenciesHz.forEach((frequency, index) => {
        expect(Math.abs(1200 * Math.log2(estimates[index] / frequency)), `${reference.presetId} tone ${index + 1}`).toBeLessThan(15);
      });
    }
  });

  it("pairs each documented tone with the nearest model tone", () => {
    const reference = findRealWorldReference({ id: "preset-nathan-k5la" })!;
    const rows = matchReference(reference, [305, 371, 417, 499, 630]);
    expect(rows).toHaveLength(5);
    expect(rows[0].modelHz).toBe(305);
    expect(rows[0].centsVsPublished!).toBeCloseTo(1200 * Math.log2(305 / 311.13), 5);
    expect(rows[4].centsVsRecording!).toBeLessThan(0);
    expect(worstCents(rows)).toBeLessThan(40);
    expect(matchReference(reference, [])[0].modelHz).toBeNull();
    expect(findRealWorldReference({ id: "no-such-design" })).toBeNull();
  });

  // The physical engine has to arrive at the real horn's notes from the
  // preset's geometry and generator alone.
  it.each(realWorldReferences.map((reference) => [reference.presetId, reference] as const))("%s sounds its real-world notes", (_id, reference) => {
    const design = voicePresetPhysically(presetDesigns.find((preset) => preset.id === reference.presetId)!);
    const result = compileCalibrated(design, { seconds: 0.75 });
    const rows = matchReference(reference, modelTonesHz(design, result, reference.compare));
    for (const row of rows) expect(row.modelHz, `${reference.presetId} has no tone near ${row.publishedHz ?? row.recordedHz} Hz`).not.toBeNull();
    // Within about a quarter-tone of the published note. Recordings of
    // individual horns themselves stray 50-100 cents from the catalogue, so a
    // preset known only from one recording gets a semitone.
    const tolerance = reference.published ? 60 : 110;
    expect(worstCents(rows), JSON.stringify(rows.map((row) => [row.publishedHz ?? row.recordedHz, row.modelHz?.toFixed(1)]))).toBeLessThan(tolerance);
  }, 60_000);
});
