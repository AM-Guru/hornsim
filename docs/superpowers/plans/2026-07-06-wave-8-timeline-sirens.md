# Wave 8: Timeline, Keyframes, Sirens, And Doppler Preview

## Objective

Add the first DAW-like automation layer for HornSim: editable timeline/keyframe tracks, valve and airflow automation previews, procedural siren/fan rotor controls, and gas-aware Doppler/redshift preview calculations. This wave is an authoring and preview layer; it does not claim full transient CFD/FEM siren simulation.

## Current Baseline

- Branch: `wave-8-timeline-sirens`
- Starting point: Wave 7 merged into `main`.
- Baseline verification: `npm run verify` passed on `main` after Wave 7 merge with 19 Vitest files, 82 tests, production build, and 7 Playwright smoke tests.

## Task 1: Timeline And Procedural Model

**Files:**
- Modify: `src/model/types.ts`
- Modify: `src/model/factory.ts`
- Modify: `src/model/validation.ts`
- Modify: `src/model/validation.test.ts`
- Create: `src/model/timeline.ts`
- Create: `src/model/timeline.test.ts`
- Create: `src/physics/doppler.ts`
- Create: `src/physics/doppler.test.ts`

- [x] **Step 1: Add failing tests**

Cover:

- Timeline keyframes interpolate by time and `ControlCurve`.
- Emitter pressure, valve opening, siren rotor RPM, and Doppler velocity tracks evaluate at a chosen timeline time.
- Doppler preview uses the design gas speed of sound and reports shifted frequency plus ratio.
- Validation rejects negative duration, negative keyframe time, values outside supported ranges, siren rotor definitions with zero ports/blades, and invalid Doppler reference frequency.

- [x] **Step 2: Add model types**

Add:

- `TimelineKeyframe`
- `TimelineTrack`
- `TimelineTargetType`
- `SirenRotor`
- `DopplerSettings`
- `Timeline`
- `TimelineEvaluation`

Attach `timeline: Timeline` to `AcousticDesign`.

- [x] **Step 3: Implement evaluators**

Implement pure functions:

- `evaluateControlCurve(curve, t)`
- `evaluateKeyframes(keyframes, timeSeconds)`
- `evaluateTimeline(design, timeSeconds)`
- `createDefaultTimeline(design)`
- `calculateDopplerShift({ emittedFrequencyHz, speedOfSoundMS, sourceVelocityMS, observerVelocityMS })`

Use clamped deterministic math and return defaults when tracks are absent.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/model/timeline.test.ts src/physics/doppler.test.ts src/model/validation.test.ts
npm run test
npm run build
```

Commit:

```bash
git add src/model/types.ts src/model/factory.ts src/model/validation.ts src/model/validation.test.ts src/model/timeline.ts src/model/timeline.test.ts src/physics/doppler.ts src/physics/doppler.test.ts
git commit -m "feat: add timeline and siren preview model"
```

## Task 2: App State And Presets

**Files:**
- Modify: `src/app/useHornSim.ts`
- Modify: `src/app/useHornSim.test.ts`
- Modify: `src/presets/presets.ts`
- Modify: `src/presets/presets.test.ts`

- [x] **Step 1: Add failing tests**

Cover:

- Updating timeline duration/current time/keyframes through `useHornSim`.
- Updating siren rotor and Doppler settings.
- Loading a new air-raid/tornado-style siren preset with a rotor and timeline tracks.
- Existing preset validation still passes.

- [x] **Step 2: Implement state helpers**

Add hook helpers:

- `updateTimeline(patch)`
- `updateTimelineTrack(trackId, patch)`
- `updateTimelineKeyframe(trackId, keyframeId, patch)`
- `addTimelineKeyframe(trackId, keyframe)`
- `updateSirenRotor(rotorId, patch)`
- `updateDopplerSettings(patch)`

- [x] **Step 3: Add siren preset**

Add an approximation preset with:

- A short duct/chamber segment.
- One `SirenRotor` with ports/blades, RPM, key binding, and acceleration settings.
- Timeline tracks for rotor RPM and Doppler source velocity.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts src/presets/presets.test.ts
npm run test
npm run build
```

Commit:

```bash
git add src/app/useHornSim.ts src/app/useHornSim.test.ts src/presets/presets.ts src/presets/presets.test.ts
git commit -m "feat: wire timeline siren state and preset"
```

## Task 3: Timeline Editor UI

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/components/WorkArea.tsx`
- Create: `src/components/TimelineEditor.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `src/styles.css`

- [x] **Step 1: Add failing component tests**

Cover:

- Workspace has a `Timeline` tab.
- Timeline tab shows duration/current time controls, lanes, keyframes, easing/motion curve selectors, siren rotor controls, and Doppler preview text.
- Adding a keyframe updates the lane.
- Keyboard shortcut labels are visible on rotor controls.

- [x] **Step 2: Implement TimelineEditor**

Build a dense editor surface:

- Transport strip with current time, duration, loop toggle, and evaluation summary.
- Lane grid with track labels and clickable/editable keyframes.
- Keyframe table with time/value/curve controls.
- Siren rotor controls for RPM, ports, blades, acceleration/stop time, key binding, and enabled state.
- Doppler controls for source velocity, observer velocity, and reference frequency.

- [x] **Step 3: Wire WorkArea**

Add a `Timeline` tab and pass timeline update callbacks from `App`.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run test
npm run build
```

Commit:

```bash
git add src/App.tsx src/components/WorkArea.tsx src/components/TimelineEditor.tsx src/components/components.test.tsx src/styles.css
git commit -m "feat: add timeline editor interface"
```

## Task 4: Preview Integration And Smoke QA

**Files:**
- Modify: `src/physics/solver.ts`
- Modify: `src/physics/solver.test.ts`
- Modify: `src/components/ResultsPanel.tsx`
- Modify: `tests/e2e/smoke.spec.ts`
- Modify: `plan.md`
- Modify: this plan file

- [x] **Step 1: Add preview results**

Expose timeline preview on `SimulationResult`:

- Active timeline time.
- Evaluated emitter pressure scale and valve openings.
- Siren blade/port pass frequency.
- Doppler shifted frequency and ratio.

- [x] **Step 2: Add browser smoke test**

Smoke test should:

- Open the `Timeline` tab.
- Change current time and a siren/Doppler value.
- Add a keyframe.
- Confirm the preview summary updates.
- Load the siren preset and confirm rotor controls appear.

- [x] **Step 3: Run final automated verification**

Run:

```bash
npm run verify
```

- [x] **Step 4: Run rendered QA**

Use in-app Browser first. If unavailable, use Playwright fallback.

Rendered QA must check:

- Desktop timeline tab has no overlapping transport/lane controls.
- Mobile timeline tab remains usable without button text overflow.
- Rotor shortcut labels and Doppler preview are visible.
- Console has no relevant errors.

- [x] **Step 5: Update trackers and merge**

Set `plan.md` to `80%`, check off Wave 8, add branch/rendered QA verification log entries, commit, fast-forward merge into `main`, run `npm run verify` on `main`, add merge verification to `plan.md`, commit, and delete the Wave 8 branch.

## Self-Review

- Scope boundary: This wave adds deterministic timeline and procedural preview calculations, not a validated transient siren solver.
- Compatibility: Existing JSON import/export remains structural; validation must require timeline fields on current project files after Wave 8.
- UI density: Timeline controls should stay compact and work-focused, closer to an engineering/DAW editor than a marketing layout.
- Marker scan: No incomplete-work markers are intentionally present.
