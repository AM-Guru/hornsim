# Wave 6 Geometry Material Airflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Add foundations for 2D/3D-ready vector geometry, richer gas/material catalogs and mixtures, per-component material surface properties, continuous airflow controls, and visible keyboard shortcuts.

**Architecture:** Wave 6 extends the typed design model first. The current 1D solver will project vector 2D/3D surfaces back to equivalent acoustic paths while preserving geometry metadata for future 2D/3D solvers. Catalog and mixture logic stays in focused physics modules; app state exposes small update methods; UI panels edit the new model fields without replacing the current workstation layout.

**Tech Stack:** React, Vite, TypeScript, Vitest, React Testing Library, Playwright, existing HornSim model/physics/audio modules.

---

## Scope

This wave implements:

- Noble gas species support for helium, neon, argon, krypton, xenon, radon, and theoretical oganesson entries.
- Element material entries for all 118 periodic-table elements, plus common polymers, rubbers, plastics, composites, glass, crystal, ceramic, and alloy materials.
- Material mixture creation with weighted density, stiffness, damping, Poisson ratio, and thermal conductivity.
- Per-segment surface finish and roughness controls.
- Vector curve geometry metadata and 1D/2D/3D simulation surface selection.
- Continuous airflow, airflow key bindings, acceleration/stop curves, and UI-visible key labels.
- Browser smoke coverage for noble gas/material/vector/airflow editing.

This wave does not implement a validated 2D FDTD, 3D FEM/BEM, CFD, turbulence, or nonlinear jet solver. It creates the data and editing surface those solver backends will need.

## File Structure

- Modify: `src/model/types.ts`, `src/model/factory.ts`, `src/model/validation.ts`.
- Create: `src/model/controlCurves.ts` and `src/model/controlCurves.test.ts`.
- Create: `src/physics/surfaceGeometry.ts` and `src/physics/surfaceGeometry.test.ts`.
- Modify: `src/physics/gasCatalog.ts` and `src/physics/gasCatalog.test.ts`.
- Modify: `src/physics/materials.ts` and `src/physics/materials.test.ts`.
- Modify: `src/physics/solver.ts` for 2D/3D projection assumptions and active airflow drive scaling.
- Modify: `src/app/useHornSim.ts` and `src/app/useHornSim.test.ts`.
- Create: `src/components/EmitterControls.tsx`.
- Modify: `src/components/EnvironmentPanel.tsx`, `src/components/Inspector.tsx`, `src/components/ValveControls.tsx`, `src/components/components.test.tsx`, `src/App.tsx`, `src/styles.css`.
- Modify: `tests/e2e/smoke.spec.ts`, `plan.md`, and this plan file.

## Task 1: Catalogs And Material Mixtures

**Files:**
- Modify: `src/physics/gasCatalog.test.ts`
- Modify: `src/physics/gasCatalog.ts`
- Modify: `src/physics/materials.test.ts`
- Modify: `src/physics/materials.ts`

- [x] **Step 1: Write failing catalog tests**

Add assertions that:

```ts
expect(gasSpeciesCatalog.map((gas) => gas.id)).toEqual(
  expect.arrayContaining(["helium", "neon", "argon", "krypton", "xenon", "radon", "oganesson"])
);
expect(gasPresetLibrary.map((gas) => gas.id)).toEqual(
  expect.arrayContaining(["gas-neon", "gas-krypton", "gas-xenon", "gas-radon", "gas-oganesson"])
);
expect(materialLibrary.filter((material) => material.category === "element")).toHaveLength(118);
expect(materialLibrary.map((material) => material.id)).toEqual(
  expect.arrayContaining(["element-hydrogen", "element-carbon", "element-iron", "element-uranium", "silicone-rubber", "borosilicate-glass", "quartz-crystal", "fiberglass-composite"])
);
const mixture = createMaterialMixture("mix-brass-rubber", "Brass rubber laminate", [
  { materialId: "brass", fraction: 0.7 },
  { materialId: "silicone-rubber", fraction: 0.3 }
]);
expect(mixture.category).toBe("mixture");
expect(mixture.densityKgM3).toBeLessThan(getMaterialById("brass").densityKgM3);
```

- [x] **Step 2: Run catalog tests and verify failure**

Run:

```bash
npm run test -- src/physics/gasCatalog.test.ts src/physics/materials.test.ts
```

Expected: FAIL until the noble gas presets, element materials, common materials, and mixture helper exist.

- [x] **Step 3: Implement catalogs and mixture helper**

Add noble gas species and presets to `gasCatalog.ts`.

Extend `Material` support in `materials.ts` by exporting:

```ts
export const periodicElementMaterials: Material[] = elementDefinitions.map(createElementMaterial);
export function createMaterialMixture(id: string, name: string, components: MaterialComponentSpec[]): Material;
```

Keep existing ids such as `brass`, `steel`, `aluminum`, `carbon-nanotube`, `uranium`, and `polycarbonate`.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/physics/gasCatalog.test.ts src/physics/materials.test.ts
npm run test
npm run build
git add src/physics/gasCatalog.ts src/physics/gasCatalog.test.ts src/physics/materials.ts src/physics/materials.test.ts
git commit -m "feat: expand gas and material catalogs"
```

## Task 2: Model Surface And Airflow Types

**Files:**
- Modify: `src/model/types.ts`
- Modify: `src/model/factory.ts`
- Modify: `src/model/validation.ts`
- Create: `src/model/controlCurves.ts`
- Create: `src/model/controlCurves.test.ts`
- Create: `src/physics/surfaceGeometry.ts`
- Create: `src/physics/surfaceGeometry.test.ts`

- [x] **Step 1: Write failing model utility tests**

Create tests for:

```ts
expect(evaluateControlCurve("ease-in", 0.5)).toBeLessThan(evaluateControlCurve("ease-out", 0.5));
expect(evaluateControlCurve("linear", 0.5)).toBeCloseTo(0.5);
expect(estimateVectorSurfaceStats(createStraightHornDesign().segments[0].surface).dimensionality).toBe("one-d");
```

- [x] **Step 2: Run model utility tests and verify failure**

Run:

```bash
npm run test -- src/model/controlCurves.test.ts src/physics/surfaceGeometry.test.ts
```

Expected: FAIL until the modules and new segment fields exist.

- [x] **Step 3: Extend model defaults and validation**

Add model types for `ControlCurve`, `SurfaceFinish`, `SimulationDimensionality`, `VectorControlPoint`, `VectorSurface`, and airflow fields on `Emitter`.

Add default segment fields:

```ts
surfaceFinish: "smooth",
surface: createDefaultVectorSurface()
```

Add default emitter fields:

```ts
continuous: true,
airflowKeyBinding: " ",
airflowPressed: false,
accelerationCurve: "ease-in",
stopCurve: "ease-out",
accelerationMs: 120,
stopMs: 160
```

- [x] **Step 4: Implement utilities**

Implement `evaluateControlCurve()` and `estimateVectorSurfaceStats()`.

- [x] **Step 5: Verify and commit**

Run:

```bash
npm run test -- src/model/controlCurves.test.ts src/physics/surfaceGeometry.test.ts src/model/validation.test.ts
npm run test
npm run build
git add src/model/types.ts src/model/factory.ts src/model/validation.ts src/model/controlCurves.ts src/model/controlCurves.test.ts src/physics/surfaceGeometry.ts src/physics/surfaceGeometry.test.ts
git commit -m "feat: add vector surface and airflow model"
```

## Task 3: App State And Solver Projection

**Files:**
- Modify: `src/app/useHornSim.ts`
- Modify: `src/app/useHornSim.test.ts`
- Modify: `src/physics/solver.ts`
- Modify: `src/physics/solver.test.ts`

- [x] **Step 1: Write failing app and solver tests**

Add tests that update selected segment surface metadata, update emitter airflow settings, trigger the airflow key, and verify a 3D surface adds a projection assumption to simulation results.

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts src/physics/solver.test.ts
```

Expected: FAIL until state helpers, keyboard handling, and solver assumptions are implemented.

- [x] **Step 3: Implement app state and solver projection**

Add `updateSelectedSegmentSurface()`, `updateEmitter()`, and `triggerEmitterKey()` to `useHornSim`. Update keyboard handlers to drive both valves and airflow keys. Add solver assumptions for 2D/3D vector surfaces and scale modal strength by active emitter drive.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts src/physics/solver.test.ts
npm run test
npm run build
git add src/app/useHornSim.ts src/app/useHornSim.test.ts src/physics/solver.ts src/physics/solver.test.ts
git commit -m "feat: wire airflow keys and surface projection"
```

## Task 4: UI Controls

**Files:**
- Create: `src/components/EmitterControls.tsx`
- Modify: `src/components/EnvironmentPanel.tsx`
- Modify: `src/components/Inspector.tsx`
- Modify: `src/components/ValveControls.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/styles.css`

- [x] **Step 1: Write failing component tests**

Add tests that:

```ts
expect(screen.getByLabelText("Gas preset")).toHaveTextContent("Xenon");
await user.selectOptions(screen.getByLabelText("Segment material"), "quartz-crystal");
await user.selectOptions(screen.getByLabelText("Simulation surface"), "three-d");
await user.selectOptions(screen.getByLabelText("Surface finish"), "polished");
expect(screen.getByRole("button", { name: /Airflow Space/i })).toBeInTheDocument();
await user.click(screen.getByRole("button", { name: "Trumpet approximation" }));
expect(screen.getByRole("button", { name: /Hold 1/i })).toBeInTheDocument();
```

- [x] **Step 2: Run component tests and verify failure**

Run:

```bash
npm run test -- src/components/components.test.tsx
```

Expected: FAIL until the controls are rendered.

- [x] **Step 3: Implement controls**

Add `EmitterControls`, extend `Inspector` with material/surface/vector fields, show key labels directly inside valve and airflow buttons, and keep controls compact in the inspector stack.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run test
npm run build
git add src/components/EmitterControls.tsx src/components/EnvironmentPanel.tsx src/components/Inspector.tsx src/components/ValveControls.tsx src/components/components.test.tsx src/App.tsx src/styles.css
git commit -m "feat: add geometry material and airflow controls"
```

## Task 5: Browser QA And Merge

**Files:**
- Modify: `tests/e2e/smoke.spec.ts`
- Modify: `plan.md`
- Modify: this plan file

- [x] **Step 1: Add browser smoke test**

Add a smoke test for selecting xenon, quartz crystal, a 3D surface, polished finish, and pressing airflow controls.

- [x] **Step 2: Run final verification and rendered QA**

Run:

```bash
npm run verify
```

Use in-app Browser first. If unavailable, use Playwright fallback at `http://127.0.0.1:4173/` and record the reason.

- [x] **Step 3: Update trackers and merge**

Set `plan.md` to `82%`, check off Wave 6, add verification log entries, mark all Wave 6 checkboxes complete, commit, fast-forward merge into `main`, run `npm run verify` on `main`, and delete the Wave 6 branch.

## Self-Review

- Spec coverage: This plan covers the requested data model and UI support for noble gases, broad materials, material mixtures, density/roughness/surface finish, continuous airflow, keyboard shortcut display, airflow curves, and vector 2D/3D geometry metadata.
- Scope boundary: The plan explicitly does not claim validated 2D/3D physics; it preserves the metadata and adds 1D projection assumptions for future solver waves.
- Marker scan: No incomplete-work markers are intentionally present.
