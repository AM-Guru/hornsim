# Wave 12 3D Mesh FEM Calibration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add HornSim's first browser-safe 3D mesh/FEM-style experimental backend and selectable measured/reference calibration datasets so 3D vector surfaces, material density/stiffness, and sourced reference frequencies can influence modal results and visible diagnostics.

**Architecture:** Keep `runAcousticSimulation` as the public solver entry point. Add `mesh-3d-fem` as a third backend that samples `three-d` vector surfaces into a coarse deterministic mesh, estimates lumped modal corrections from geometry/material/gas properties, and then feeds those corrections through the existing Webster-compatible branch, valve, timeline, audio, Worker, and response pipelines. Add a small calibration dataset catalog separate from presets so default designs, real-world train horns, wind instruments, and sirens can opt into measured/reference frequency points without hard-coding a single first-mode value.

**Accuracy boundary:** This wave adds a useful exploratory solver path and measured/reference fitting metadata. It does not claim full arbitrary turbulent compressible CFD, production FEM certification, or manufacturer-grade horn replicas.

**Tech Stack:** TypeScript, React, Vite, Vitest, Playwright, existing Web Worker simulation runner.

---

## File Map

- Create `src/physics/mesh3dFem.ts`: 3D mesh sampling, material-weighted modal correction, finite eigen preview values, and response correction helpers.
- Create `src/physics/mesh3dFem.test.ts`: RED/GREEN coverage for mesh dimensions, finite modes, material sensitivity, and extrusion/sweep sensitivity.
- Create `src/physics/calibrationDatasets.ts`: selectable reference datasets with source labels, response points, first-mode fitting, and lookup helpers.
- Create `src/physics/calibrationDatasets.test.ts`: validation of dataset integrity and fitting helpers.
- Modify `src/model/types.ts`: add `mesh-3d-fem` backend and dataset-aware calibration fields.
- Modify `src/model/factory.ts`: default dataset fields for new designs.
- Modify `src/model/validation.ts` and `src/model/validation.test.ts`: validate backend-specific 3D surfaces and calibration dataset IDs.
- Modify `src/physics/solver.ts` and `src/physics/solver.test.ts`: route the new backend, apply mesh corrections before calibration, apply dataset fitting, and report mesh/dataset diagnostics.
- Modify `src/app/simulationRunner.test.ts`: prove Worker execution preserves the selected 3D backend and metadata.
- Modify `src/components/SolverControls.tsx`, `src/components/ResultsPanel.tsx`, and `src/components/components.test.tsx`: expose backend/dataset selection and diagnostics.
- Modify `tests/e2e/smoke.spec.ts`: smoke a 3D mesh FEM run with a selected calibration dataset.
- Modify `plan.md` and this file as tasks complete.

## Task 1: Model And Plan Setup

**Files:**
- Modify: `plan.md`
- Create: `docs/superpowers/plans/2026-07-06-wave-12-3d-fem-calibration.md`

- [x] **Step 1: Create feature branch**

Run:

```bash
git switch -c wave-12-3d-fem-calibration
```

- [x] **Step 2: Write this implementation plan**

The plan defines backend boundaries, dataset boundaries, task files, verification commands, and commit points.

- [x] **Step 3: Update top-level tracker and commit plan**

Set `plan.md` current status to Wave 12 active and add a verification log entry that this plan was started from the verified Wave 11 `main` baseline.

Run:

```bash
git add plan.md docs/superpowers/plans/2026-07-06-wave-12-3d-fem-calibration.md
git commit -m "docs: plan wave 12 3d fem calibration"
```

## Task 2: 3D Mesh/FEM Core

**Files:**
- Create: `src/physics/mesh3dFem.ts`
- Create: `src/physics/mesh3dFem.test.ts`

- [x] **Step 1: Add failing tests**

Cover:

- `buildMesh3DFemModel(design, profile, gas)` creates nodes/elements for `three-d` vector surfaces.
- Coarse element counts reflect axial, radial, extrusion, and sweep settings.
- `computeMesh3DFemCorrection(model)` returns finite modal scale, response gain, and damping values.
- Material density/stiffness and surface thickness change the correction.

Run:

```bash
npm run test -- src/physics/mesh3dFem.test.ts
```

Expected: FAIL because `src/physics/mesh3dFem.ts` does not exist yet.

- [x] **Step 2: Implement the mesh/FEM core**

Add exported interfaces:

```ts
export interface Mesh3DFemNode {
  id: number;
  segmentId: string;
  xMeters: number;
  yMeters: number;
  zMeters: number;
  radiusMeters: number;
}

export interface Mesh3DFemElement {
  id: number;
  segmentId: string;
  nodeIds: number[];
  volumeMeters3: number;
  materialDensityKgM3: number;
  stiffnessPa: number;
}
```

Add exported functions:

- `buildMesh3DFemModel(design, profile, gas)`
- `computeMesh3DFemCorrection(model)`
- `estimateMesh3DFemModes(model, count)`

Implementation constraints:

- Only segments with `surface.dimensionality === "three-d"` participate.
- Use `surface.axialSegments`, `surface.radialSegments`, `extrusionDepthMeters`, `sweepAngleDegrees`, `bevelRadiusMeters`, wall thickness, and material properties.
- Keep the model deterministic and small enough for browser execution.
- Label correction values as experimental.

- [x] **Step 3: Verify and commit**

Run:

```bash
npm run test -- src/physics/mesh3dFem.test.ts
```

Commit:

```bash
git add src/physics/mesh3dFem.ts src/physics/mesh3dFem.test.ts
git commit -m "feat: add 3d mesh fem core"
```

## Task 3: Calibration Dataset Catalog

**Files:**
- Create: `src/physics/calibrationDatasets.ts`
- Create: `src/physics/calibrationDatasets.test.ts`
- Modify: `src/model/types.ts`
- Modify: `src/model/factory.ts`
- Modify: `src/model/validation.ts`
- Modify: `src/model/validation.test.ts`

- [x] **Step 1: Add failing dataset tests**

Cover:

- Every dataset has a stable ID, label, category, source label, confidence, atmosphere/material notes, first mode, and response points.
- Train-horn datasets include the sourced Wave 9 real-world examples where reference frequency sets are available.
- `computeDatasetCalibrationFactor(mode, settings)` uses the selected dataset first-mode when enabled.
- Invalid dataset IDs produce model validation warnings.

Run:

```bash
npm run test -- src/physics/calibrationDatasets.test.ts src/model/validation.test.ts
```

Expected: FAIL until the dataset catalog and validation are implemented.

- [x] **Step 2: Implement dataset model and catalog**

Add dataset-aware fields to `SolverCalibration`:

- `datasetId?: string`
- `datasetBlend?: number`

Add datasets for:

- Nathan AirChime K5LA
- Nathan AirChime P5/P-12345
- Nathan AirChime K3LA/K3H
- Leslie SuperTyfon S5T/RS5T
- Wabco/Westinghouse E2
- Trumpet
- Trombone
- Vuvuzela
- Air-raid/tornado siren

Use source labels and confidence language from the Wave 9 preset metadata/research where primary measurements are incomplete.

- [x] **Step 3: Verify and commit**

Run:

```bash
npm run test -- src/physics/calibrationDatasets.test.ts src/model/validation.test.ts
```

Commit:

```bash
git add src/physics/calibrationDatasets.ts src/physics/calibrationDatasets.test.ts src/model/types.ts src/model/factory.ts src/model/validation.ts src/model/validation.test.ts
git commit -m "feat: add measured calibration datasets"
```

## Task 4: Solver Integration

**Files:**
- Modify: `src/physics/solver.ts`
- Modify: `src/physics/solver.test.ts`
- Modify: `src/app/simulationRunner.test.ts`
- Modify: `src/audio/airflow.test.ts`
- Modify: `src/audio/synthesis.test.ts`

- [x] **Step 1: Add failing integration tests**

Cover:

- `mesh-3d-fem` runs on a 3D surface and reports mesh diagnostics.
- Mesh backend changes modal scale for bell geometry compared with Webster 1D.
- Dataset calibration scales modeled first mode toward the selected dataset.
- Worker execution preserves mesh backend performance metadata.

Run:

```bash
npm run test -- src/physics/solver.test.ts src/app/simulationRunner.test.ts
```

Expected: FAIL until integration is implemented.

- [x] **Step 2: Integrate backend and dataset fitting**

Solver behavior:

- Build mesh model only for `mesh-3d-fem` plus `three-d` surfaces.
- Apply mesh modal scale, response gain, and damping to uncalibrated modes before measured/dataset calibration.
- Use dataset first-mode when calibration is enabled and `datasetId` is set; blend manual and dataset values with `datasetBlend`.
- Include mesh and dataset diagnostics in `SimulationPerformance`.
- Add warnings/assumptions that make experimental limitations visible.

- [x] **Step 3: Verify and commit**

Run:

```bash
npm run test -- src/physics/mesh3dFem.test.ts src/physics/calibrationDatasets.test.ts src/physics/solver.test.ts src/app/simulationRunner.test.ts src/audio/airflow.test.ts src/audio/synthesis.test.ts
npm run build
```

Commit:

```bash
git add src/physics/solver.ts src/physics/solver.test.ts src/app/simulationRunner.test.ts src/audio/airflow.test.ts src/audio/synthesis.test.ts
git commit -m "feat: integrate 3d mesh fem backend"
```

## Task 5: UI And Browser Smoke

**Files:**
- Modify: `src/components/SolverControls.tsx`
- Modify: `src/components/ResultsPanel.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `tests/e2e/smoke.spec.ts`
- Modify: `styles.css` only if layout support is needed

- [x] **Step 1: Add failing UI tests**

Cover:

- Solver backend select includes `3D mesh FEM`.
- Calibration dataset select shows named train horn/instrument/siren datasets.
- A 3D mesh run displays backend, mesh, FEM scale, and calibration dataset diagnostics.

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run e2e
```

Expected: FAIL until UI is implemented.

- [x] **Step 2: Implement controls and diagnostics**

UI behavior:

- Add backend option `3D mesh FEM`.
- Add `Calibration dataset` select and dataset blend control.
- Show selected dataset source/confidence in the solver panel.
- Show mesh node/element counts, FEM scale, mesh damping, and dataset fit metrics in results.
- Preserve compact, responsive engineering layout.

- [x] **Step 3: Rendered QA**

Try the in-app Browser target first. If unavailable, use Playwright fallback and record that reason.

Required checks:

- Desktop and mobile screenshots show 3D mesh controls without overlap.
- 3D backend run produces nonblank results and visible mesh diagnostics.
- Dataset selection is keyboard/mouse reachable and readable.
- No relevant console errors or horizontal overflow.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run verify
```

Commit:

```bash
git add src/components/SolverControls.tsx src/components/ResultsPanel.tsx src/components/components.test.tsx tests/e2e/smoke.spec.ts plan.md docs/superpowers/plans/2026-07-06-wave-12-3d-fem-calibration.md
git commit -m "test: verify 3d fem calibration UI workflows"
```

## Task 6: Merge And Final Verification

**Files:**
- Modify: `plan.md`
- Modify: `docs/superpowers/plans/2026-07-06-wave-12-3d-fem-calibration.md`

- [x] **Step 1: Merge to main**

Run:

```bash
git switch main
git merge --ff-only wave-12-3d-fem-calibration
```

- [x] **Step 2: Verify on main**

Run:

```bash
npm run verify
```

- [x] **Step 3: Update tracker and commit**

Set `plan.md` percent complete to the post-Wave 12 value, check off Wave 12, and add the main-branch verification summary.

Commit:

```bash
git add plan.md docs/superpowers/plans/2026-07-06-wave-12-3d-fem-calibration.md
git commit -m "docs: record wave 12 merge verification"
```

- [x] **Step 4: Cleanup**

Run:

```bash
git branch -d wave-12-3d-fem-calibration
git status --short --branch
```

## Completion Criteria

- `mesh-3d-fem` is selectable, model-valid for at least one 3D surface, and reports mesh diagnostics.
- 3D vector surface parameters influence modal correction values.
- Material density/stiffness and wall thickness influence the mesh/FEM-style correction.
- Calibration datasets are selectable, validated, source-labeled, and reflected in solver output.
- Train horn, wind-instrument, vuvuzela, and siren references are available for calibration fitting.
- Worker path and direct path preserve backend metadata.
- Component tests, physics tests, build, e2e, and rendered QA pass.
- Wave 12 is merged to `main` with a clean status.
