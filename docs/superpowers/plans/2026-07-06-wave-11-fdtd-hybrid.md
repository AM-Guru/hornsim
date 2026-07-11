# Wave 11 FDTD Hybrid Solver Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add HornSim's first true 2D FDTD/Webster hybrid backend so 2D axisymmetric vector surfaces can affect modal frequencies, response, and solver diagnostics while remaining runnable in the browser and Worker path.

**Architecture:** Keep `runAcousticSimulation` as the public solver entry point and add a backend selector to `SolverSettings`. The new `src/physics/fdtdHybrid.ts` module owns mesh sampling, stability diagnostics, a compact pressure-field update, and modal correction factors; the existing Webster-style path remains the compatibility layer for branches, valves, material damping, calibration, timeline previews, and 3D projected surfaces.

**Tech Stack:** TypeScript, React, Vite, Vitest, Playwright, existing Web Worker simulation runner.

---

## File Map

- Create `src/physics/fdtdHybrid.ts`: 2D axisymmetric grid construction, stable time-step diagnostics, pressure-field stepping, modal correction, and response correction helpers.
- Create `src/physics/fdtdHybrid.test.ts`: RED/GREEN coverage for mesh dimensions, Courant stability, finite pressure stepping, and geometry-sensitive modal corrections.
- Modify `src/model/types.ts`: add `SolverBackend` and `solverSettings.backend`.
- Modify `src/model/factory.ts`: default new designs to `webster-1d`.
- Modify `src/model/validation.ts` and `src/model/validation.test.ts`: validate backend-specific surface/grid requirements.
- Modify `src/physics/solver.ts` and `src/physics/solver.test.ts`: route through the hybrid backend, include diagnostics in `SimulationPerformance`, and replace the old 2D projection assumption when the hybrid backend is active.
- Modify `src/app/simulationRunner.test.ts`: prove Worker execution preserves the selected backend.
- Modify `src/components/SolverControls.tsx`, `src/components/ResultsPanel.tsx`, and `src/components/components.test.tsx`: expose backend selection and diagnostics.
- Modify `tests/e2e/smoke.spec.ts`: smoke a 2D hybrid run in the browser.
- Modify `plan.md` and this file as tasks complete.

## Task 1: Model And Plan Setup

**Files:**
- Modify: `plan.md`
- Create: `docs/superpowers/plans/2026-07-06-wave-11-fdtd-hybrid.md`

- [x] **Step 1: Create feature branch**

Run:

```bash
git switch -c wave-11-fdtd-hybrid
```

- [x] **Step 2: Write this implementation plan**

The plan must define the backend boundary, task files, verification commands, and commit points.

- [x] **Step 3: Update top-level tracker and commit plan**

Set `plan.md` current status to Wave 11 active and add a verification log entry that this plan was started from the verified Wave 10 `main` baseline.

Run:

```bash
git add plan.md docs/superpowers/plans/2026-07-06-wave-11-fdtd-hybrid.md
git commit -m "docs: plan wave 11 fdtd hybrid solver"
```

## Task 2: FDTD Hybrid Core

**Files:**
- Create: `src/physics/fdtdHybrid.ts`
- Create: `src/physics/fdtdHybrid.test.ts`

- [x] **Step 1: Add failing tests**

Cover:

- `buildFDTDHybridGrid(design, profile)` returns axial/radial cells for 2D axisymmetric surfaces.
- The selected `timeStepSeconds` satisfies a conservative Courant limit for the grid.
- `stepFDTDPressureField(grid, steps)` returns finite pressure energy after a pressure impulse.
- `computeFDTDHybridCorrection(grid)` changes the first-mode correction when bell radius changes.

Run:

```bash
npm run test -- src/physics/fdtdHybrid.test.ts
```

Expected: FAIL because `src/physics/fdtdHybrid.ts` does not exist yet.

- [x] **Step 2: Implement the hybrid core**

Add exported interfaces:

```ts
export interface FDTDHybridCell {
  segmentId: string;
  axialIndex: number;
  radialIndex: number;
  xMeters: number;
  radiusMeters: number;
  areaMeters2: number;
  wallLoss: number;
}

export interface FDTDHybridGrid {
  cells: FDTDHybridCell[];
  axialCellCount: number;
  radialCellCount: number;
  cellSizeMeters: number;
  timeStepSeconds: number;
  courantNumber: number;
  simulatedDurationSeconds: number;
  activeSegmentIds: string[];
}
```

Add exported functions:

- `buildFDTDHybridGrid(design, profile, gas)`
- `stepFDTDPressureField(grid, steps)`
- `computeFDTDHybridCorrection(grid)`

Implementation constraints:

- Only segments with `surface.dimensionality === "two-d-axisymmetric"` participate in the 2D grid.
- Use `profile.sliceCountPerMeter` for axial spacing and `surface.radialSegments` for radial resolution.
- Use a Courant number no greater than `0.45`.
- Keep the pressure-field step deterministic and bounded; this is a browser-safe proof backend, not a large production CFD solver.

- [x] **Step 3: Verify and commit**

Run:

```bash
npm run test -- src/physics/fdtdHybrid.test.ts
```

Commit:

```bash
git add src/physics/fdtdHybrid.ts src/physics/fdtdHybrid.test.ts
git commit -m "feat: add fdtd hybrid core"
```

## Task 3: Solver Integration

**Files:**
- Modify: `src/model/types.ts`
- Modify: `src/model/factory.ts`
- Modify: `src/model/validation.ts`
- Modify: `src/model/validation.test.ts`
- Modify: `src/physics/solver.ts`
- Modify: `src/physics/solver.test.ts`
- Modify: `src/app/simulationRunner.test.ts`

- [x] **Step 1: Add failing integration tests**

Cover:

- `SolverSettings.backend = "fdtd-2d-hybrid"` is accepted by model validation.
- A 2D axisymmetric segment run reports `performance.backend === "fdtd-2d-hybrid"`.
- Hybrid runs include finite `gridCellCount`, `courantNumber`, and `timeStepSeconds`.
- Hybrid runs include the assumption `2D FDTD/Webster hybrid backend resolves axisymmetric pressure-grid corrections.`
- Worker runs preserve backend metadata.

Run:

```bash
npm run test -- src/model/validation.test.ts src/physics/solver.test.ts src/app/simulationRunner.test.ts
```

Expected: FAIL because the backend type and diagnostics are missing.

- [x] **Step 2: Add backend model fields**

Add:

```ts
export type SolverBackend = "webster-1d" | "fdtd-2d-hybrid";
```

Add `backend: SolverBackend` to `SolverSettings` and default it to `"webster-1d"` in `createDefaultAcousticDesign`.

- [x] **Step 3: Integrate hybrid backend**

Update `runAcousticSimulation` so it:

- Computes the existing Webster modes first.
- Builds a hybrid grid only when `design.solverSettings.backend === "fdtd-2d-hybrid"`.
- Applies modal and response corrections from `computeFDTDHybridCorrection`.
- Adds diagnostics to `SimulationPerformance`.
- Keeps calibration after hybrid corrections so measured calibration still targets the final first mode.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/model/validation.test.ts src/physics/solver.test.ts src/app/simulationRunner.test.ts
npm run test
```

Commit:

```bash
git add src/model/types.ts src/model/factory.ts src/model/validation.ts src/model/validation.test.ts src/physics/solver.ts src/physics/solver.test.ts src/app/simulationRunner.test.ts
git commit -m "feat: integrate fdtd hybrid solver backend"
```

## Task 4: Browser Controls And Smoke QA

**Files:**
- Modify: `src/components/SolverControls.tsx`
- Modify: `src/components/ResultsPanel.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `tests/e2e/smoke.spec.ts`
- Modify: `src/styles.css` if diagnostics need wrapping/layout polish.

- [x] **Step 1: Add failing UI tests**

Cover:

- Solver controls include `Solver backend`.
- Selecting `2D FDTD hybrid` and `2D axisymmetric` then running simulation shows `Backend 2D FDTD hybrid`.
- Results show finite grid diagnostics.

Run:

```bash
npm run test -- src/components/components.test.tsx
```

Expected: FAIL because no backend control exists.

- [x] **Step 2: Implement controls and metrics**

Add a backend `<select>` to `SolverControls`. Add results metrics for:

- `Backend Webster 1D` or `Backend 2D FDTD hybrid`
- `Grid N cells`
- `Courant x.xxx`

- [x] **Step 3: Add browser smoke**

Add a Playwright smoke that:

1. Selects `2D FDTD hybrid`.
2. Sets the segment surface to `2D axisymmetric`.
3. Runs the simulation.
4. Expects the results panel to contain `Backend 2D FDTD hybrid` and `Grid`.

- [x] **Step 4: Verify and rendered QA**

Run:

```bash
npm run verify
```

Rendered QA should check desktop/mobile solver controls and result metrics without horizontal overflow or console errors.

- [x] **Step 5: Update trackers, merge, and cleanup**

Set `plan.md` to `96%`, check off Wave 11, add branch/rendered QA verification log entries, commit, fast-forward merge into `main`, run `npm run verify` on `main`, add merge verification to `plan.md`, commit, and delete the Wave 11 branch.

## Self-Review

- Scope: This wave delivers the first browser-safe 2D FDTD/Webster hybrid backend and diagnostics, not a full production CFD/FEM solver.
- Compatibility: Existing 1D/worker/calibration/timeline behavior remains available.
- Accuracy: The 2D backend performs real grid construction and finite-difference pressure stepping, then applies bounded modal/response corrections to the Webster modal layer.
- Placeholder scan: No incomplete-work markers are intentionally present.
