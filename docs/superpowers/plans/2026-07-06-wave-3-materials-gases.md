# Wave 3 Materials And Gases Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Add richer gas and humidity calculations, structural material resonance estimates, and browser controls for gas/material tuning.

**Architecture:** Wave 3 keeps the acoustic graph as the source of truth. Gas species and presets live in physics helpers, structural resonance is estimated in a focused material-resonance module, the solver exposes derived property summaries, and React controls update the existing `useHornSim` state boundary.

**Tech Stack:** React, Vite, TypeScript, Vitest, React Testing Library, Playwright, existing HornSim model/physics/audio modules.

---

## Scope

This wave implements:

- More physical humidity handling using water-vapor partial pressure.
- A reusable gas species catalog for common simulation gases.
- Structural resonance estimates from material density, stiffness, Poisson ratio, wall thickness, and segment radius.
- Solver summaries for gas properties and structural material behavior.
- UI controls for gas preset, temperature, pressure, humidity, and selected segment material.
- Tests and browser smoke coverage for the new controls.

This wave does not implement full periodic-table compound builders, safety guidance, nonlinear combustion/nozzle chemistry, or FEM/BEM structural coupling.

## File Structure

- Modify: `src/model/types.ts` to expose derived solver summaries.
- Modify: `src/model/validation.ts` and `src/model/validation.test.ts` for gas/environment validation.
- Modify: `src/physics/gases.ts` and `src/physics/gases.test.ts` for humidity and mixture derivation.
- Create: `src/physics/gasCatalog.ts` and `src/physics/gasCatalog.test.ts` for gas species and presets.
- Create: `src/physics/materialResonance.ts` and `src/physics/materialResonance.test.ts`.
- Modify: `src/physics/solver.ts` and `src/physics/solver.test.ts` for derived summaries and structural damping.
- Modify: `src/app/useHornSim.ts` and `src/app/useHornSim.test.ts` for gas/material state updates.
- Create: `src/components/EnvironmentPanel.tsx`.
- Modify: `src/components/Inspector.tsx`, `src/components/ResultsPanel.tsx`, `src/components/components.test.tsx`, `src/App.tsx`, and `src/styles.css`.
- Modify: `tests/e2e/smoke.spec.ts`.
- Modify: `plan.md` and this plan file for completion tracking.

## Task 1: Gas Catalog And Humidity Physics

**Files:**
- Create: `src/physics/gasCatalog.ts`
- Create: `src/physics/gasCatalog.test.ts`
- Modify: `src/physics/gases.ts`
- Modify: `src/physics/gases.test.ts`
- Modify: `src/model/validation.ts`
- Modify: `src/model/validation.test.ts`

- [x] **Step 1: Write failing gas catalog and humidity tests**

Create `src/physics/gasCatalog.test.ts`:

```ts
import { createGasMixture, gasSpeciesCatalog, gasPresetLibrary } from "./gasCatalog";
import { deriveGasProperties } from "./gases";

describe("gas catalog", () => {
  it("contains common horn simulation gases", () => {
    expect(gasSpeciesCatalog.map((gas) => gas.id)).toEqual(expect.arrayContaining(["nitrogen", "oxygen", "helium", "hydrogen", "carbon-dioxide", "water-vapor"]));
  });

  it("creates normalized custom gas mixtures", () => {
    const mixture = createGasMixture("helium-oxygen", "Heliox", [
      { speciesId: "helium", fraction: 0.8 },
      { speciesId: "oxygen", fraction: 0.2 }
    ]);

    expect(mixture.components).toHaveLength(2);
    expect(mixture.components.reduce((sum, component) => sum + component.fraction, 0)).toBeCloseTo(1);
  });

  it("includes air, helium, hydrogen, and carbon dioxide presets", () => {
    expect(gasPresetLibrary.map((gas) => gas.id)).toEqual(expect.arrayContaining(["gas-air", "gas-helium", "gas-hydrogen", "gas-carbon-dioxide"]));
  });
});
```

Add tests to `src/physics/gases.test.ts`:

```ts
import { dryAir } from "./gases";
import { deriveGasProperties } from "./gases";

it("reduces humid air density by replacing dry gas with water vapor", () => {
  const dry = deriveGasProperties({ ...dryAir, relativeHumidity: 0 });
  const humid = deriveGasProperties({ ...dryAir, relativeHumidity: 1 });

  expect(humid.densityKgM3).toBeLessThan(dry.densityKgM3);
  expect(humid.waterVaporPressurePa).toBeGreaterThan(2000);
});
```

Add validation test to `src/model/validation.test.ts`:

```ts
it("rejects invalid gas environment settings", () => {
  const design = createStraightHornDesign();
  design.gas.relativeHumidity = 1.4;
  design.gas.staticPressurePa = 0;
  design.gas.temperatureCelsius = -300;

  expect(validateDesign(design)).toContain("Gas relative humidity must be between 0 and 1.");
  expect(validateDesign(design)).toContain("Gas static pressure must be greater than 0 Pa.");
  expect(validateDesign(design)).toContain("Gas temperature must be above absolute zero.");
});
```

- [x] **Step 2: Run gas tests and verify failure**

Run:

```bash
npm run test -- src/physics/gasCatalog.test.ts src/physics/gases.test.ts src/model/validation.test.ts
```

Expected: FAIL because `gasCatalog.ts`, `waterVaporPressurePa`, and environment validation do not exist.

- [x] **Step 3: Implement gas catalog and humidity derivation**

Create `src/physics/gasCatalog.ts` with `GasSpecies`, `gasSpeciesCatalog`, `createGasMixture()`, and `gasPresetLibrary`.

Update `deriveGasProperties()` in `src/physics/gases.ts` to:

- Normalize dry gas component fractions.
- Compute saturation vapor pressure with the Buck equation.
- Add water vapor mole fraction when `relativeHumidity > 0`.
- Return `waterVaporPressurePa` and a mixture-weighted dynamic viscosity.

Update `validateDesign()` with the three exact gas warnings from Step 1.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/physics/gasCatalog.test.ts src/physics/gases.test.ts src/model/validation.test.ts
npm run test
npm run build
git add src/physics/gasCatalog.ts src/physics/gasCatalog.test.ts src/physics/gases.ts src/physics/gases.test.ts src/model/validation.ts src/model/validation.test.ts
git commit -m "feat: add gas catalog and humidity physics"
```

Expected: all tests and build pass, then the gas physics commit is created.

## Task 2: Structural Material Resonance

**Files:**
- Create: `src/physics/materialResonance.ts`
- Create: `src/physics/materialResonance.test.ts`
- Modify: `src/physics/solver.ts`
- Modify: `src/physics/solver.test.ts`

- [x] **Step 1: Write failing material resonance tests**

Create `src/physics/materialResonance.test.ts`:

```ts
import type { AcousticSegment } from "../model/types";
import { estimateSegmentWallResonance, estimateStructuralLoss } from "./materialResonance";
import { getMaterialById } from "./materials";

const segment: AcousticSegment = {
  id: "seg",
  label: "Segment",
  fromNodeId: "a",
  toNodeId: "b",
  profile: "cylinder",
  lengthMeters: 1,
  inletRadiusMeters: 0.02,
  outletRadiusMeters: 0.02,
  wallThicknessMeters: 0.001,
  materialId: "brass",
  roughnessMeters: 0.000001
};

describe("material resonance", () => {
  it("estimates higher wall resonance for stiffer low-density materials", () => {
    const plastic = estimateSegmentWallResonance(segment, getMaterialById("polycarbonate"));
    const nanotube = estimateSegmentWallResonance(segment, getMaterialById("carbon-nanotube"));

    expect(nanotube.ringFrequencyHz).toBeGreaterThan(plastic.ringFrequencyHz);
  });

  it("increases structural loss near material resonance", () => {
    const material = getMaterialById("brass");
    const resonance = estimateSegmentWallResonance(segment, material);

    expect(estimateStructuralLoss(material, resonance.ringFrequencyHz, resonance.ringFrequencyHz)).toBeGreaterThan(estimateStructuralLoss(material, 100, resonance.ringFrequencyHz));
  });
});
```

Add solver test:

```ts
it("includes material resonance summaries in simulation output", () => {
  const result = runAcousticSimulation(createStraightHornDesign());

  expect(result.materialSummaries[0]).toMatchObject({ segmentId: "seg-main", materialId: "brass" });
  expect(result.materialSummaries[0].wallResonanceHz).toBeGreaterThan(0);
});
```

- [x] **Step 2: Run material tests and verify failure**

Run:

```bash
npm run test -- src/physics/materialResonance.test.ts src/physics/solver.test.ts
```

Expected: FAIL because `materialResonance.ts` and `materialSummaries` do not exist.

- [x] **Step 3: Implement material resonance and solver summaries**

Create `src/physics/materialResonance.ts` with:

- `estimateSegmentWallResonance(segment, material)`.
- `estimateStructuralLoss(material, frequencyHz, resonanceHz)`.

Modify `SimulationResult` in `src/physics/solver.ts` to include:

```ts
export interface MaterialSummary {
  segmentId: string;
  materialId: string;
  wallResonanceHz: number;
  structuralLoss: number;
}
```

Use structural loss in the mode quality-factor calculation.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/physics/materialResonance.test.ts src/physics/solver.test.ts
npm run test
npm run build
git add src/physics/materialResonance.ts src/physics/materialResonance.test.ts src/physics/solver.ts src/physics/solver.test.ts src/audio/synthesis.test.ts
git commit -m "feat: add structural material resonance summaries"
```

Expected: all tests and build pass, then the material resonance commit is created.

## Task 3: Gas And Material App State

**Files:**
- Modify: `src/app/useHornSim.ts`
- Modify: `src/app/useHornSim.test.ts`
- Modify: `src/presets/presets.ts`

- [x] **Step 1: Write failing hook tests**

Add tests to `src/app/useHornSim.test.ts`:

```ts
it("updates gas environment and gas preset", () => {
  const { result } = renderHook(() => useHornSim());

  act(() => result.current.updateGas({ relativeHumidity: 0.8 }));
  expect(result.current.design.gas.relativeHumidity).toBe(0.8);

  act(() => result.current.loadGasPreset("gas-helium"));
  expect(result.current.design.gas.id).toBe("gas-helium");
});

it("updates selected segment material", () => {
  const { result } = renderHook(() => useHornSim());

  act(() => result.current.updateSelectedSegment({ materialId: "steel" }));

  expect(result.current.design.segments[0].materialId).toBe("steel");
});
```

- [x] **Step 2: Run hook tests and verify failure**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts
```

Expected: FAIL because `updateGas` and `loadGasPreset` do not exist.

- [x] **Step 3: Implement app gas state helpers**

Modify `useHornSim()` to:

- Import `gasPresetLibrary`.
- Return `gasPresets: gasPresetLibrary`.
- Add `updateGas(patch: Partial<GasMixture>)`.
- Add `loadGasPreset(gasId: string)`.

Ensure preset designs use gas presets from `gasCatalog.ts` where possible.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts
npm run test
npm run build
git add src/app/useHornSim.ts src/app/useHornSim.test.ts src/presets/presets.ts
git commit -m "feat: add gas and material app state"
```

Expected: all tests and build pass, then the app-state commit is created.

## Task 4: Environment And Material Controls UI

**Files:**
- Create: `src/components/EnvironmentPanel.tsx`
- Modify: `src/components/Inspector.tsx`
- Modify: `src/components/ResultsPanel.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/styles.css`
- Modify: `tests/e2e/smoke.spec.ts`

- [x] **Step 1: Write failing component and browser tests**

Add component test:

```ts
it("updates gas humidity and selected material from the workstation", async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.clear(screen.getByLabelText("Humidity"));
  await user.type(screen.getByLabelText("Humidity"), "0.75");
  await user.selectOptions(screen.getByLabelText("Segment material"), "steel");

  expect(screen.getByLabelText("Humidity")).toHaveValue(0.75);
  expect(screen.getByLabelText("Segment material")).toHaveValue("steel");
  expect(screen.getByText(/Gas speed/i)).toBeInTheDocument();
});
```

Add e2e smoke:

```ts
test("edits gas and material controls in the browser", async ({ page }) => {
  await page.goto("/");

  await page.getByLabel("Humidity").fill("0.75");
  await page.getByLabel("Segment material").selectOption("steel");
  await page.getByRole("button", { name: "Run simulation" }).click();

  await expect(page.getByRole("region", { name: "Simulation results" })).toContainText("Gas speed");
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run e2e
```

Expected: FAIL because environment controls and material selector do not exist.

- [x] **Step 3: Implement controls and summaries**

Create `EnvironmentPanel` for gas preset, temperature, static pressure, and humidity.

Modify `Inspector` to accept `materials` and render a `Segment material` select.

Modify `ResultsPanel` to show:

- Gas speed.
- Gas density.
- Wall resonance estimate for the selected/first material summary.

Wire `EnvironmentPanel` into the right inspector stack in `App.tsx`.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run e2e
npm run test
npm run build
git add src/components/EnvironmentPanel.tsx src/components/Inspector.tsx src/components/ResultsPanel.tsx src/components/components.test.tsx src/App.tsx src/styles.css tests/e2e/smoke.spec.ts
git commit -m "feat: add gas and material controls UI"
```

Expected: all tests, build, and browser smoke pass, then the UI commit is created.

## Task 5: Wave 3 Tracker Update And Merge

**Files:**
- Modify: `plan.md`
- Modify: `docs/superpowers/plans/2026-07-06-wave-3-materials-gases.md`

- [x] **Step 1: Run final verification**

Run:

```bash
npm run verify
```

Expected: all tests, build, and browser smoke pass.

- [x] **Step 2: Update progress tracker**

Modify `plan.md`:

```markdown
**Approximate percent complete:** 42%
```

Check off Wave 3 tasks and add:

```markdown
- Wave 3: `npm run verify` passed after richer gas/humidity physics, structural material resonance summaries, and gas/material UI controls were implemented.
```

Mark every checkbox in this Wave 3 plan as complete.

- [x] **Step 3: Commit tracker and merge**

Run:

```bash
git add plan.md docs/superpowers/plans/2026-07-06-wave-3-materials-gases.md
git commit -m "docs: mark wave 3 materials and gases complete"
git checkout main
git merge --ff-only wave-3-materials-gases
npm run verify
git branch -d wave-3-materials-gases
```

Expected: Wave 3 is merged into `main`, final verification passes, and the feature branch is deleted.

## Self-Review

- Spec coverage: this plan covers Wave 3 gas mixture controls, humidity, material resonance, density/elasticity-driven behavior, UI controls, and verification. It intentionally defers full periodic-table compound builders and higher-accuracy FEM/BEM solvers to later waves.
- Placeholder scan: no TBD/TODO/implement-later placeholders remain.
- Type consistency: `GasMixture`, `Material`, `SimulationResult`, `useHornSim`, `EnvironmentPanel`, and `ResultsPanel` names are consistent across tasks.
