# Preset-Linked Calibration Samples Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand HornSim's static calibration sample library so every built-in preset maps to multiple sourced real-world or acoustic-analog audio samples with manufacturer, model, mechanism, source, recording-context, and match-quality metadata.

**Architecture:** Keep all audio as Vite public assets under `public/calibration-samples`. Upgrade `public/calibration-samples/index.json` to schema version 2 with `presetMappings`, source/classification details, and recording context. Update `src/physics/calibrationSamples.test.ts` to import `presetDesigns`, enforce preset coverage, validate new matching semantics, and continue checking local file existence.

**Tech Stack:** TypeScript, Vitest, Vite public assets, Node `fs/path`, Wikimedia Commons API/direct media URLs, Internet Archive direct media URLs, NASA/Internet Archive launch sounds, `ffprobe` for technical media metadata.

---

## File Map

- Modify `src/physics/calibrationSamples.test.ts`: expand types and validation for schema v2, preset coverage, match types, source metadata, recording context, and existing local media checks.
- Modify `public/calibration-samples/index.json`: add schema v2 fields and map every existing/new sample to preset IDs.
- Add files under `public/calibration-samples/train-horn/`: additional Nathan, Leslie, WABCO, Prime, and general train-horn references.
- Add files under `public/calibration-samples/siren/`: additional civil-defense, air-raid, tornado, and mechanical-siren references.
- Add files under `public/calibration-samples/steam-whistle/`: steam whistle references.
- Add files under `public/calibration-samples/wind-instrument/`: trumpet and trombone references.
- Add files under `public/calibration-samples/vuvuzela/`: vuvuzela references.
- Add files under `public/calibration-samples/rocket-nozzle/`: NASA launch/exhaust acoustic analogs.
- Add files under `public/calibration-samples/generic-horn/`: generic horn/acoustic horn analogs.
- Modify `docs/superpowers/plans/2026-07-06-preset-linked-calibration-samples.md`: check off implementation steps.

## Task 1: Add Failing Schema And Coverage Test

**Files:**
- Modify: `src/physics/calibrationSamples.test.ts`

- [x] **Step 1: Replace the test with schema v2 coverage validation**

Use this implementation for `src/physics/calibrationSamples.test.ts`:

```ts
/// <reference types="node" />

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { presetDesigns } from "../presets/presets";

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
const validHornTypes: HornType[] = ["train-horn", "siren", "steam-whistle", "wind-instrument", "vuvuzela", "rocket-nozzle", "generic-horn"];
const validMatchTypes: MatchType[] = ["exact-model", "same-family", "same-mechanism", "environment-variant", "acoustic-analog"];
const presetIds = new Set(presetDesigns.map((preset) => preset.id));

function readIndex(): CalibrationSampleIndex {
  return JSON.parse(readFileSync(indexPath, "utf8")) as CalibrationSampleIndex;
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

    for (const preset of presetDesigns) {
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
});
```

- [x] **Step 2: Run the focused test and confirm the schema failure**

Run:

```bash
npm run test -- src/physics/calibrationSamples.test.ts
```

Expected: FAIL because the current `index.json` is still schema version 1 and lacks `presetMappings` and `recordingContext`.

- [x] **Step 3: Commit the failing coverage test**

Run:

```bash
git add src/physics/calibrationSamples.test.ts docs/superpowers/plans/2026-07-06-preset-linked-calibration-samples.md
git commit -m "test: require preset-linked calibration coverage"
```

## Task 2: Download Additional Source Samples

**Files:**
- Create additional audio files under `public/calibration-samples/train-horn/`
- Create additional audio files under `public/calibration-samples/siren/`
- Create additional audio files under `public/calibration-samples/steam-whistle/`
- Create additional audio files under `public/calibration-samples/wind-instrument/`
- Create additional audio files under `public/calibration-samples/vuvuzela/`
- Create additional audio files under `public/calibration-samples/rocket-nozzle/`
- Create additional audio files under `public/calibration-samples/generic-horn/`

- [x] **Step 1: Create expanded asset directories**

Run:

```bash
mkdir -p public/calibration-samples/train-horn public/calibration-samples/siren public/calibration-samples/steam-whistle public/calibration-samples/wind-instrument public/calibration-samples/vuvuzela public/calibration-samples/rocket-nozzle public/calibration-samples/generic-horn
```

- [x] **Step 2: Download train horn references**

Run:

```bash
curl -L "https://upload.wikimedia.org/wikipedia/commons/a/ab/Sound_of_American_Train_Horn_Nathan_Airchime_K5LA.ogg" -o "public/calibration-samples/train-horn/train-horn-nathan-k5la-synth-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/f/f3/Nathan_P5.ogg" -o "public/calibration-samples/train-horn/train-horn-nathan-p5-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/3/30/Sound_of_American_Train_Horn_Nathan_Airchime_P5.ogg" -o "public/calibration-samples/train-horn/train-horn-nathan-p5-synth-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/3/35/Nathan_M5.ogg" -o "public/calibration-samples/train-horn/train-horn-nathan-m5-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/9/98/Leslie_S-5T.ogg" -o "public/calibration-samples/train-horn/train-horn-leslie-s5t-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/9/9c/Leslie_S-3L.ogg" -o "public/calibration-samples/train-horn/train-horn-leslie-s3l-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/8/8a/WABCO_E2.ogg" -o "public/calibration-samples/train-horn/train-horn-wabco-e2-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/7/7b/WABCO_E2-B1.ogg" -o "public/calibration-samples/train-horn/train-horn-wabco-e2-b1-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/7/74/Prime_PM-920.ogg" -o "public/calibration-samples/train-horn/train-horn-prime-pm920-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/3/35/Prime_PM-990.ogg" -o "public/calibration-samples/train-horn/train-horn-prime-pm990-commons.ogg"
```

- [x] **Step 3: Download siren references**

Run:

```bash
curl -L "https://ia800809.us.archive.org/15/items/Sound_Effects_2/air%20raid%20siren.mp3" -o "public/calibration-samples/siren/siren-air-raid-sound-effects-2.mp3"
curl -L "https://archive.org/download/Sound_Effects_2/air%20raid%20siren%202.ogg" -o "public/calibration-samples/siren/siren-air-raid-2-sound-effects-2.ogg"
```

The existing first-wave Commons siren files under `air-raid-siren/` and `tornado-siren/` remain part of the expanded schema. Direct Commons siren downloads may return HTTP 429 during this task; do not commit those HTML error bodies.

- [x] **Step 4: Download wind, vuvuzela, steam, rocket, and generic horn references**

Run:

```bash
curl -L "https://upload.wikimedia.org/wikipedia/commons/b/b9/Vuvuzela_single_note.ogg" -o "public/calibration-samples/vuvuzela/vuvuzela-single-note-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/3/39/Vuvuzela_harmonics_1_to_3.ogg" -o "public/calibration-samples/vuvuzela/vuvuzela-harmonics-1-to-3-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/c/ca/Vuvuzela_harmonics_1_to_3_and_a_squirt_of_4.ogg" -o "public/calibration-samples/vuvuzela/vuvuzela-harmonics-1-to-4-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/f/f7/06._F5-trumpet.ogg" -o "public/calibration-samples/wind-instrument/wind-instrument-trumpet-f5-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/e/e3/Harmon_no_stem_trumpet_demo.ogg" -o "public/calibration-samples/wind-instrument/wind-instrument-trumpet-harmon-no-stem-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/8/85/Bucket_mute_trumpet_demo.ogg" -o "public/calibration-samples/wind-instrument/wind-instrument-trumpet-bucket-mute-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/a/ac/Cracow_trumpet_signal.ogg" -o "public/calibration-samples/wind-instrument/wind-instrument-trumpet-cracow-signal-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/3/35/Sad_Trombone-Joe_Lamb-665429450.ogg" -o "public/calibration-samples/wind-instrument/wind-instrument-trombone-sad-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/8/87/Jazz_Trombone.ogg" -o "public/calibration-samples/wind-instrument/wind-instrument-trombone-jazz-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/c/c8/Trombone-fluttertounging.ogg" -o "public/calibration-samples/wind-instrument/wind-instrument-trombone-fluttertonguing-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/5/51/WWS_SteamWhistle.ogg" -o "public/calibration-samples/steam-whistle/steam-whistle-wws-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/4/4d/2010_UP844_Whistle.ogg" -o "public/calibration-samples/steam-whistle/steam-whistle-up844-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/c/c6/Parovoz_sound.ogg" -o "public/calibration-samples/steam-whistle/steam-whistle-parovoz-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/c/ca/Steam_whistle_blow.ogg" -o "public/calibration-samples/steam-whistle/steam-whistle-blow-commons.ogg"
curl -L "https://archive.org/download/NasaAudioHighlightReels/Launch-Sound_Far-Rumble.ogg" -o "public/calibration-samples/rocket-nozzle/rocket-nozzle-far-rumble-nasa.ogg"
curl -L "https://archive.org/download/NasaAudioHighlightReels/Launch-Sound_Juno-Launch.ogg" -o "public/calibration-samples/rocket-nozzle/rocket-nozzle-juno-launch-nasa.ogg"
curl -L "https://archive.org/download/NasaAudioHighlightReels/Launch-Sound_Delta-2-Launch.ogg" -o "public/calibration-samples/rocket-nozzle/rocket-nozzle-delta-2-launch-nasa.ogg"
curl -L "https://archive.org/download/Sound_Effects_2/Fog_Horn.ogg" -o "public/calibration-samples/generic-horn/generic-horn-fog-horn-sound-effects-2.ogg"
curl -L "https://archive.org/download/Sound_Effects_2/Ship%20Horns.ogg" -o "public/calibration-samples/generic-horn/generic-horn-ship-horns-sound-effects-2.ogg"
curl -L "https://archive.org/download/Sound_Effects_2/Horn%209.ogg" -o "public/calibration-samples/generic-horn/generic-horn-horn-9-sound-effects-2.ogg"
```

- [x] **Step 5: Inspect media metadata**

Run:

```bash
for file in public/calibration-samples/*/*; do
  ffprobe -v error -show_entries format=duration,bit_rate -show_entries stream=codec_name,sample_rate,channels -of json "$file"
done
```

Expected: every file reports finite duration, an audio codec, sample rate, and channel count.

## Task 3: Upgrade Index To Schema Version 2

**Files:**
- Modify: `public/calibration-samples/index.json`

- [x] **Step 1: Rewrite the index with schema v2 fields**

Update every sample in `public/calibration-samples/index.json` to include:

- `schemaVersion: 2`
- `hornType`
- `presetMappings`
- source details with `creator`, `license`, `attribution`, and `usageTerms`
- `classification.family`
- `classification.mechanism`
- `classification.manufacturer`
- `classification.model`
- `recordingContext.environment`
- `recordingContext.microphoneOrEnvironment`
- `recordingContext.isSynthesized`
- `recordingContext.isExcerpt`
- `analysisNotes`

Map all `presetDesigns` IDs to at least two samples. Use exact mappings for available model-labeled recordings and same-family/acoustic-analog mappings for abstract presets and rare train-horn variants.

- [x] **Step 2: Run the focused coverage test**

Run:

```bash
npm run test -- src/physics/calibrationSamples.test.ts
```

Expected: PASS.

- [x] **Step 3: Commit the expanded library**

Run:

```bash
git add public/calibration-samples src/physics/calibrationSamples.test.ts docs/superpowers/plans/2026-07-06-preset-linked-calibration-samples.md
git commit -m "feat: expand preset-linked calibration samples"
```

## Task 4: Full Verification

**Files:**
- Modify: `docs/superpowers/plans/2026-07-06-preset-linked-calibration-samples.md`

- [x] **Step 1: Run all tests**

Run:

```bash
npm run test
```

Expected: PASS.

- [x] **Step 2: Run the production build**

Run:

```bash
npm run build
```

Expected: PASS.

- [x] **Step 3: Check library size and git status**

Run:

```bash
du -sh public/calibration-samples
git status --short
```

Expected: sample library remains modest for Git and only this plan file may be modified for checkbox status.

- [x] **Step 4: Commit final plan status**

Run:

```bash
git add docs/superpowers/plans/2026-07-06-preset-linked-calibration-samples.md
git commit -m "docs: record preset-linked sample expansion"
```
