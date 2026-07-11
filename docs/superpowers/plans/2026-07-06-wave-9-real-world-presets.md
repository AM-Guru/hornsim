# Wave 9: Real-World Preset Library And Search

## Objective

Add a searchable preset library that shows source-backed real-world train-horn examples with vector silhouettes, material composition, approximate thickness/dimensions, airflow/pressure assumptions, frequency/note sets, and calibration/source metadata. This wave focuses on train horns first while keeping the metadata schema broad enough for wind-instrument and siren presets.

## Current Baseline

- Branch: `wave-9-real-world-presets`
- Starting point: Wave 8 merged into `main`.
- Baseline verification: `npm run verify` passed on `main` after Wave 8 merge with 21 Vitest files, 93 tests, production build, and 8 Playwright smoke tests.

## Task 1: Preset Metadata Schema

**Files:**
- Modify: `src/model/types.ts`
- Modify: `src/model/factory.ts`
- Modify: `src/model/validation.ts`
- Modify: `src/model/validation.test.ts`

- [x] **Step 1: Add failing tests**

Cover:

- Preset metadata accepts vector silhouette path, sources, material summary, dimensions, airflow, pressure, and frequency estimates.
- Validation rejects bad metadata source URLs, negative thickness/dimensions/airflow, and non-positive frequencies.

- [x] **Step 2: Add schema**

Add optional `presetMetadata` to `AcousticDesign` with:

- `category`, `manufacturer`, `model`, `sourceConfidence`, `sourceUrls`
- `vectorSilhouettePath`
- `materialComposition`, `wallThicknessMeters`
- `dimensions`
- `airflow`
- `frequencyEstimates`
- `calibrationNotes`

- [x] **Step 3: Verify and commit**

Run:

```bash
npm run test -- src/model/validation.test.ts
npm run test
npm run build
```

Commit:

```bash
git add src/model/types.ts src/model/factory.ts src/model/validation.ts src/model/validation.test.ts
git commit -m "feat: add preset metadata schema"
```

## Task 2: Real-World Train Horn Presets

**Files:**
- Modify: `src/presets/presets.ts`
- Modify: `src/presets/presets.test.ts`
- Modify: `docs/research/2026-07-06-real-world-train-horn-presets.md`

- [x] **Step 1: Add failing tests**

Cover:

- Preset IDs include at least: Nathan K5LA, Nathan P5/P-12345, Nathan K3LA, Nathan K5HL, Nathan K5LLA, Leslie S5T/RS5T, Leslie S3L, Wabco E2, Nathan M5.
- Every real-world train-horn preset has metadata, source URLs, silhouette path, dimensions, airflow, material, and frequency estimates.
- Every preset remains model-valid.

- [x] **Step 2: Implement helper**

Create local helper data/functions in `presets.ts`:

- Convert note names to approximate equal-tempered Hz.
- Convert frequency estimates to approximate quarter-wave bell lengths.
- Build manifold + multi-bell branch networks from a concise bell spec list.

- [x] **Step 3: Add presets**

Add sourced presets with explicit approximation metadata and source URLs:

- Nathan AirChime K5LA
- Nathan AirChime P5 / P-12345
- Nathan AirChime K3LA
- Nathan AirChime K5HL
- Nathan AirChime K5LLA
- Leslie SuperTyfon S5T / RS5T
- Leslie S3L / RS3L
- Wabco/Westinghouse E2
- Nathan AirChime M5

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/presets/presets.test.ts src/model/validation.test.ts
npm run test
npm run build
```

Commit:

```bash
git add src/presets/presets.ts src/presets/presets.test.ts docs/research/2026-07-06-real-world-train-horn-presets.md
git commit -m "feat: add sourced real world train horn presets"
```

## Task 3: Searchable Preset UI

**Files:**
- Modify: `src/components/ObjectTree.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `src/styles.css`

- [x] **Step 1: Add failing component tests**

Cover:

- Preset search filters by model/manufacturer/category.
- Preset cards show vector silhouette, material composition, thickness, dimensions, airflow, pressure, frequencies, and source confidence.
- Selecting a filtered preset loads that design.

- [x] **Step 2: Implement UI**

Replace the flat preset buttons with a compact searchable preset browser:

- Search input.
- Category/source-confidence metadata.
- SVG silhouette for each metadata-rich preset.
- Numeric metadata blocks for dimensions/airflow/frequencies.
- Existing simple presets still render as loadable compact rows.

- [x] **Step 3: Verify and commit**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run test
npm run build
```

Commit:

```bash
git add src/components/ObjectTree.tsx src/components/components.test.tsx src/styles.css
git commit -m "feat: add searchable preset browser"
```

## Task 4: Browser QA And Merge

**Files:**
- Modify: `tests/e2e/smoke.spec.ts`
- Modify: `plan.md`
- Modify: this plan file

- [x] **Step 1: Add Playwright smoke test**

Cover:

- Search for `K5LA`.
- Confirm metadata fields and vector silhouette are visible.
- Load preset and run simulation.
- Confirm result still renders.

- [x] **Step 2: Run automated verification**

Run:

```bash
npm run verify
```

- [x] **Step 3: Run rendered QA**

Use in-app Browser first. If unavailable, use Playwright fallback.

Check:

- Desktop preset search/cards do not overlap.
- Mobile preset cards avoid horizontal overflow and text clipping.
- Metadata values are readable.
- Console has no relevant errors.

- [x] **Step 4: Update trackers and merge**

Set `plan.md` to `86%`, check off Wave 9, add branch/rendered QA verification log entries, commit, fast-forward merge into `main`, run `npm run verify` on `main`, add merge verification to `plan.md`, commit, and delete the Wave 9 branch.

## Self-Review

- Accuracy language: Publicly sourced train-horn notes and dimensions are uneven. Metadata must label estimates clearly and include source links.
- Scope boundary: This wave adds preset breadth and metadata display; measured calibration datasets remain Wave 12+ work.
- UI density: The preset browser can be information-rich, but search/card controls must stay compact enough for repeated engineering use.
- Marker scan: No incomplete-work markers are intentionally present.
