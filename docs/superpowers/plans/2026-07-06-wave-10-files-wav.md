# Wave 10: Project Files And WAV Export

## Objective

Add browser-native project save/open workflows and deterministic WAV export so users can save HornSim projects to disk, reopen them later, and export simulated sounds as `.wav` files without relying on real-time recording.

## Current Baseline

- Branch: `wave-10-files-wav`
- Starting point: Wave 9 merged into `main`.
- Baseline verification: `npm run verify` passed on `main` after Wave 9 merge with 21 Vitest files, 96 tests, production build, and 9 Playwright smoke tests.

## Task 1: Deterministic WAV Encoder

**Files:**
- Create: `src/audio/wav.ts`
- Create: `src/audio/wav.test.ts`
- Modify: `src/audio/synthesis.ts`
- Modify: `src/audio/synthesis.test.ts`

- [x] **Step 1: Add failing tests**

Cover:

- Preview plan renders to finite PCM samples.
- WAV export writes a valid RIFF/WAVE header.
- Export duration/sample rate are deterministic.

- [x] **Step 2: Implement encoder**

Add pure functions:

- `renderPreviewPlanToPcm(plan, sampleRate)`
- `encodeWav(pcm, sampleRate)`
- `createWavBlob(plan, sampleRate)`

Use 16-bit PCM mono output and clamp mixed samples to `[-1, 1]`.

- [x] **Step 3: Verify and commit**

Run:

```bash
npm run test -- src/audio/wav.test.ts src/audio/synthesis.test.ts
npm run test
npm run build
```

Commit:

```bash
git add src/audio/wav.ts src/audio/wav.test.ts src/audio/synthesis.ts src/audio/synthesis.test.ts
git commit -m "feat: add deterministic wav export"
```

## Task 2: Browser Save/Open Controls

**Files:**
- Modify: `src/components/AssemblyTools.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `src/styles.css`

- [x] **Step 1: Add failing tests**

Cover:

- Save project button creates a `.hornsim.json` download.
- Open project file input accepts JSON and calls import.
- Existing textarea import/export remains available.

- [x] **Step 2: Implement controls**

Add:

- `Save project` button that downloads the current design JSON.
- `Open project` file input for `.json,.hornsim.json`.
- FileReader handling with visible import errors through existing import path.

- [x] **Step 3: Verify and commit**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run test
npm run build
```

Commit:

```bash
git add src/components/AssemblyTools.tsx src/components/components.test.tsx src/styles.css
git commit -m "feat: add project save open controls"
```

## Task 3: WAV Export UI And Smoke QA

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/components/ResultsPanel.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `tests/e2e/smoke.spec.ts`
- Modify: `plan.md`
- Modify: this plan file

- [x] **Step 1: Add UI tests**

Cover:

- Results panel shows `Export WAV`.
- Clicking it calls the browser download path.

- [x] **Step 2: Wire WAV export**

Use `createPreviewPlan(result)` and `createWavBlob(plan, 44100)` to download `hornsim-preview.wav`.

- [x] **Step 3: Add browser smoke**

Cover project save download, project open input visibility, and WAV export download.

- [x] **Step 4: Run verification and rendered QA**

Run:

```bash
npm run verify
```

Rendered QA should check desktop/mobile file controls and results actions without overflow or console errors.

- [x] **Step 5: Update trackers and merge**

Set `plan.md` to `92%`, check off Wave 10, add branch/rendered QA verification log entries, commit, fast-forward merge into `main`, run `npm run verify` on `main`, add merge verification to `plan.md`, commit, and delete the Wave 10 branch.

## Self-Review

- Scope boundary: WAV export is deterministic offline synthesis from the current modal preview plan, not microphone capture.
- Browser compatibility: Downloads must use `URL.createObjectURL` with cleanup.
- Project compatibility: Saved files are plain JSON so users can inspect and version them.
- Marker scan: No incomplete-work markers are intentionally present.
