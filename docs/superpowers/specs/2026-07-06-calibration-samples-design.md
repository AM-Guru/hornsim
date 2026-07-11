# Calibration Samples Library Design

## Goal

Add a curated library of real-world calibration sound samples for HornSim so later analysis can compare simulated output against recordings of train horns, air-raid sirens, and tornado sirens.

The library is intended for educational exploration and acoustic comparison. It should favor variety and traceable provenance over strict commercial redistribution suitability.

## Scope

The first version will add:

- Local audio files grouped by horn type.
- A JSON index that describes every sample, source, attribution, horn type, technical metadata, and analysis notes.
- Validation that every indexed file exists and has enough metadata for later tooling.

The first version will not add a full playback UI, spectrogram viewer, automatic pitch extraction, or model-fitting workflow. Those can build on the sample index later.

## Asset Layout

Create:

```text
public/calibration-samples/
  index.json
  train-horn/
  air-raid-siren/
  tornado-siren/
```

Use stable, descriptive filenames:

```text
train-horn-nathan-k5la-commons.ogg
train-horn-leslie-a200-156-commons.ogg
air-raid-siren-china-commons.ogg
tornado-siren-thunderbolt-1003-commons.ogg
```

Filenames should encode the horn type, known model or distinguishing source label, and source family. If a source filename is vague, the local filename should still be useful to a child or educator browsing the folder.

## Source Strategy

Use multiple sources and multiple examples per type where practical:

- Wikimedia Commons locomotive horn and warning-siren files.
- Internet Archive public sound-effect collections for additional train horn variety.
- Other accessible educational/public media sources when they provide direct audio downloads and usable provenance.

Licensing is not a strict filter for this educational project. However, the JSON must still record license, usage, attribution, and source terms when they are known. If terms are unclear, mark them explicitly instead of omitting the field.

Avoid downloading very large collections wholesale. Prefer short representative clips. For long recordings, keep the original file only if it is already small enough for the repo; otherwise prefer a short excerpt if the toolchain can create one without losing provenance.

## Metadata Schema

`index.json` will contain:

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-07-06",
  "samples": [
    {
      "id": "train-horn-nathan-k5la-commons",
      "hornType": "train-horn",
      "displayName": "Nathan AirChime K5LA",
      "file": "train-horn/train-horn-nathan-k5la-commons.ogg",
      "format": "ogg",
      "durationSeconds": 8.7,
      "source": {
        "title": "AirChime K5LA.ogg",
        "pageUrl": "https://commons.wikimedia.org/wiki/File:AirChime_K5LA.ogg",
        "downloadUrl": "https://upload.wikimedia.org/...",
        "creator": "HarveyHenkelmann",
        "license": "recorded from source page",
        "sourceName": "Wikimedia Commons"
      },
      "classification": {
        "family": "locomotive air horn",
        "model": "Nathan AirChime K5LA",
        "mechanism": "compressed-air multi-chime horn"
      },
      "analysisNotes": [
        "Five-chime chord reference.",
        "Useful for comparing simulated multi-bell beating and spectral spread."
      ]
    }
  ]
}
```

Required sample fields:

- `id`
- `hornType`
- `displayName`
- `file`
- `format`
- `durationSeconds`
- `source.title`
- `source.pageUrl`
- `source.downloadUrl`
- `source.sourceName`
- `classification.family`
- `classification.mechanism`
- `analysisNotes`

Optional fields:

- `sampleRateHz`
- `channels`
- `bitrateKbps`
- `source.creator`
- `source.license`
- `source.attribution`
- `source.usageTerms`
- `capturedLocation`
- `capturedDate`
- `model`
- `manufacturer`
- `warnings`

## Integration Boundary

The sample library should be static data. It should not alter the existing solver or `src/physics/calibrationDatasets.ts` yet.

Add a small test that reads `public/calibration-samples/index.json`, verifies required fields, verifies unique IDs, and checks that each referenced local audio file exists and has nonzero size.

This keeps the first implementation safe and useful while preserving a clear path to later analysis modules.

## Verification

Run:

```bash
npm run test -- src/physics/calibrationSamples.test.ts
npm run build
```

If the project already has full verification available and time permits, also run:

```bash
npm run test
```

## Open Constraints

Large media files can bloat Git history. Keep the initial library modest, aiming for roughly 3-5 samples per horn type and avoiding full collection downloads.

Some source files may have unclear or mixed usage terms. That is acceptable for this educational project only if the metadata says so plainly.
