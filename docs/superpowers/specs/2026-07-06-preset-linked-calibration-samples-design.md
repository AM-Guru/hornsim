# Preset-Linked Calibration Samples Expansion Design

## Goal

Expand HornSim's calibration sample library so every built-in preset in the design-library modal has real-world reference audio coverage where practical.

The library should help an educator or child compare how different horns, sirens, whistles, brass instruments, vuvuzelas, and nozzle/exhaust-like sounds differ because of mechanism, material, pressure source, geometry, recording distance, microphone placement, and environment.

## Preset Coverage Target

Cover every preset currently exposed by `src/presets/presets.ts`:

- `preset-cone` - Exponential horn
- `preset-vuvuzela` - Vuvuzela approximation
- `preset-trumpet` - Trumpet approximation
- `preset-trombone` - Trombone approximation
- `preset-train-horn` - Generic train horn approximation
- `preset-rocket-nozzle` - Rocket nozzle acoustic approximation
- `preset-air-raid-siren` - Generic air-raid/tornado siren approximation
- `preset-federal-sd10` - Federal Signal SD-10
- `preset-federal-thunderbolt` - Federal Signal Thunderbolt 1000
- `preset-tornado-dual` - Generic dual-tone tornado siren
- `preset-wwii-air-raid` - WWII air-raid siren
- `preset-steam-single` - Locomotive steam whistle, single note
- `preset-steam-chime` - Three-chime steam whistle
- `preset-nathan-k5la` - Nathan AirChime K5LA
- `preset-nathan-p5` - Nathan AirChime P5 / P-12345
- `preset-nathan-k3la` - Nathan AirChime K3LA
- `preset-nathan-k5hl` - Nathan AirChime K5HL
- `preset-nathan-k5lla` - Nathan AirChime K5LLA
- `preset-leslie-s5t` - Leslie SuperTyfon S5T / RS5T
- `preset-leslie-s3l` - Leslie S3L / RS3L
- `preset-wabco-e2` - Wabco / Westinghouse E2
- `preset-nathan-m5` - Nathan AirChime M5
- `preset-nathan-k3h` - Nathan AirChime K3H
- `preset-leslie-a200` - Leslie A-200-156

Target at least two mapped samples for each preset, except where the only available source is a true rare exact-model clip. In that case, provide one exact-model sample plus at least one same-family, environment-variant, or acoustic-analog sample.

## Matching Semantics

Add explicit matching metadata so the library remains honest:

- `exact-model`: The source identifies the same manufacturer and model as the preset.
- `same-family`: The sample is from the same manufacturer/family or a very close model.
- `same-mechanism`: The sample uses the same acoustic mechanism but not the same model.
- `environment-variant`: The sample is included to show microphone, distance, ambience, field-recording, or playback-context variation.
- `acoustic-analog`: The preset is abstract or hard to source exactly, so the sample demonstrates a relevant acoustic idea rather than a matching object.

Examples:

- `preset-nathan-k5la` should include the existing real K5LA recording and may include a synthesized K5LA reference as `same-family` or `environment-variant` depending on source labeling.
- `preset-rocket-nozzle` should use NASA launch/exhaust samples as `acoustic-analog`, because the preset is a simplified nozzle-shaped acoustic path, not a complete combustion/shock model.
- `preset-cone` should use generic horn, horn-driver, or megaphone-like samples as `acoustic-analog`, because it is a geometry study preset.

## Asset Layout

Keep assets in `public/calibration-samples`, but expand folders by broad source family:

```text
public/calibration-samples/
  index.json
  train-horn/
  siren/
  steam-whistle/
  wind-instrument/
  vuvuzela/
  rocket-nozzle/
  generic-horn/
```

Existing files can remain in their current folders if moving them would add churn. New files should prefer the expanded folder names. The JSON index is the source of truth for category, preset mapping, and analysis details.

Local filenames should stay descriptive and stable:

```text
train-horn-nathan-k5la-real-commons.ogg
train-horn-nathan-k5la-synth-commons.ogg
siren-federal-thunderbolt-1003-field-commons.ogg
steam-whistle-up844-field-commons.ogg
wind-instrument-trumpet-open-note-commons.ogg
rocket-nozzle-sts131-launch-nasa.mp3
```

## Source Strategy

Use multiple sources and recording styles:

- Wikimedia Commons locomotive horn recordings for Nathan, Leslie, Prime, WABCO, and related train horn families.
- Wikimedia Commons warning-siren recordings and siren videos for Federal Signal, ACA/ASC, Whelen, civil-defense, tornado, and air-raid examples.
- Wikimedia Commons wind-instrument recordings for trumpet, trombone, and vuvuzela examples.
- Wikimedia Commons steam whistle and steam locomotive whistle recordings.
- NASA and Internet Archive public-domain launch/audio collections for rocket/nozzle acoustic analogs.
- Internet Archive sound-effect collections for extra environmental variation when model-identifiable recordings are unavailable.

Licensing remains non-blocking for this educational project, but every entry must record source, attribution, license/usage terms when known, and warnings when the exact legal status or technical match is unclear.

Avoid very large source files in the repo. For long videos or long field recordings, store a short audio excerpt and mark `isExcerpt: true`.

## Metadata Schema Changes

Keep `schemaVersion: 1` if the implementation only adds optional fields compatible with the current index. Move to `schemaVersion: 2` if the validation test starts requiring the new fields for every sample.

Each sample should include:

```json
{
  "id": "train-horn-nathan-k5la-real-commons",
  "hornType": "train-horn",
  "displayName": "Nathan AirChime K5LA field recording",
  "file": "train-horn/train-horn-nathan-k5la-real-commons.ogg",
  "format": "ogg",
  "durationSeconds": 21.432,
  "sampleRateHz": 44100,
  "channels": 2,
  "bitrateKbps": 126,
  "presetMappings": [
    {
      "presetId": "preset-nathan-k5la",
      "matchType": "exact-model",
      "confidence": "sourced",
      "notes": "Source page identifies an AirChime K5LA."
    }
  ],
  "source": {
    "title": "AirChime K5LA.ogg",
    "pageUrl": "https://commons.wikimedia.org/wiki/File:AirChime_K5LA.ogg",
    "downloadUrl": "https://upload.wikimedia.org/...",
    "sourceName": "Wikimedia Commons",
    "creator": "HarveyHenkelmann",
    "license": "CC0",
    "attribution": "HarveyHenkelmann via Wikimedia Commons",
    "usageTerms": "Recorded from the source page."
  },
  "classification": {
    "family": "locomotive air horn",
    "mechanism": "compressed-air multi-chime horn",
    "manufacturer": "Nathan AirChime",
    "model": "K5LA",
    "variant": "field recording"
  },
  "recordingContext": {
    "environment": "field/outdoor",
    "microphoneOrEnvironment": "Unknown microphone, outdoor reflections present",
    "isSynthesized": false,
    "isExcerpt": false
  },
  "analysisNotes": [
    "Five-chime locomotive horn reference.",
    "Useful for comparing chord spread and onset envelope."
  ]
}
```

New required fields for the expanded library:

- `presetMappings`
- `presetMappings[].presetId`
- `presetMappings[].matchType`
- `classification.manufacturer` where known, or `"Unknown"`
- `classification.model` where known, or `"Unknown"`
- `recordingContext.environment`
- `recordingContext.microphoneOrEnvironment`
- `recordingContext.isSynthesized`
- `recordingContext.isExcerpt`

Keep existing source and technical media fields required.

## Validation

Update `src/physics/calibrationSamples.test.ts` to:

- Import `presetDesigns`.
- Verify every built-in preset ID has at least one mapped sample.
- Verify most presets have at least two mapped samples.
- Verify every `presetMappings[].presetId` exists in `presetDesigns`.
- Verify every `matchType` is one of the allowed values.
- Verify every sample still points to an existing nonzero local file.
- Verify every sample has source, classification, recording context, and useful analysis notes.

The validation should allow a small explicit exception list for exact-source scarcity. Any exception must be named in the test with a reason so gaps do not become invisible.

## Integration Boundary

This expansion remains a static-data/library task.

Do not add a playback UI, spectrogram UI, fitting workflow, or solver changes in this step. The richer metadata should make those later features easier without coupling this work to runtime UI changes.

## Verification

Run:

```bash
npm run test -- src/physics/calibrationSamples.test.ts
npm run test
npm run build
```

Use `ffprobe` to collect and confirm media duration, sample rate, channels, and bit rate for each new local file before writing index entries.

## Constraints And Risks

Exact samples for every train horn submodel may not exist in public media sources. Use matching metadata rather than overstating certainty.

Rocket/nozzle references are acoustic analogs, not exact validation data for combustion, shocks, turbulence, or full launchpad acoustics.

The library should remain modest enough for Git. Prefer short representative clips, direct source files that are already small, and excerpts from long recordings.
