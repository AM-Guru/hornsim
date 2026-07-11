# Wave 4 Editor And Import Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Add practical browser editing workflows for multi-piece/branch assembly, design JSON import/export, and improved network visualization.

**Architecture:** Wave 4 keeps the acoustic design graph as the editable source of truth. Import/export is handled by a small IO module, assembly mutations live behind `useHornSim`, and the UI exposes branch creation plus JSON round-tripping without introducing an unbounded freehand CAD surface yet.

**Tech Stack:** React, Vite, TypeScript, Vitest, React Testing Library, Playwright, existing HornSim model/physics/audio modules.

---

## Scope

This wave implements:

- Lossless JSON export/import for `AcousticDesign`.
- Hook actions to add a new outlet branch as a multi-piece structure.
- Assembly controls for adding branches and round-tripping design JSON.
- Network canvas selection/highlighting with clickable segments and node markers.
- Tests and browser smoke coverage for import/export, branch creation, and canvas selection.

This wave does not implement freehand spline drawing, drag handles, CAD constraints, binary file formats, or collaborative editing.

## File Structure

- Create: `src/io/designSerialization.ts` and `src/io/designSerialization.test.ts`.
- Modify: `src/app/useHornSim.ts` and `src/app/useHornSim.test.ts`.
- Create: `src/components/AssemblyTools.tsx`.
- Modify: `src/components/NetworkCanvas.tsx`, `src/components/components.test.tsx`, `src/App.tsx`, `src/styles.css`, and `tests/e2e/smoke.spec.ts`.
- Modify: `plan.md` and this plan file for completion tracking.

## Task 1: Design JSON Serialization

**Files:**
- Create: `src/io/designSerialization.ts`
- Create: `src/io/designSerialization.test.ts`

- [x] **Step 1: Write failing serialization tests**

Create `src/io/designSerialization.test.ts`:

```ts
import { createStraightHornDesign } from "../model/factory";
import { parseDesignJson, serializeDesignJson } from "./designSerialization";

describe("design serialization", () => {
  it("round-trips an acoustic design through formatted JSON", () => {
    const design = createStraightHornDesign();
    const parsed = parseDesignJson(serializeDesignJson(design));

    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.design).toEqual(design);
  });

  it("returns validation errors for malformed JSON", () => {
    const parsed = parseDesignJson("{not json");

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toContain("Invalid JSON");
  });
});
```

- [x] **Step 2: Run serialization tests and verify failure**

Run:

```bash
npm run test -- src/io/designSerialization.test.ts
```

Expected: FAIL because `designSerialization.ts` does not exist.

- [x] **Step 3: Implement serialization helpers**

Create `src/io/designSerialization.ts`:

```ts
import type { AcousticDesign } from "../model/types";
import { validateDesign } from "../model/validation";

export type ParseDesignResult = { ok: true; design: AcousticDesign } | { ok: false; error: string };

export function serializeDesignJson(design: AcousticDesign): string {
  return JSON.stringify(design, null, 2);
}

export function parseDesignJson(json: string): ParseDesignResult {
  try {
    const design = JSON.parse(json) as AcousticDesign;
    const warnings = validateDesign(design);
    if (warnings.length > 0) return { ok: false, error: warnings.join(" ") };
    return { ok: true, design };
  } catch (error) {
    return { ok: false, error: `Invalid JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
}
```

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/io/designSerialization.test.ts
npm run test
npm run build
git add src/io/designSerialization.ts src/io/designSerialization.test.ts
git commit -m "feat: add design JSON serialization"
```

Expected: all tests and build pass, then the serialization commit is created.

## Task 2: Assembly App State

**Files:**
- Modify: `src/app/useHornSim.ts`
- Modify: `src/app/useHornSim.test.ts`

- [x] **Step 1: Write failing app-state tests**

Add tests to `src/app/useHornSim.test.ts`:

```ts
it("adds an outlet branch and selects the new segment", () => {
  const { result } = renderHook(() => useHornSim());

  act(() => result.current.addOutletBranch());

  expect(result.current.design.nodes.filter((node) => node.role === "outlet")).toHaveLength(2);
  expect(result.current.design.segments).toHaveLength(3);
  expect(result.current.selectedSegmentId).toMatch(/^seg-branch-/);
});

it("exports and imports the current design JSON", () => {
  const { result } = renderHook(() => useHornSim());

  act(() => result.current.addOutletBranch());
  const exported = result.current.exportDesignJson();

  act(() => result.current.loadPreset("preset-vuvuzela"));
  act(() => result.current.importDesignJson(exported));

  expect(result.current.design.segments).toHaveLength(3);
  expect(result.current.importError).toBe("");
});
```

- [x] **Step 2: Run hook tests and verify failure**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts
```

Expected: FAIL because `addOutletBranch`, `exportDesignJson`, `importDesignJson`, and `importError` do not exist.

- [x] **Step 3: Implement assembly state helpers**

Modify `useHornSim()` to:

- Import `parseDesignJson` and `serializeDesignJson`.
- Add `importError` state.
- Add `exportDesignJson()`.
- Add `importDesignJson(json: string)`.
- Add `addOutletBranch()` that converts the current outlet into a junction, adds two outlet nodes, replaces the selected terminal segment with a trunk plus two branch segments, and selects the first new branch segment.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts
npm run test
npm run build
git add src/app/useHornSim.ts src/app/useHornSim.test.ts
git commit -m "feat: add assembly and import export state"
```

Expected: all tests and build pass, then the app-state commit is created.

## Task 3: Assembly Tools UI

**Files:**
- Create: `src/components/AssemblyTools.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/styles.css`
- Modify: `tests/e2e/smoke.spec.ts`

- [x] **Step 1: Write failing component and browser tests**

Add component test:

```ts
it("adds a branch and round-trips design JSON from assembly tools", async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByRole("button", { name: "Add outlet branch" }));
  expect(screen.getByRole("button", { name: /^seg-branch-/ })).toBeInTheDocument();

  const json = screen.getByLabelText("Design JSON");
  expect(json).toHaveValue(expect.stringContaining("seg-branch-"));

  await user.click(screen.getByRole("button", { name: "Import JSON" }));
  expect(screen.queryByText(/Invalid JSON/i)).not.toBeInTheDocument();
});
```

Add e2e smoke:

```ts
test("adds a branch and exports design JSON in the browser", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Add outlet branch" }).click();
  await expect(page.getByRole("button", { name: /^seg-branch-/ })).toBeVisible();
  await expect(page.getByLabel("Design JSON")).toContainText("seg-branch-");
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run e2e
```

Expected: FAIL because the assembly tools UI does not exist.

- [x] **Step 3: Implement assembly tools**

Create `AssemblyTools` with:

- `Add outlet branch` button.
- `Design JSON` textarea.
- `Export JSON` button.
- `Import JSON` button.
- Visible import error text when present.

Wire it into the left rail below `ObjectTree`.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run e2e
npm run test
npm run build
git add src/components/AssemblyTools.tsx src/components/components.test.tsx src/App.tsx src/styles.css tests/e2e/smoke.spec.ts
git commit -m "feat: add assembly tools UI"
```

Expected: all tests, build, and browser smoke pass, then the UI commit is created.

## Task 4: Improved Network Visualization

**Files:**
- Modify: `src/components/NetworkCanvas.tsx`
- Modify: `src/components/components.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/styles.css`

- [x] **Step 1: Write failing canvas selection test**

Add component test:

```ts
it("selects segments from the network canvas", async () => {
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByRole("button", { name: "Select segment seg-main" }));

  expect(screen.getByRole("button", { name: "seg-main" })).toHaveAttribute("aria-pressed", "true");
});
```

- [x] **Step 2: Run component tests and verify failure**

Run:

```bash
npm run test -- src/components/components.test.tsx
```

Expected: FAIL because canvas segments are not selectable buttons.

- [x] **Step 3: Implement selectable network canvas**

Modify `NetworkCanvas` to accept `selectedSegmentId` and `onSelectSegment`. Render each segment as an SVG button-like group with `role="button"`, `aria-label="Select segment <id>"`, `tabIndex={0}`, click handling, keyboard Enter/Space handling, selected stroke styling, and node markers.

- [x] **Step 4: Verify and commit**

Run:

```bash
npm run test -- src/components/components.test.tsx
npm run test
npm run build
git add src/components/NetworkCanvas.tsx src/components/components.test.tsx src/App.tsx src/styles.css
git commit -m "feat: improve network canvas selection"
```

Expected: all tests and build pass, then the visualization commit is created.

## Task 5: Wave 4 Tracker Update And Merge

**Files:**
- Modify: `plan.md`
- Modify: `docs/superpowers/plans/2026-07-06-wave-4-editor-io.md`

- [x] **Step 1: Run final verification**

Run:

```bash
npm run verify
```

Expected: all tests, build, and browser smoke pass.

- [x] **Step 2: Update progress tracker**

Modify `plan.md`:

```markdown
**Approximate percent complete:** 55%
```

Check off Wave 4 tasks and add:

```markdown
- Wave 4: `npm run verify` passed after branch assembly tools, design JSON import/export, and selectable network visualization were implemented.
```

Mark every checkbox in this Wave 4 plan as complete.

- [x] **Step 3: Commit tracker and merge**

Run:

```bash
git add plan.md docs/superpowers/plans/2026-07-06-wave-4-editor-io.md
git commit -m "docs: mark wave 4 editor and io complete"
git checkout main
git merge --ff-only wave-4-editor-io
npm run verify
git branch -d wave-4-editor-io
```

Expected: Wave 4 is merged into `main`, final verification passes, and the feature branch is deleted.

## Self-Review

- Spec coverage: this plan covers Wave 4 drawing-tool groundwork through branch assembly, multi-piece graph mutation, import/export, improved visualization, and UI/browser verification. Full freehand CAD drawing is intentionally deferred.
- Placeholder scan: no TBD/TODO/implement-later placeholders remain.
- Type consistency: `serializeDesignJson`, `parseDesignJson`, `addOutletBranch`, `AssemblyTools`, and `NetworkCanvas` props are consistent across tasks.
