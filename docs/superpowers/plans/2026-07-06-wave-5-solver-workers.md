# Wave 5 Solver Workers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Add higher-accuracy solver profiles, calibration controls, asynchronous Worker execution, and visible performance metadata while preserving the current browser-first simulator architecture.

**Architecture:** Extend the existing typed `AcousticDesign` contract with solver accuracy, execution, and calibration settings. Keep the current 1D acoustic solver as the deterministic direct backend, add a Worker-backed runner for async browser execution, and expose accuracy/calibration controls through a compact solver panel. This wave creates a WASM-ready execution boundary without claiming full arbitrary 3D finite-element accuracy.

**Tech Stack:** React, Vite, TypeScript, Vitest, React Testing Library, Playwright, Web Worker module via Vite, existing HornSim model/physics/audio modules.

---

## Scope

This wave implements:

- Solver profile settings for `fast`, `balanced`, and `high` accuracy modes.
- A calibrated effective-length correction that can align the first modeled mode to a measured reference frequency.
- Performance metadata in `SimulationResult`, including profile, execution mode, sample count, slice count, path count, mode count, elapsed time, and calibration factor.
- A Worker-backed simulation runner with direct fallback for tests and unsupported environments.
- React app state for async simulation status.
- A solver controls panel for accuracy, execution mode, and calibration.
- Browser smoke coverage for changing solver profile, enabling calibration, and running a Worker simulation.

This wave does not implement full 3D CFD, finite-element structural coupling, nonlinear choked flow, rocket combustion chemistry, or a compiled WASM solver. It establishes the execution boundary and UI hooks that a future WASM/FEM backend can use.

## File Structure

- Modify: `src/model/types.ts` for solver setting extensions.
- Modify: `src/model/factory.ts` for default settings.
- Modify: `src/model/validation.ts` for solver setting validation.
- Create: `src/physics/solverProfiles.ts` for profile normalization and calibration helpers.
- Modify: `src/physics/solver.ts` for profile-aware mode/response calculations and performance metadata.
- Create: `src/app/simulationRunner.ts` for direct and Worker execution orchestration.
- Create: `src/workers/simulationWorker.ts` for Worker message handling.
- Modify: `src/app/useHornSim.ts` and `src/app/useHornSim.test.ts` for async simulation state and solver setting updates.
- Create: `src/components/SolverControls.tsx`.
- Modify: `src/App.tsx`, `src/components/ResultsPanel.tsx`, `src/components/components.test.tsx`, `src/styles.css`, and `tests/e2e/smoke.spec.ts` for UI controls and smoke coverage.
- Modify: `plan.md` and this plan file for completion tracking.

## Task 1: Solver Settings And Profiles

**Files:**
- Modify: `src/model/types.ts`
- Modify: `src/model/factory.ts`
- Modify: `src/model/validation.ts`
- Create: `src/physics/solverProfiles.ts`
- Create or modify: `src/physics/solverProfiles.test.ts`

- [x] **Step 1: Write failing profile tests**

Create `src/physics/solverProfiles.test.ts`:

```ts
import { createStraightHornDesign } from "../model/factory";
import { resolveSolverProfile } from "./solverProfiles";

describe("solver profiles", () => {
  it("scales sample and slice counts by accuracy mode", () => {
    const design = createStraightHornDesign();

    const fast = resolveSolverProfile({ ...design.solverSettings, accuracyMode: "fast" });
    const high = resolveSolverProfile({ ...design.solverSettings, accuracyMode: "high" });

    expect(fast.sampleCount).toBeLessThan(high.sampleCount);
    expect(fast.sliceCountPerMeter).toBeLessThan(high.sliceCountPerMeter);
    expect(high.accuracyMode).toBe("high");
  });

  it("computes a calibration factor from measured first mode", () => {
    const design = createStraightHornDesign();
    const profile = resolveSolverProfile({
      ...design.solverSettings,
      calibration: { enabled: true, measuredFirstModeHz: 100 }
    });

    expect(profile.calibration.enabled).toBe(true);
    expect(profile.calibration.measuredFirstModeHz).toBe(100);
  });
});
```

- [x] **Step 2: Run profile tests and verify failure**

Run:

```bash
npm run test -- src/physics/solverProfiles.test.ts
```

Expected: FAIL because `solverProfiles.ts`, `accuracyMode`, and `calibration` do not exist.

- [x] **Step 3: Extend solver setting types and defaults**

Modify `src/model/types.ts`:

```ts
export type SolverAccuracyMode = "fast" | "balanced" | "high";
export type SolverExecutionMode = "direct" | "worker";

export interface SolverCalibration {
  enabled: boolean;
  measuredFirstModeHz: number;
}

export interface SolverSettings {
  minFrequencyHz: number;
  maxFrequencyHz: number;
  sampleCount: number;
  sliceCountPerMeter: number;
  accuracyMode: SolverAccuracyMode;
  executionMode: SolverExecutionMode;
  calibration: SolverCalibration;
}
```

Modify the `solverSettings` object in `src/model/factory.ts`:

```ts
solverSettings: {
  minFrequencyHz: 40,
  maxFrequencyHz: 4000,
  sampleCount: 256,
  sliceCountPerMeter: 24,
  accuracyMode: "balanced",
  executionMode: "direct",
  calibration: {
    enabled: false,
    measuredFirstModeHz: 86
  }
}
```

- [x] **Step 4: Implement profile resolver and validation**

Create `src/physics/solverProfiles.ts`:

```ts
import type { SolverAccuracyMode, SolverCalibration, SolverSettings } from "../model/types";

interface SolverProfileScale {
  sampleMultiplier: number;
  sliceMultiplier: number;
  harmonicCount: number;
  responseFloor: number;
}

export interface ResolvedSolverProfile {
  accuracyMode: SolverAccuracyMode;
  sampleCount: number;
  sliceCountPerMeter: number;
  harmonicCount: number;
  responseFloor: number;
  calibration: SolverCalibration;
}

const profileScales: Record<SolverAccuracyMode, SolverProfileScale> = {
  fast: { sampleMultiplier: 0.5, sliceMultiplier: 0.5, harmonicCount: 6, responseFloor: 0.00001 },
  balanced: { sampleMultiplier: 1, sliceMultiplier: 1, harmonicCount: 8, responseFloor: 0.000001 },
  high: { sampleMultiplier: 2, sliceMultiplier: 2, harmonicCount: 12, responseFloor: 0.0000001 }
};

export function resolveSolverProfile(settings: SolverSettings): ResolvedSolverProfile {
  const mode = settings.accuracyMode ?? "balanced";
  const scale = profileScales[mode];
  return {
    accuracyMode: mode,
    sampleCount: clampInteger(Math.round(settings.sampleCount * scale.sampleMultiplier), 64, 4096),
    sliceCountPerMeter: clampInteger(Math.round(settings.sliceCountPerMeter * scale.sliceMultiplier), 4, 512),
    harmonicCount: scale.harmonicCount,
    responseFloor: scale.responseFloor,
    calibration: settings.calibration ?? { enabled: false, measuredFirstModeHz: 0 }
  };
}

export function computeCalibrationFactor(modeledFirstModeHz: number, calibration: SolverCalibration): number {
  if (!calibration.enabled || calibration.measuredFirstModeHz <= 0 || modeledFirstModeHz <= 0) return 1;
  return calibration.measuredFirstModeHz / modeledFirstModeHz;
}

function clampInteger(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
```

Modify `src/model/validation.ts` to add:

```ts
if (design.solverSettings.minFrequencyHz <= 0) warnings.push("Solver minimum frequency must be greater than 0 Hz.");
if (design.solverSettings.maxFrequencyHz <= design.solverSettings.minFrequencyHz) {
  warnings.push("Solver maximum frequency must be greater than minimum frequency.");
}
if (design.solverSettings.sampleCount < 16) warnings.push("Solver sample count must be at least 16.");
if (design.solverSettings.sliceCountPerMeter <= 0) warnings.push("Solver slice count per meter must be greater than 0.");
if (design.solverSettings.calibration.enabled && design.solverSettings.calibration.measuredFirstModeHz <= 0) {
  warnings.push("Calibration measured first mode must be greater than 0 Hz when calibration is enabled.");
}
```

- [x] **Step 5: Verify and commit**

Run:

```bash
npm run test -- src/physics/solverProfiles.test.ts src/model/validation.test.ts
npm run test
npm run build
git add src/model/types.ts src/model/factory.ts src/model/validation.ts src/physics/solverProfiles.ts src/physics/solverProfiles.test.ts
git commit -m "feat: add solver accuracy profiles"
```

Expected: all tests and build pass, then the profile commit is created.

## Task 2: Profile-Aware Solver Output

**Files:**
- Modify: `src/physics/solver.ts`
- Modify: `src/physics/solver.test.ts`

- [x] **Step 1: Write failing solver behavior tests**

Add tests to `src/physics/solver.test.ts`:

```ts
it("uses high accuracy profile metadata and denser response sampling", () => {
  const design = createStraightHornDesign();
  design.solverSettings.accuracyMode = "high";

  const result = runAcousticSimulation(design);

  expect(result.performance.accuracyMode).toBe("high");
  expect(result.performance.sampleCount).toBeGreaterThan(256);
  expect(result.frequencyResponse).toHaveLength(result.performance.sampleCount);
  expect(result.performance.elapsedMs).toBeGreaterThanOrEqual(0);
});

it("calibrates modeled modes to a measured first mode", () => {
  const design = createStraightHornDesign();
  design.solverSettings.calibration = { enabled: true, measuredFirstModeHz: 120 };

  const result = runAcousticSimulation(design);

  expect(result.modes[0].frequencyHz).toBeCloseTo(120, 4);
  expect(result.performance.calibrationFactor).toBeGreaterThan(1);
  expect(result.assumptions).toContain("Measured first-mode calibration scales modal frequencies after the 1D solve.");
});
```

- [x] **Step 2: Run solver tests and verify failure**

Run:

```bash
npm run test -- src/physics/solver.test.ts
```

Expected: FAIL because `performance` metadata and calibration scaling are not implemented.

- [x] **Step 3: Implement profile-aware solver behavior**

Modify `src/physics/solver.ts`:

- Import `computeCalibrationFactor` and `resolveSolverProfile`.
- Add a `SimulationPerformance` interface:

```ts
export interface SimulationPerformance {
  accuracyMode: AcousticDesign["solverSettings"]["accuracyMode"];
  executionMode: AcousticDesign["solverSettings"]["executionMode"];
  sampleCount: number;
  sliceCountPerMeter: number;
  pathCount: number;
  modeCount: number;
  elapsedMs: number;
  calibrationFactor: number;
}
```

- Add `performance: SimulationPerformance` to `SimulationResult`.
- At the start of `runAcousticSimulation`, capture `const startedAt = performance.now();` and `const profile = resolveSolverProfile(design.solverSettings);`.
- Use `profile.harmonicCount` instead of hard-coded `8`.
- Compute uncalibrated first modes, then compute `const calibrationFactor = computeCalibrationFactor(modes[0]?.frequencyHz ?? 0, profile.calibration);`.
- Scale each modal frequency by `calibrationFactor`.
- Use `profile.sampleCount` and `profile.responseFloor` when building `frequencyResponse`.
- Add a calibration assumption only when calibration is enabled.
- Return `performance` with profile counts and elapsed time.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/physics/solver.test.ts
npm run test
npm run build
git add src/physics/solver.ts src/physics/solver.test.ts
git commit -m "feat: add profile aware solver output"
```

Expected: all tests and build pass, then the solver output commit is created.

## Task 3: Worker Simulation Runner

**Files:**
- Create: `src/app/simulationRunner.ts`
- Create: `src/app/simulationRunner.test.ts`
- Create: `src/workers/simulationWorker.ts`

- [x] **Step 1: Write failing runner tests**

Create `src/app/simulationRunner.test.ts`:

```ts
import { createStraightHornDesign } from "../model/factory";
import { runSimulationDirect, runSimulationWithWorkerFallback } from "./simulationRunner";

describe("simulation runner", () => {
  it("runs direct simulations through the shared runner contract", async () => {
    const result = await runSimulationDirect(createStraightHornDesign());

    expect(result.modes.length).toBeGreaterThan(0);
    expect(result.performance.executionMode).toBe("direct");
  });

  it("falls back to direct simulation when worker construction fails", async () => {
    const result = await runSimulationWithWorkerFallback(createStraightHornDesign(), () => {
      throw new Error("worker unavailable");
    });

    expect(result.performance.executionMode).toBe("direct");
    expect(result.warnings).toContain("Worker simulation unavailable; ran direct solver instead.");
  });
});
```

- [x] **Step 2: Run runner tests and verify failure**

Run:

```bash
npm run test -- src/app/simulationRunner.test.ts
```

Expected: FAIL because `simulationRunner.ts` does not exist.

- [x] **Step 3: Implement direct and Worker runners**

Create `src/app/simulationRunner.ts`:

```ts
import type { AcousticDesign } from "../model/types";
import { runAcousticSimulation, type SimulationResult } from "../physics/solver";

type WorkerFactory = () => Worker;

export function runSimulationDirect(design: AcousticDesign): Promise<SimulationResult> {
  return Promise.resolve(runAcousticSimulation({ ...design, solverSettings: { ...design.solverSettings, executionMode: "direct" } }));
}

export function createSimulationWorker(): Worker {
  return new Worker(new URL("../workers/simulationWorker.ts", import.meta.url), { type: "module" });
}

export async function runSimulationWithWorkerFallback(design: AcousticDesign, workerFactory: WorkerFactory = createSimulationWorker): Promise<SimulationResult> {
  try {
    return await runSimulationWorker(design, workerFactory);
  } catch {
    const fallback = await runSimulationDirect(design);
    return {
      ...fallback,
      warnings: [...fallback.warnings, "Worker simulation unavailable; ran direct solver instead."]
    };
  }
}

function runSimulationWorker(design: AcousticDesign, workerFactory: WorkerFactory): Promise<SimulationResult> {
  const worker = workerFactory();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      worker.terminate();
      reject(new Error("Worker simulation timed out"));
    }, 15000);

    worker.onmessage = (event: MessageEvent<SimulationResult>) => {
      window.clearTimeout(timeout);
      worker.terminate();
      resolve(event.data);
    };
    worker.onerror = (event) => {
      window.clearTimeout(timeout);
      worker.terminate();
      reject(event instanceof ErrorEvent ? event.error : new Error("Worker simulation failed"));
    };
    worker.postMessage({ ...design, solverSettings: { ...design.solverSettings, executionMode: "worker" } });
  });
}
```

Create `src/workers/simulationWorker.ts`:

```ts
import type { AcousticDesign } from "../model/types";
import { runAcousticSimulation } from "../physics/solver";

self.onmessage = (event: MessageEvent<AcousticDesign>) => {
  self.postMessage(runAcousticSimulation(event.data));
};
```

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/app/simulationRunner.test.ts
npm run test
npm run build
git add src/app/simulationRunner.ts src/app/simulationRunner.test.ts src/workers/simulationWorker.ts
git commit -m "feat: add worker simulation runner"
```

Expected: all tests and build pass, then the Worker runner commit is created.

## Task 4: Async App State And Solver Controls

**Files:**
- Modify: `src/app/useHornSim.ts`
- Modify: `src/app/useHornSim.test.ts`
- Create: `src/components/SolverControls.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/components/ResultsPanel.tsx`
- Modify: `src/styles.css`

- [x] **Step 1: Write failing hook tests**

Add tests to `src/app/useHornSim.test.ts`:

```ts
it("updates solver settings and exposes async run status", async () => {
  const { result } = renderHook(() => useHornSim());

  act(() => result.current.updateSolverSettings({ accuracyMode: "high" }));
  expect(result.current.design.solverSettings.accuracyMode).toBe("high");

  await act(async () => {
    await result.current.runSimulation();
  });

  expect(result.current.simulationStatus).toBe("complete");
  expect(result.current.simulation.performance.accuracyMode).toBe("high");
});
```

- [x] **Step 2: Write failing component tests**

Add tests to `src/components/components.test.tsx`:

```ts
it("changes solver accuracy and calibration from the workstation", async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.selectOptions(screen.getByLabelText("Accuracy mode"), "high");
  await user.click(screen.getByLabelText("Enable calibration"));
  await user.clear(screen.getByLabelText("Measured first mode Hz"));
  await user.type(screen.getByLabelText("Measured first mode Hz"), "120");
  await user.click(screen.getByRole("button", { name: "Run simulation" }));

  expect(await screen.findByText(/Profile high/i)).toBeInTheDocument();
  expect(screen.getByText(/Calibration x/i)).toBeInTheDocument();
});
```

- [x] **Step 3: Run hook and component tests and verify failure**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts src/components/components.test.tsx
```

Expected: FAIL because async state, solver setting updates, solver controls, and result metadata rendering do not exist.

- [x] **Step 4: Implement async app state**

Modify `src/app/useHornSim.ts`:

- Import `runSimulationDirect` and `runSimulationWithWorkerFallback`.
- Add `simulation` state initialized with `runAcousticSimulation(design)`.
- Add `simulationStatus` state with `"idle" | "running" | "complete" | "error"`.
- Add `simulationError` state.
- Add `updateSolverSettings(patch: Partial<SolverSettings>)` with nested calibration merging.
- Replace `useMemo` simulation calculation with explicit state updates after design changes and after `runSimulation`.
- Make `runSimulation` async and choose the runner from `design.solverSettings.executionMode`.

The async runner selection should use:

```ts
const runner = nextDesign.solverSettings.executionMode === "worker" ? runSimulationWithWorkerFallback : runSimulationDirect;
```

- [x] **Step 5: Implement solver controls and result metadata**

Create `src/components/SolverControls.tsx`:

```tsx
import type { SolverSettings } from "../model/types";

interface Props {
  settings: SolverSettings;
  status: string;
  error: string;
  onChange: (patch: Partial<SolverSettings>) => void;
}

export function SolverControls({ settings, status, error, onChange }: Props) {
  return (
    <form className="solver-controls" aria-label="Solver controls">
      <h2>Solver</h2>
      <label>
        Accuracy mode
        <select value={settings.accuracyMode} onChange={(event) => onChange({ accuracyMode: event.target.value as SolverSettings["accuracyMode"] })}>
          <option value="fast">Fast</option>
          <option value="balanced">Balanced</option>
          <option value="high">High</option>
        </select>
      </label>
      <label>
        Execution mode
        <select value={settings.executionMode} onChange={(event) => onChange({ executionMode: event.target.value as SolverSettings["executionMode"] })}>
          <option value="direct">Direct</option>
          <option value="worker">Worker</option>
        </select>
      </label>
      <label className="inline-control">
        <input
          type="checkbox"
          checked={settings.calibration.enabled}
          onChange={(event) => onChange({ calibration: { ...settings.calibration, enabled: event.target.checked } })}
        />
        Enable calibration
      </label>
      <label>
        Measured first mode Hz
        <input
          type="number"
          min="1"
          step="1"
          value={settings.calibration.measuredFirstModeHz}
          onChange={(event) => onChange({ calibration: { ...settings.calibration, measuredFirstModeHz: Number(event.target.value) } })}
        />
      </label>
      <p>Run status {status}</p>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
```

Wire it into `src/App.tsx` above `EnvironmentPanel`.

Modify `src/components/ResultsPanel.tsx` to show:

```tsx
<span>Profile {result.performance.accuracyMode}</span>
<span>Execution {result.performance.executionMode}</span>
<span>{result.performance.sampleCount} samples</span>
<span>Calibration x{result.performance.calibrationFactor.toFixed(3)}</span>
```

Add `.solver-controls` CSS using the same inspector stack patterns as `.environment-panel`.

- [x] **Step 6: Verify and commit**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts src/components/components.test.tsx
npm run test
npm run build
git add src/app/useHornSim.ts src/app/useHornSim.test.ts src/components/SolverControls.tsx src/components/components.test.tsx src/App.tsx src/components/ResultsPanel.tsx src/styles.css
git commit -m "feat: add solver controls and async state"
```

Expected: all tests and build pass, then the UI/app state commit is created.

## Task 5: Browser Smoke, Rendered QA, Tracker, And Merge

**Files:**
- Modify: `tests/e2e/smoke.spec.ts`
- Modify: `plan.md`
- Modify: `docs/superpowers/plans/2026-07-06-wave-5-solver-workers.md`

- [x] **Step 1: Write failing browser smoke test**

Add to `tests/e2e/smoke.spec.ts`:

```ts
test("runs high accuracy worker simulation with calibration", async ({ page }) => {
  await page.goto("/");

  await page.getByLabel("Accuracy mode").selectOption("high");
  await page.getByLabel("Execution mode").selectOption("worker");
  await page.getByLabel("Enable calibration").check();
  await page.getByLabel("Measured first mode Hz").fill("120");
  await page.getByRole("button", { name: "Run simulation" }).click();

  await expect(page.getByRole("region", { name: "Simulation results" })).toContainText("Profile high");
  await expect(page.getByRole("region", { name: "Simulation results" })).toContainText("Execution worker");
  await expect(page.getByRole("region", { name: "Simulation results" })).toContainText("Calibration x");
});
```

- [x] **Step 2: Run e2e and verify failure**

Run:

```bash
npm run e2e
```

Expected: FAIL until the Worker path and UI updates are wired.

- [x] **Step 3: Implement expected browser wiring fixes**

If the smoke test fails after Tasks 1-4, apply only these expected fixes:

- Ensure `SolverControls` uses exact labels `Accuracy mode`, `Execution mode`, `Enable calibration`, and `Measured first mode Hz`.
- Ensure `runSimulation` sets `simulationStatus` to `running` before awaiting and to `complete` after the Worker or direct runner resolves.
- Ensure Worker results preserve `performance.executionMode === "worker"`.
- Ensure `ResultsPanel` renders `Profile high`, `Execution worker`, and `Calibration x...` inside the `Simulation results` region.
- Ensure Vite builds the Worker from `new URL("../workers/simulationWorker.ts", import.meta.url)`.

- [x] **Step 4: Run final verification and rendered QA**

Run:

```bash
npm run verify
```

Then verify rendered UI. Use the in-app Browser plugin first. If unavailable, use Playwright fallback and record the fallback reason:

```bash
node /tmp/hornsim-wave5-qa.mjs
```

The Playwright fallback script should load `http://127.0.0.1:4173/`, capture a desktop screenshot, switch to a mobile viewport, capture a mobile screenshot, and exercise the high-accuracy Worker calibration flow.

- [x] **Step 5: Update progress tracker**

Modify `plan.md`:

- Set approximate percent complete to `70%`.
- Change current status to note Wave 5 is implemented and verified on `wave-5-solver-workers`.
- Check off `Wave 5: Add higher-accuracy solver options, worker/WASM compute path, calibration workflows, and performance tuning.`
- Add verification log entries for branch `npm run verify`, rendered UI QA, and later merge verification on `main`.

Mark every checkbox in this Wave 5 plan as complete.

- [x] **Step 6: Commit tracker and merge**

Run:

```bash
git add tests/e2e/smoke.spec.ts plan.md docs/superpowers/plans/2026-07-06-wave-5-solver-workers.md
git commit -m "docs: mark wave 5 solver workers complete"
git checkout main
git merge --ff-only wave-5-solver-workers
npm run verify
git branch -d wave-5-solver-workers
```

Expected: Wave 5 is merged into `main`, verification passes on `main`, and the branch is removed.

## Self-Review

- Spec coverage: This plan covers higher-accuracy solver options, Worker execution, calibration flow, performance metadata, UI controls, verification, tracking, and merge workflow. Full FEM/WASM and nonlinear flow remain future work and are explicitly out of scope for this wave.
- Marker scan: No incomplete-work markers are intentionally present. The only future-facing language is scoped to future backends, not unimplemented steps in this plan.
- Type consistency: `accuracyMode`, `executionMode`, `calibration`, `performance`, `simulationStatus`, and `updateSolverSettings` are introduced before later tasks depend on them.
