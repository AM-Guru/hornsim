# Wave 2 Valves And Branches Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Add programmable valves, keyboard valve control, branch topology support, branch-aware solver behavior, and branch/valve presets to the existing HornSim browser app.

**Architecture:** Wave 2 extends the existing typed acoustic graph rather than replacing it. Valve behavior lives in small model helpers, branch traversal lives in topology helpers, the solver consumes topology paths and valve effective-area scaling, and UI controls call the existing `useHornSim` state boundary.

**Tech Stack:** React, Vite, TypeScript, Vitest, React Testing Library, Playwright, existing HornSim model/physics/audio modules.

---

## Scope

Wave 2 implements the existing roadmap items:

- Add valves with travel, transition timing, open-area curves, and keyboard bindings.
- Add branch topology support and branch-aware simulation behavior.
- Add richer presets that exercise valves and branch networks.
- Verify branch and valve behavior with unit, component, and browser smoke tests.

This wave does not implement freeform drawing tools, import/export, richer material resonance, higher-accuracy FEM/BEM solvers, Web Workers, WASM, or calibration workflows.

## File Structure

- Modify: `src/model/types.ts` to add valve area curves and node outlet grouping.
- Modify: `src/model/validation.ts` and `src/model/validation.test.ts` for valve and branch validation.
- Create: `src/model/valves.ts` and `src/model/valves.test.ts` for valve state helpers.
- Create: `src/model/topology.ts` and `src/model/topology.test.ts` for graph traversal.
- Modify: `src/physics/solver.ts` and `src/physics/solver.test.ts` for path-aware branch and valve response.
- Modify: `src/presets/presets.ts` and `src/presets/presets.test.ts` for valve/branch presets.
- Modify: `src/app/useHornSim.ts` and `src/app/useHornSim.test.ts` for keyboard valve actions.
- Create: `src/components/ValveControls.tsx`.
- Modify: `src/components/AppShell.tsx`, `src/App.tsx`, `src/styles.css`, and `src/components/components.test.tsx` for valve UI.
- Modify: `tests/e2e/smoke.spec.ts` for keyboard valve smoke coverage.
- Modify: `plan.md` and this plan file for Wave 2 completion tracking.

## Task 1: Valve Model Helpers

**Files:**
- Modify: `src/model/types.ts`
- Modify: `src/model/validation.ts`
- Modify: `src/model/validation.test.ts`
- Create: `src/model/valves.ts`
- Create: `src/model/valves.test.ts`

- [x] **Step 1: Write failing valve helper tests**

Create `src/model/valves.test.ts`:

```ts
import type { Valve } from "./types";
import { computeValveAreaScale, setValvePressed } from "./valves";

const valve: Valve = {
  id: "valve-1",
  label: "Valve 1",
  segmentId: "seg-main",
  openFraction: 0,
  travelMeters: 0.012,
  transitionMs: 80,
  keyBinding: "1",
  areaCurve: "linear",
  pressed: false
};

describe("valve helpers", () => {
  it("maps linear open fraction to area scale", () => {
    expect(computeValveAreaScale({ ...valve, openFraction: 0.25 })).toBeCloseTo(0.25);
  });

  it("maps equal-percentage valves more gradually near closed", () => {
    expect(computeValveAreaScale({ ...valve, areaCurve: "equal-percentage", openFraction: 0.25 })).toBeLessThan(0.25);
  });

  it("sets pressed valves fully open and released valves fully closed", () => {
    expect(setValvePressed(valve, true).openFraction).toBe(1);
    expect(setValvePressed(valve, false).openFraction).toBe(0);
  });
});
```

Add validation expectations to `src/model/validation.test.ts`:

```ts
it("rejects invalid valve settings", () => {
  const design = createStraightHornDesign();
  design.valves = [{
    id: "valve-1",
    label: "Valve 1",
    segmentId: "seg-main",
    openFraction: 1.4,
    travelMeters: -0.01,
    transitionMs: -1,
    keyBinding: "",
    areaCurve: "linear",
    pressed: false
  }];

  expect(validateDesign(design)).toEqual([
    "Valve valve-1 open fraction must be between 0 and 1.",
    "Valve valve-1 travel must not be negative.",
    "Valve valve-1 transition time must not be negative.",
    "Valve valve-1 key binding is required."
  ]);
});
```

- [x] **Step 2: Run valve tests and verify failure**

Run:

```bash
npm run test -- src/model/valves.test.ts src/model/validation.test.ts
```

Expected: FAIL because `areaCurve`, `pressed`, and `valves.ts` do not exist yet.

- [x] **Step 3: Implement valve types, validation, and helpers**

Modify `src/model/types.ts`:

```ts
export type ValveAreaCurve = "linear" | "equal-percentage" | "quick-opening";

export interface Valve {
  id: string;
  label: string;
  segmentId: string;
  openFraction: number;
  travelMeters: number;
  transitionMs: number;
  keyBinding: string;
  areaCurve: ValveAreaCurve;
  pressed: boolean;
}
```

Update `validateDesign()` to emit the four exact validation messages from Step 1 when a valve has invalid open fraction, travel, transition time, or key binding.

Create `src/model/valves.ts`:

```ts
import type { Valve } from "./types";

export function clampOpenFraction(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function computeValveAreaScale(valve: Valve): number {
  const open = clampOpenFraction(valve.openFraction);
  if (valve.areaCurve === "equal-percentage") return open * open;
  if (valve.areaCurve === "quick-opening") return Math.sqrt(open);
  return open;
}

export function setValvePressed(valve: Valve, pressed: boolean): Valve {
  return {
    ...valve,
    pressed,
    openFraction: pressed ? 1 : 0
  };
}
```

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/model/valves.test.ts src/model/validation.test.ts
npm run test
npm run build
git add src/model/types.ts src/model/validation.ts src/model/validation.test.ts src/model/valves.ts src/model/valves.test.ts
git commit -m "feat: add programmable valve model helpers"
```

Expected: all tests and build pass, then the valve model commit is created.

## Task 2: Branch Topology Helpers

**Files:**
- Create: `src/model/topology.ts`
- Create: `src/model/topology.test.ts`
- Modify: `src/model/validation.ts`
- Modify: `src/model/validation.test.ts`

- [x] **Step 1: Write failing topology tests**

Create `src/model/topology.test.ts`:

```ts
import { createStraightHornDesign } from "./factory";
import { enumerateEmitterOutletPaths, summarizeTopology } from "./topology";

function createBranchDesign() {
  const design = createStraightHornDesign();
  design.nodes.push(
    { id: "node-branch", label: "Branch", role: "junction", x: 320, y: 160 },
    { id: "node-out-b", label: "Outlet B", role: "outlet", x: 520, y: 220 }
  );
  design.segments = [
    { ...design.segments[0], id: "seg-a", toNodeId: "node-branch", lengthMeters: 0.5 },
    { ...design.segments[0], id: "seg-b", fromNodeId: "node-branch", toNodeId: "node-out", lengthMeters: 0.4 },
    { ...design.segments[0], id: "seg-c", fromNodeId: "node-branch", toNodeId: "node-out-b", lengthMeters: 0.8 }
  ];
  return design;
}

describe("branch topology", () => {
  it("enumerates one path through a straight horn", () => {
    expect(enumerateEmitterOutletPaths(createStraightHornDesign())).toHaveLength(1);
  });

  it("enumerates both outlet paths in a branched horn", () => {
    const paths = enumerateEmitterOutletPaths(createBranchDesign());

    expect(paths.map((path) => path.segmentIds)).toEqual([
      ["seg-a", "seg-b"],
      ["seg-a", "seg-c"]
    ]);
  });

  it("summarizes junction and outlet counts", () => {
    expect(summarizeTopology(createBranchDesign())).toMatchObject({ outletCount: 2, junctionCount: 1, pathCount: 2 });
  });
});
```

- [x] **Step 2: Run topology tests and verify failure**

Run:

```bash
npm run test -- src/model/topology.test.ts
```

Expected: FAIL because `topology.ts` does not exist.

- [x] **Step 3: Implement topology traversal**

Create `src/model/topology.ts`:

```ts
import type { AcousticDesign, AcousticSegment } from "./types";

export interface AcousticPath {
  nodeIds: string[];
  segmentIds: string[];
  lengthMeters: number;
}

export interface TopologySummary {
  outletCount: number;
  junctionCount: number;
  pathCount: number;
}

export function enumerateEmitterOutletPaths(design: AcousticDesign): AcousticPath[] {
  const segmentsByFrom = new Map<string, AcousticSegment[]>();
  for (const segment of design.segments) {
    const list = segmentsByFrom.get(segment.fromNodeId) ?? [];
    list.push(segment);
    segmentsByFrom.set(segment.fromNodeId, list);
  }
  const outletIds = new Set(design.nodes.filter((node) => node.role === "outlet").map((node) => node.id));
  const startIds = design.emitters.map((emitter) => emitter.nodeId);
  const paths: AcousticPath[] = [];

  function walk(nodeId: string, nodeIds: string[], segmentIds: string[], lengthMeters: number, seenSegments: Set<string>) {
    if (outletIds.has(nodeId) && segmentIds.length > 0) {
      paths.push({ nodeIds, segmentIds, lengthMeters });
      return;
    }

    for (const segment of segmentsByFrom.get(nodeId) ?? []) {
      if (seenSegments.has(segment.id)) continue;
      walk(segment.toNodeId, [...nodeIds, segment.toNodeId], [...segmentIds, segment.id], lengthMeters + segment.lengthMeters, new Set([...seenSegments, segment.id]));
    }
  }

  for (const startId of startIds) {
    walk(startId, [startId], [], 0, new Set());
  }

  return paths;
}

export function summarizeTopology(design: AcousticDesign): TopologySummary {
  return {
    outletCount: design.nodes.filter((node) => node.role === "outlet").length,
    junctionCount: design.nodes.filter((node) => node.role === "junction").length,
    pathCount: enumerateEmitterOutletPaths(design).length
  };
}
```

Add a validation warning when an acoustic design has no emitter-to-outlet paths:

```ts
if (enumerateEmitterOutletPaths(design).length === 0) {
  warnings.push("Design must include at least one emitter-to-outlet acoustic path.");
}
```

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/model/topology.test.ts src/model/validation.test.ts
npm run test
npm run build
git add src/model/topology.ts src/model/topology.test.ts src/model/validation.ts src/model/validation.test.ts
git commit -m "feat: add branch topology traversal"
```

Expected: all tests and build pass, then the topology commit is created.

## Task 3: Branch-Aware Solver

**Files:**
- Modify: `src/physics/solver.ts`
- Modify: `src/physics/solver.test.ts`

- [x] **Step 1: Write failing branch and valve solver tests**

Add tests to `src/physics/solver.test.ts`:

```ts
it("adds branch approximation warnings for multi-path designs", () => {
  const design = createStraightHornDesign();
  design.nodes.push(
    { id: "node-branch", label: "Branch", role: "junction", x: 320, y: 160 },
    { id: "node-out-b", label: "Outlet B", role: "outlet", x: 520, y: 220 }
  );
  design.segments = [
    { ...design.segments[0], id: "seg-a", toNodeId: "node-branch", lengthMeters: 0.5 },
    { ...design.segments[0], id: "seg-b", fromNodeId: "node-branch", toNodeId: "node-out", lengthMeters: 0.4 },
    { ...design.segments[0], id: "seg-c", fromNodeId: "node-branch", toNodeId: "node-out-b", lengthMeters: 0.8 }
  ];

  const result = runAcousticSimulation(design);

  expect(result.pathSummaries).toHaveLength(2);
  expect(result.warnings).toContain("Branch junctions are approximated as pressure-continuous 1D acoustic splits.");
});

it("reduces modal strength when a valve is mostly closed", () => {
  const openDesign = createStraightHornDesign();
  openDesign.valves = [{
    id: "valve-1",
    label: "Valve 1",
    segmentId: "seg-main",
    openFraction: 1,
    travelMeters: 0.012,
    transitionMs: 80,
    keyBinding: "1",
    areaCurve: "linear",
    pressed: true
  }];
  const closedDesign = structuredClone(openDesign);
  closedDesign.valves[0].openFraction = 0.1;

  expect(runAcousticSimulation(closedDesign).modes[0].relativeStrength).toBeLessThan(runAcousticSimulation(openDesign).modes[0].relativeStrength);
});
```

- [x] **Step 2: Run solver tests and verify failure**

Run:

```bash
npm run test -- src/physics/solver.test.ts
```

Expected: FAIL because `pathSummaries` and valve attenuation are not implemented.

- [x] **Step 3: Implement path-aware solver behavior**

Modify `SimulationResult`:

```ts
export interface PathSummary {
  segmentIds: string[];
  lengthMeters: number;
  firstModeHz: number;
}

export interface SimulationResult {
  modes: ResonantMode[];
  frequencyResponse: ResponseSample[];
  impedancePaSM3: number;
  warnings: string[];
  assumptions: string[];
  pathSummaries: PathSummary[];
}
```

In `runAcousticSimulation()`:

- Use `enumerateEmitterOutletPaths(design)` instead of one total segment sum.
- Generate odd-harmonic modes for every path.
- Compute path length from each enumerated path.
- Apply each path segment's valve scale with `computeValveAreaScale()`.
- Add `"Branch junctions are approximated as pressure-continuous 1D acoustic splits."` when path count is greater than one.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/physics/solver.test.ts
npm run test
npm run build
git add src/physics/solver.ts src/physics/solver.test.ts
git commit -m "feat: make solver branch and valve aware"
```

Expected: all tests and build pass, then the solver commit is created.

## Task 4: Valve And Branch Presets

**Files:**
- Modify: `src/presets/presets.ts`
- Modify: `src/presets/presets.test.ts`

- [x] **Step 1: Write failing preset tests**

Add tests to `src/presets/presets.test.ts`:

```ts
it("adds programmable valves to trumpet preset", () => {
  const trumpet = presetDesigns.find((preset) => preset.id === "preset-trumpet");

  expect(trumpet?.valves).toHaveLength(3);
  expect(trumpet?.valves.map((valve) => valve.keyBinding)).toEqual(["1", "2", "3"]);
});

it("represents train horn as a branched multi-outlet network", () => {
  const train = presetDesigns.find((preset) => preset.id === "preset-train-horn");

  expect(train?.nodes.filter((node) => node.role === "outlet")).toHaveLength(3);
  expect(train?.segments.length).toBeGreaterThan(3);
});
```

- [x] **Step 2: Run preset tests and verify failure**

Run:

```bash
npm run test -- src/presets/presets.test.ts
```

Expected: FAIL because the trumpet has no valves and the train horn is not branched yet.

- [x] **Step 3: Add valve and branch preset data**

Modify the trumpet preset to include three valves on `seg-main` with key bindings `1`, `2`, and `3`.

Modify the train horn preset to include:

- One inlet node.
- One junction node.
- Three outlet nodes.
- One trunk segment into the junction.
- Three bell segments from the junction to outlets.

All segment IDs must be unique and all valves must reference existing segments.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/presets/presets.test.ts
npm run test
npm run build
git add src/presets/presets.ts src/presets/presets.test.ts
git commit -m "feat: add valve and branch presets"
```

Expected: all tests and build pass, then the preset commit is created.

## Task 5: Keyboard Valve App State

**Files:**
- Modify: `src/app/useHornSim.ts`
- Modify: `src/app/useHornSim.test.ts`

- [x] **Step 1: Write failing app-state tests**

Add tests to `src/app/useHornSim.test.ts`:

```ts
it("opens and closes valves by keyboard binding", () => {
  const { result } = renderHook(() => useHornSim());

  act(() => result.current.loadPreset("preset-trumpet"));
  act(() => result.current.triggerValveKey("1", true));
  expect(result.current.design.valves[0].openFraction).toBe(1);

  act(() => result.current.triggerValveKey("1", false));
  expect(result.current.design.valves[0].openFraction).toBe(0);
});
```

- [x] **Step 2: Run hook tests and verify failure**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts
```

Expected: FAIL because `triggerValveKey` does not exist yet.

- [x] **Step 3: Implement keyboard valve state**

Modify `useHornSim()`:

- Import `setValvePressed`.
- Add `triggerValveKey(key: string, pressed: boolean)`.
- Update matching valves by `keyBinding`.
- Return `triggerValveKey`.
- Add a `useEffect` registering `window` `keydown` and `keyup` listeners that call `triggerValveKey(event.key, true/false)` for known valve keys and ignore repeated keydown events.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts
npm run test
npm run build
git add src/app/useHornSim.ts src/app/useHornSim.test.ts
git commit -m "feat: add keyboard valve control state"
```

Expected: all tests and build pass, then the app-state commit is created.

## Task 6: Valve Controls UI And Browser Smoke

**Files:**
- Create: `src/components/ValveControls.tsx`
- Modify: `src/components/AppShell.tsx`
- Modify: `src/App.tsx`
- Modify: `src/styles.css`
- Modify: `src/components/components.test.tsx`
- Modify: `tests/e2e/smoke.spec.ts`

- [x] **Step 1: Write failing component and browser tests**

Add component test:

```tsx
it("shows valve controls for valve presets", async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByRole("button", { name: "Trumpet approximation" }));

  expect(screen.getByRole("region", { name: "Valve controls" })).toContainText("Valve 1");
  expect(screen.getByText("Key 1")).toBeInTheDocument();
});
```

Add Playwright steps:

```ts
await page.getByRole("button", { name: "Trumpet approximation" }).click();
await page.keyboard.down("1");
await expect(page.getByRole("region", { name: "Valve controls" })).toContainText("Open 100%");
await page.keyboard.up("1");
await expect(page.getByRole("region", { name: "Valve controls" })).toContainText("Open 0%");
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run e2e
```

Expected: FAIL because there is no valve controls region.

- [x] **Step 3: Implement valve controls UI**

Create `src/components/ValveControls.tsx`:

```tsx
import type { Valve } from "../model/types";

export function ValveControls({ valves }: { valves: Valve[] }) {
  return (
    <section className="valve-controls" aria-label="Valve controls">
      <h2>Valve controls</h2>
      {valves.length === 0 ? (
        <p>No valves in this design.</p>
      ) : valves.map((valve) => (
        <article key={valve.id}>
          <strong>{valve.label}</strong>
          <span>Key {valve.keyBinding}</span>
          <span>Open {Math.round(valve.openFraction * 100)}%</span>
        </article>
      ))}
    </section>
  );
}
```

Wire `ValveControls` into the right-side inspector stack below `Inspector`, passing `hornSim.design.valves`.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run e2e
npm run verify
git add src/components/ValveControls.tsx src/components/AppShell.tsx src/App.tsx src/styles.css src/components/components.test.tsx tests/e2e/smoke.spec.ts
git commit -m "feat: add valve controls UI"
```

Expected: all tests, build, and browser smoke pass, then the UI commit is created.

## Task 7: Wave 2 Tracker Update And Merge

**Files:**
- Modify: `plan.md`
- Modify: `docs/superpowers/plans/2026-07-06-wave-2-valves-branches.md`

- [x] **Step 1: Update progress tracker**

Modify `plan.md`:

```markdown
**Approximate percent complete:** 30%
```

Check these boxes:

```markdown
- [x] Wave 2: Add valves with travel, timing, open-area curves, and keyboard bindings.
- [x] Wave 2: Add branching acoustic network support and preset designs.
- [x] Wave 2: Verify branch and valve behavior and commit.
```

Add this verification entry:

```markdown
- Wave 2: `npm run verify` passed after programmable valves, keyboard bindings, branch topology, branch-aware solver behavior, and branch/valve presets were implemented.
```

- [x] **Step 2: Run final verification and commit completion**

Run:

```bash
npm run verify
git add plan.md docs/superpowers/plans/2026-07-06-wave-2-valves-branches.md
git commit -m "docs: mark wave 2 valves and branches complete"
```

Expected: all tests, build, and browser smoke pass, then the Wave 2 completion commit is created.

## Self-Review

- Spec coverage: valves, keyboard bindings, transition/travel fields, open-area curves, branches, branch presets, solver behavior, UI controls, and verification are covered.
- Scope control: Wave 3 material resonance, Wave 4 drawing/import/export, and Wave 5 higher-accuracy solvers remain outside this plan.
- Type consistency: `Valve`, `ValveAreaCurve`, `computeValveAreaScale`, `setValvePressed`, `enumerateEmitterOutletPaths`, `pathSummaries`, and `triggerValveKey` are named consistently.
- Verification: each behavior-bearing task starts with failing tests and ends with focused tests, full tests, build, and commits.
