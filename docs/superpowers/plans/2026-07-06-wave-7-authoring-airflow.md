# Wave 7 Authoring Airflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add browser vector-curve authoring, parameterized material shape controls, a Three.js 3D design viewer, component material assignment, and sustained airflow audio playback.

**Architecture:** Wave 7 extends the existing typed design document with geometry parameters and editable airflow envelopes, then layers focused React panels over the current workstation. Sustained airflow is separated from short preview playback through a testable Web Audio engine abstraction. The 3D view uses Three.js for rendered browser geometry while the solver continues to report its 1D projection assumptions.

**Tech Stack:** React, Vite, TypeScript, Vitest, React Testing Library, Playwright, Three.js, existing HornSim model/physics/audio modules.

---

## Scope

This wave implements:

- Editable vector control points through a browser curve editor.
- Parameterized segment shape controls: wall thickness, interpolation, extrusion depth, sweep angle, radial/axial segments, bevel radius, and curve tension.
- A Three.js 3D viewer that renders selectable design segments from the current design document.
- Per-component material assignment through the existing selected segment inspector.
- Sustained airflow audio that starts on airflow key/button press and releases on key/button release.
- Editable airflow attack/release envelope point lists.

This wave does not implement the Wave 8 timeline, siren/fan components, Doppler math, Wave 9 searchable sourced train-horn/wind-instrument presets, or Wave 10 project-file/WAV export workflows. Those remain planned in `plan.md`.

## File Structure

- Modify: `package.json`, `package-lock.json`.
- Modify: `src/model/types.ts`, `src/model/factory.ts`, `src/model/validation.ts`.
- Modify: `src/physics/surfaceGeometry.ts`, `src/physics/surfaceGeometry.test.ts`.
- Create: `src/audio/airflow.ts`, `src/audio/airflow.test.ts`.
- Modify: `src/audio/synthesis.ts`, `src/audio/synthesis.test.ts` only if shared audio types are needed.
- Modify: `src/app/useHornSim.ts`, `src/app/useHornSim.test.ts`.
- Create: `src/components/CurveEditor.tsx`.
- Create: `src/components/Design3DViewer.tsx`.
- Create: `src/components/WorkArea.tsx`.
- Modify: `src/components/Inspector.tsx`, `src/components/EmitterControls.tsx`, `src/components/components.test.tsx`.
- Modify: `src/App.tsx`, `src/styles.css`.
- Modify: `tests/e2e/smoke.spec.ts`.
- Modify: `plan.md` and this plan file.

## Task 1: Geometry And Envelope Model

**Files:**
- Modify: `src/model/types.ts`
- Modify: `src/model/factory.ts`
- Modify: `src/model/validation.ts`
- Modify: `src/physics/surfaceGeometry.test.ts`
- Modify: `src/physics/surfaceGeometry.ts`
- Modify: `src/app/useHornSim.test.ts`
- Modify: `src/app/useHornSim.ts`

- [x] **Step 1: Write failing surface geometry tests**

Add assertions to `src/physics/surfaceGeometry.test.ts`:

```ts
expect(createDefaultVectorSurface()).toMatchObject({
  bevelRadiusMeters: 0,
  curveTension: 0.5
});
expect(estimateVectorSurfaceStats({
  ...createDefaultVectorSurface(),
  extrusionDepthMeters: 0.2,
  bevelRadiusMeters: 0.002,
  curveTension: 0.75
}).boundingBoxMeters.z).toBeGreaterThan(0);
```

- [x] **Step 2: Write failing hook tests for geometry and envelopes**

Add assertions to `src/app/useHornSim.test.ts`:

```ts
act(() => result.current.updateSelectedSegmentSurface({
  interpolation: "catmull-rom",
  extrusionDepthMeters: 0.18,
  bevelRadiusMeters: 0.003,
  curveTension: 0.8
}));
expect(result.current.design.segments[0].surface).toMatchObject({
  interpolation: "catmull-rom",
  extrusionDepthMeters: 0.18,
  bevelRadiusMeters: 0.003,
  curveTension: 0.8
});

act(() => result.current.updateEmitter("em-main", {
  attackEnvelope: [{ timeMs: 0, value: 0 }, { timeMs: 250, value: 1 }],
  releaseEnvelope: [{ timeMs: 0, value: 1 }, { timeMs: 180, value: 0 }]
}));
expect(result.current.design.emitters[0].attackEnvelope).toHaveLength(2);
```

- [x] **Step 3: Run model tests and verify failure**

Run:

```bash
npm run test -- src/physics/surfaceGeometry.test.ts src/app/useHornSim.test.ts
```

Expected: FAIL because `bevelRadiusMeters`, `curveTension`, `attackEnvelope`, and `releaseEnvelope` do not exist yet.

- [x] **Step 4: Extend model types and defaults**

Add:

```ts
export interface EnvelopePoint {
  timeMs: number;
  value: number;
}
```

Extend `VectorSurface`:

```ts
bevelRadiusMeters: number;
curveTension: number;
```

Extend `Emitter`:

```ts
attackEnvelope: EnvelopePoint[];
releaseEnvelope: EnvelopePoint[];
```

Update `createStraightHornDesign()` emitter defaults:

```ts
attackEnvelope: [{ timeMs: 0, value: 0 }, { timeMs: 120, value: 1 }],
releaseEnvelope: [{ timeMs: 0, value: 1 }, { timeMs: 160, value: 0 }]
```

- [x] **Step 5: Extend surface utilities and validation**

Update `createDefaultVectorSurface()` to set:

```ts
bevelRadiusMeters: 0,
curveTension: 0.5
```

Update `estimateVectorSurfaceStats()` so `boundingBoxMeters.z` includes `extrusionDepthMeters`.

Update `validateDesign()` to warn when:

```ts
segment.surface.bevelRadiusMeters < 0
segment.surface.curveTension < 0 || segment.surface.curveTension > 1
emitter.attackEnvelope.some((point) => point.timeMs < 0 || point.value < 0 || point.value > 1)
emitter.releaseEnvelope.some((point) => point.timeMs < 0 || point.value < 0 || point.value > 1)
```

- [x] **Step 6: Verify and commit**

Run:

```bash
npm run test -- src/physics/surfaceGeometry.test.ts src/app/useHornSim.test.ts src/model/validation.test.ts
npm run test
npm run build
```

Commit:

```bash
git add src/model/types.ts src/model/factory.ts src/model/validation.ts src/physics/surfaceGeometry.ts src/physics/surfaceGeometry.test.ts src/app/useHornSim.ts src/app/useHornSim.test.ts
git commit -m "feat: add editable geometry and airflow envelope model"
```

## Task 2: Sustained Airflow Audio

**Files:**
- Create: `src/audio/airflow.test.ts`
- Create: `src/audio/airflow.ts`
- Modify: `src/App.tsx`
- Modify: `src/components/EmitterControls.tsx`
- Modify: `src/components/components.test.tsx`

- [x] **Step 1: Write failing audio tests**

Create `src/audio/airflow.test.ts` with tests that assert:

```ts
const plan = createSustainedAirflowPlan(result, design, "em-main");
expect(plan.partials.length).toBeGreaterThan(0);
expect(plan.attackEnvelope.at(-1)?.value).toBe(1);
expect(plan.releaseEnvelope.at(-1)?.value).toBe(0);
```

Add a fake audio context test:

```ts
const engine = new AirflowAudioEngine(() => fakeContext);
engine.start("em-main", plan);
expect(fakeContext.createdOscillators).toHaveLength(plan.partials.length);
engine.release("em-main");
expect(fakeContext.cancelledVoiceIds).toContain("em-main");
```

- [x] **Step 2: Run audio tests and verify failure**

Run:

```bash
npm run test -- src/audio/airflow.test.ts
```

Expected: FAIL because `createSustainedAirflowPlan` and `AirflowAudioEngine` do not exist.

- [x] **Step 3: Implement sustained airflow plan and engine**

Implement `createSustainedAirflowPlan(result, design, emitterId)` by mapping simulation modes into partials like `createPreviewPlan()`, but keep oscillators active until release.

Implement `AirflowAudioEngine` with:

```ts
start(voiceId: string, plan: SustainedAirflowPlan): void
release(voiceId: string): void
releaseAll(): void
```

The engine must reuse one `AudioContext`, create one oscillator/gain pair per partial, schedule attack envelope gains on start, and schedule release envelope gains plus oscillator stop on release.

- [x] **Step 4: Wire emitter controls to sustained audio**

In `App.tsx`, create one engine ref and one `handleTriggerEmitterKey(key, pressed)` wrapper. The wrapper must:

1. Call `hornSim.triggerEmitterKey(key, pressed)`.
2. Resolve the emitter matching the key.
3. On press, call `engine.start(emitter.id, createSustainedAirflowPlan(hornSim.simulation, hornSim.design, emitter.id))`.
4. On release, call `engine.release(emitter.id)`.

Pass the wrapper to `EmitterControls`.

- [x] **Step 5: Add component coverage**

In `src/components/components.test.tsx`, verify the Airflow button remains pressable and shows `aria-pressed` behavior after pointer down/up:

```ts
const airflowButton = screen.getByRole("button", { name: /Airflow Space/i });
await user.pointer({ keys: "[MouseLeft>]", target: airflowButton });
expect(airflowButton).toHaveAttribute("aria-pressed", "true");
await user.pointer({ keys: "[/MouseLeft]", target: airflowButton });
expect(airflowButton).toHaveAttribute("aria-pressed", "false");
```

- [x] **Step 6: Verify and commit**

Run:

```bash
npm run test -- src/audio/airflow.test.ts src/components/components.test.tsx
npm run test
npm run build
```

Commit:

```bash
git add src/audio/airflow.ts src/audio/airflow.test.ts src/App.tsx src/components/EmitterControls.tsx src/components/components.test.tsx
git commit -m "feat: add sustained airflow audio engine"
```

## Task 3: Curve Editor And Geometry Controls

**Files:**
- Create: `src/components/CurveEditor.tsx`
- Create: `src/components/WorkArea.tsx`
- Modify: `src/components/Inspector.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/styles.css`

- [x] **Step 1: Write failing component tests**

In `src/components/components.test.tsx`, add tests that:

```ts
expect(screen.getByRole("tab", { name: "Curve" })).toBeInTheDocument();
await user.click(screen.getByRole("tab", { name: "Curve" }));
expect(screen.getByRole("region", { name: "Vector curve editor" })).toBeInTheDocument();
expect(screen.getAllByRole("button", { name: /Control point/i }).length).toBeGreaterThanOrEqual(2);
await user.click(screen.getByRole("button", { name: "Add control point" }));
expect(screen.getAllByRole("button", { name: /Control point/i }).length).toBeGreaterThan(2);
```

Add geometry control assertions:

```ts
await user.selectOptions(screen.getByLabelText("Curve interpolation"), "catmull-rom");
await user.clear(screen.getByLabelText("Extrusion depth m"));
await user.type(screen.getByLabelText("Extrusion depth m"), "0.2");
await user.clear(screen.getByLabelText("Bevel radius m"));
await user.type(screen.getByLabelText("Bevel radius m"), "0.003");
expect(screen.getByLabelText("Curve interpolation")).toHaveValue("catmull-rom");
expect(screen.getByLabelText("Extrusion depth m")).toHaveValue(0.2);
expect(screen.getByLabelText("Bevel radius m")).toHaveValue(0.003);
```

- [x] **Step 2: Run component tests and verify failure**

Run:

```bash
npm run test -- src/components/components.test.tsx
```

Expected: FAIL because tabs, curve editor, and added controls do not exist.

- [x] **Step 3: Implement WorkArea and CurveEditor**

Create `WorkArea` with tabs:

```tsx
Network
Curve
3D
```

Render the existing `NetworkCanvas` in Network, `CurveEditor` in Curve, and a temporary accessible 3D status region in 3D. Task 4 replaces the status region with `Design3DViewer`.

Create `CurveEditor` as an SVG editor that:

- Renders the selected segment’s control points as accessible buttons.
- Adds a midpoint when `Add control point` is pressed.
- Updates `surface.controlPoints` through `onSurfaceChange`.
- Allows selecting the segment by clicking the editor surface.

- [x] **Step 4: Extend Inspector controls**

Add controls for:

- `Curve interpolation`
- `Wall thickness m`
- `Extrusion depth m`
- `Sweep angle degrees`
- `Radial segments`
- `Axial segments`
- `Bevel radius m`
- `Curve tension`
- `Attack envelope points`
- `Release envelope points`

The envelope textareas accept JSON arrays of `{ "timeMs": number, "value": number }` and ignore invalid edits.

- [x] **Step 5: Verify and commit**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run test
npm run build
```

Commit:

```bash
git add src/components/CurveEditor.tsx src/components/WorkArea.tsx src/components/Inspector.tsx src/components/components.test.tsx src/App.tsx src/styles.css
git commit -m "feat: add vector curve authoring controls"
```

## Task 4: Three.js 3D Viewer

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `src/components/Design3DViewer.tsx`
- Modify: `src/components/WorkArea.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `src/styles.css`
- Modify: `vite.config.ts`

- [x] **Step 1: Install Three.js**

Run:

```bash
npm install three @types/three
```

- [x] **Step 2: Write failing viewer tests**

In `src/components/components.test.tsx`, add assertions:

```ts
await user.click(screen.getByRole("tab", { name: "3D" }));
expect(screen.getByRole("region", { name: "3D design viewer" })).toBeInTheDocument();
expect(screen.getByLabelText("3D model canvas")).toBeInTheDocument();
```

- [x] **Step 3: Run component tests and verify failure**

Run:

```bash
npm run test -- src/components/components.test.tsx
```

Expected: FAIL until `Design3DViewer` is implemented and wired into the 3D tab.

- [x] **Step 4: Implement Design3DViewer**

Create a Three.js scene with:

- `WebGLRenderer` bound to a `<canvas aria-label="3D model canvas">`.
- `PerspectiveCamera`, ambient light, and directional light.
- One mesh per acoustic segment using a cylinder-like geometry scaled between its nodes with inlet/outlet taper.
- Mesh colors derived from selected state and material category.
- Pointer click on the canvas selects the nearest segment by projected x-position.

If WebGL initialization fails, show visible text:

```tsx
3D preview unavailable in this browser context.
```

- [x] **Step 5: Verify and commit**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run test
npm run build
```

Commit:

```bash
git add package.json package-lock.json src/components/Design3DViewer.tsx src/components/WorkArea.tsx src/components/components.test.tsx src/styles.css
git commit -m "feat: add three dimensional design viewer"
```

## Task 5: Browser Smoke And Rendered QA

**Files:**
- Modify: `tests/e2e/smoke.spec.ts`
- Modify: `plan.md`
- Modify: this plan file

- [x] **Step 1: Add Playwright smoke test**

Add a smoke test that:

```ts
await page.goto("/");
await page.getByRole("tab", { name: "Curve" }).click();
await page.getByRole("button", { name: "Add control point" }).click();
await page.getByLabel("Curve interpolation").selectOption("catmull-rom");
await page.getByLabel("Extrusion depth m").fill("0.2");
await page.getByLabel("Bevel radius m").fill("0.003");
await page.getByRole("tab", { name: "3D" }).click();
await expect(page.getByLabel("3D model canvas")).toBeVisible();
await page.keyboard.down("Space");
await expect(page.getByRole("button", { name: "Airflow Space" })).toHaveAttribute("aria-pressed", "true");
await page.keyboard.up("Space");
await expect(page.getByRole("button", { name: "Airflow Space" })).toHaveAttribute("aria-pressed", "false");
```

- [x] **Step 2: Run final automated verification**

Run:

```bash
npm run verify
```

Expected: all Vitest files, production build, and Playwright smoke tests pass.

- [x] **Step 3: Run rendered QA**

Use in-app Browser first. If unavailable, use Playwright fallback at `http://127.0.0.1:4173/`.

Rendered QA must check:

- Desktop viewport shows Network, Curve, and 3D tabs.
- Curve tab can add a point and controls do not overlap.
- 3D tab renders a nonblank canvas; run a canvas pixel check that confirms non-background pixels.
- Mobile viewport shows the same controls without text overlap.
- Console has no relevant errors.

- [x] **Step 4: Update trackers and merge**

Set `plan.md` to `74%`, check off Wave 7, add branch and rendered QA verification log entries, mark all Wave 7 checkboxes complete, commit, fast-forward merge into `main`, run `npm run verify` on `main`, add merge verification to `plan.md`, commit, and delete the Wave 7 branch.

## Self-Review

- Spec coverage: Wave 7 covers the authoring foundation and sustained airflow portions of `docs/superpowers/specs/2026-07-06-authoring-sirens-presets-design.md`.
- Scope boundary: Wave 8 timeline/siren/fan/Doppler and Wave 9 preset/calibration breadth remain open in `plan.md`.
- Type consistency: The plan uses `EnvelopePoint`, `bevelRadiusMeters`, `curveTension`, `attackEnvelope`, `releaseEnvelope`, `CurveEditor`, `WorkArea`, and `Design3DViewer` consistently across tasks.
- Marker scan: No incomplete-work markers are intentionally present.
