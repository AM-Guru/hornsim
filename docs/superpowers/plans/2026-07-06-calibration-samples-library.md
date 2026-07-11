# Calibration Samples Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a small local library of sourced train-horn, air-raid-siren, and tornado-siren calibration audio samples plus a validated JSON metadata index.

**Architecture:** Keep samples as static Vite assets under `public/calibration-samples`. Store provenance, classification, and technical analysis metadata in `public/calibration-samples/index.json`. Add one focused Vitest file that validates metadata shape, unique IDs, referenced files, nonzero file sizes, and rough media duration consistency.

**Tech Stack:** TypeScript, Vitest, Node `fs/path`, Vite public assets, Wikimedia Commons direct media URLs, Internet Archive direct media URLs, `ffmpeg`/`ffprobe` for excerpts and metadata.

---

## File Map

- Create `public/calibration-samples/index.json`: schema version, generation date, and all sample metadata.
- Create `public/calibration-samples/train-horn/*`: local train horn calibration clips.
- Create `public/calibration-samples/air-raid-siren/*`: local air-raid siren calibration clips.
- Create `public/calibration-samples/tornado-siren/*`: local tornado siren calibration clips.
- Create `src/physics/calibrationSamples.test.ts`: validates the JSON index and static file references.
- Modify `docs/superpowers/plans/2026-07-06-calibration-samples-library.md`: check off each completed task.

## Task 1: Add Failing Index Validation Test

**Files:**
- Create: `src/physics/calibrationSamples.test.ts`

- [x] **Step 1: Write the failing test**

Create `src/physics/calibrationSamples.test.ts` with this content:

```ts
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

type HornType = "train-horn" | "air-raid-siren" | "tornado-siren";

interface CalibrationSampleIndex {
  schemaVersion: number;
  generatedAt: string;
  samples: CalibrationSample[];
}

interface CalibrationSample {
  id: string;
  hornType: HornType;
  displayName: string;
  file: string;
  format: string;
  durationSeconds: number;
  sampleRateHz?: number;
  channels?: number;
  bitrateKbps?: number;
  source: {
    title: string;
    pageUrl: string;
    downloadUrl: string;
    sourceName: string;
    creator?: string;
    license?: string;
    attribution?: string;
    usageTerms?: string;
  };
  classification: {
    family: string;
    mechanism: string;
    model?: string;
    manufacturer?: string;
  };
  analysisNotes: string[];
  warnings?: string[];
}

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sampleRoot = join(repoRoot, "public", "calibration-samples");
const indexPath = join(sampleRoot, "index.json");

function readIndex(): CalibrationSampleIndex {
  return JSON.parse(readFileSync(indexPath, "utf8")) as CalibrationSampleIndex;
}

describe("calibration sample library", () => {
  it("provides a versioned sample index with the requested horn categories", () => {
    const index = readIndex();

    expect(index.schemaVersion).toBe(1);
    expect(index.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(index.samples.length).toBeGreaterThanOrEqual(9);

    const counts = index.samples.reduce<Record<HornType, number>>(
      (byType, sample) => {
        byType[sample.hornType] += 1;
        return byType;
      },
      { "train-horn": 0, "air-raid-siren": 0, "tornado-siren": 0 }
    );

    expect(counts["train-horn"]).toBeGreaterThanOrEqual(3);
    expect(counts["air-raid-siren"]).toBeGreaterThanOrEqual(3);
    expect(counts["tornado-siren"]).toBeGreaterThanOrEqual(3);
  });

  it("uses unique stable IDs and points every index entry at an existing local file", () => {
    const index = readIndex();
    const ids = new Set<string>();

    for (const sample of index.samples) {
      expect(ids.has(sample.id)).toBe(false);
      ids.add(sample.id);
      expect(sample.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(sample.file.startsWith(`${sample.hornType}/`)).toBe(true);
      expect(sample.file.includes("..")).toBe(false);

      const filePath = join(sampleRoot, sample.file);
      expect(existsSync(filePath)).toBe(true);
      expect(statSync(filePath).size).toBeGreaterThan(8_000);
    }
  });

  it("records source, classification, and analysis metadata for every sample", () => {
    const index = readIndex();

    for (const sample of index.samples) {
      expect(sample.displayName.trim()).not.toBe("");
      expect(["ogg", "mp3", "wav", "m4a"].includes(sample.format)).toBe(true);
      expect(sample.durationSeconds).toBeGreaterThan(0.5);
      expect(sample.durationSeconds).toBeLessThanOrEqual(90);

      expect(sample.source.title.trim()).not.toBe("");
      expect(sample.source.pageUrl).toMatch(/^https?:\/\//);
      expect(sample.source.downloadUrl).toMatch(/^https?:\/\//);
      expect(sample.source.sourceName.trim()).not.toBe("");

      expect(sample.classification.family.trim()).not.toBe("");
      expect(sample.classification.mechanism.trim()).not.toBe("");
      expect(sample.analysisNotes.length).toBeGreaterThan(0);
      expect(sample.analysisNotes.every((note) => note.trim().length > 10)).toBe(true);
    }
  });
});
```

- [x] **Step 2: Run the test to verify it fails**

Run:

```bash
npm run test -- src/physics/calibrationSamples.test.ts
```

Expected: FAIL with an `ENOENT` error for `public/calibration-samples/index.json`.

- [x] **Step 3: Commit the failing test**

Run:

```bash
git add src/physics/calibrationSamples.test.ts docs/superpowers/plans/2026-07-06-calibration-samples-library.md
git commit -m "test: define calibration sample index contract"
```

## Task 2: Download And Normalize Calibration Samples

**Files:**
- Create: `public/calibration-samples/train-horn/train-horn-nathan-k5la-commons.ogg`
- Create: `public/calibration-samples/train-horn/train-horn-leslie-a200-156-commons.ogg`
- Create: `public/calibration-samples/train-horn/train-horn-diesel-pass-gold-tape.mp3`
- Create: `public/calibration-samples/air-raid-siren/air-raid-siren-china-commons.ogg`
- Create: `public/calibration-samples/air-raid-siren/air-raid-siren-ukraine-commons.ogg`
- Create: `public/calibration-samples/air-raid-siren/air-raid-siren-luftschutzsirene-commons.ogg`
- Create: `public/calibration-samples/tornado-siren/tornado-siren-thunderbolt-1003-commons.ogg`
- Create: `public/calibration-samples/tornado-siren/tornado-siren-aca-allertor-125-commons.ogg`
- Create: `public/calibration-samples/tornado-siren/tornado-siren-whelen-commons.ogg`

- [x] **Step 1: Create asset directories**

Run:

```bash
mkdir -p public/calibration-samples/train-horn public/calibration-samples/air-raid-siren public/calibration-samples/tornado-siren /tmp/hornsim-calibration-sources
```

- [x] **Step 2: Download short source audio files directly**

Run:

```bash
curl -L "https://upload.wikimedia.org/wikipedia/commons/8/89/AirChime_K5LA.ogg" -o "public/calibration-samples/train-horn/train-horn-nathan-k5la-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/0/0f/Leslie_A200-156.ogg" -o "public/calibration-samples/train-horn/train-horn-leslie-a200-156-commons.ogg"
curl -L "https://archive.org/download/GOLD_TAPE_47_48_49_Trains/G48-11-Diesel%20Train%20Passes%20with%20Horn.mp3" -o "public/calibration-samples/train-horn/train-horn-diesel-pass-gold-tape.mp3"
curl -L "https://upload.wikimedia.org/wikipedia/commons/f/ff/Air_Raid_Alert_-_Ukraine_during_russian_invasion_2022.ogg" -o "public/calibration-samples/air-raid-siren/air-raid-siren-ukraine-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/d/d9/De-Luftschutzsirene.ogg" -o "public/calibration-samples/air-raid-siren/air-raid-siren-luftschutzsirene-commons.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/b/b2/Whelen.ogg" -o "public/calibration-samples/tornado-siren/tornado-siren-whelen-commons.ogg"
```

- [x] **Step 3: Download long source files to temporary storage**

Run:

```bash
curl -L "https://upload.wikimedia.org/wikipedia/commons/3/36/Air_raid_alarm_in_China.ogg" -o "/tmp/hornsim-calibration-sources/air-raid-alarm-in-china.ogg"
curl -L "https://upload.wikimedia.org/wikipedia/commons/5/58/Federal_Signal_Thunderbolt_1003_video.ogv" -o "/tmp/hornsim-calibration-sources/federal-signal-thunderbolt-1003-video.ogv"
curl -L "https://upload.wikimedia.org/wikipedia/commons/3/3f/ACA_Allertor_125_video.ogv" -o "/tmp/hornsim-calibration-sources/aca-allertor-125-video.ogv"
```

- [x] **Step 4: Extract manageable educational clips from long sources**

Run:

```bash
ffmpeg -y -ss 00:00:15 -t 00:00:45 -i "/tmp/hornsim-calibration-sources/air-raid-alarm-in-china.ogg" -vn -acodec libopus -b:a 96k "public/calibration-samples/air-raid-siren/air-raid-siren-china-commons.ogg"
ffmpeg -y -ss 00:00:50 -t 00:00:30 -i "/tmp/hornsim-calibration-sources/federal-signal-thunderbolt-1003-video.ogv" -vn -acodec libopus -b:a 96k "public/calibration-samples/tornado-siren/tornado-siren-thunderbolt-1003-commons.ogg"
ffmpeg -y -ss 00:00:55 -t 00:00:30 -i "/tmp/hornsim-calibration-sources/aca-allertor-125-video.ogv" -vn -acodec libopus -b:a 96k "public/calibration-samples/tornado-siren/tornado-siren-aca-allertor-125-commons.ogg"
```

- [x] **Step 5: Inspect resulting media metadata**

Run:

```bash
for file in public/calibration-samples/*/*; do
  ffprobe -v error -show_entries format=duration,bit_rate -show_entries stream=codec_name,sample_rate,channels -of json "$file"
done
```

Expected: every file reports finite duration, audio stream codec, sample rate, and channel count.

## Task 3: Add JSON Index And Pass Validation

**Files:**
- Create: `public/calibration-samples/index.json`

- [x] **Step 1: Write the JSON index**

Create `public/calibration-samples/index.json` with `schemaVersion: 1`, `generatedAt: "2026-07-06"`, and one metadata object per downloaded sample. Use the verified durations, sample rates, channels, and bitrates from `ffprobe`.

Each entry must include:

- `id`
- `hornType`
- `displayName`
- `file`
- `format`
- `durationSeconds`
- `sampleRateHz`
- `channels`
- `bitrateKbps`
- `source.title`
- `source.pageUrl`
- `source.downloadUrl`
- `source.sourceName`
- `source.creator`
- `source.license`
- `source.attribution`
- `source.usageTerms`
- `classification.family`
- `classification.mechanism`
- `classification.model` where known
- `classification.manufacturer` where known
- `analysisNotes`
- `warnings` for excerpts or unclear source limitations

- [x] **Step 2: Run the focused test**

Run:

```bash
npm run test -- src/physics/calibrationSamples.test.ts
```

Expected: PASS.

- [x] **Step 3: Commit the sample library**

Run:

```bash
git add public/calibration-samples src/physics/calibrationSamples.test.ts docs/superpowers/plans/2026-07-06-calibration-samples-library.md
git commit -m "feat: add calibration sample library"
```

## Task 4: Build Verification

**Files:**
- Modify: `docs/superpowers/plans/2026-07-06-calibration-samples-library.md`

- [x] **Step 1: Run project tests**

Run:

```bash
npm run test
```

Expected: PASS.

- [x] **Step 2: Run production build**

Run:

```bash
npm run build
```

Expected: PASS.

- [x] **Step 3: Check repository status**

Run:

```bash
git status --short
```

Expected: only this plan file may be modified for checked-off task status.

- [x] **Step 4: Commit final plan status**

Run:

```bash
git add docs/superpowers/plans/2026-07-06-calibration-samples-library.md
git commit -m "docs: record calibration sample implementation"
```
