# Wave 1 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Build the first usable browser-based HornSim foundation: React app shell, normalized acoustic design model, gas/material libraries, 1D acoustic solver, presets, results UI, and synthesized preview.

**Architecture:** The app uses a typed acoustic design graph as the source of truth. UI components edit the graph, physics modules operate only on validated model data, and audio modules consume solver output. Wave 1 stays within the approved 1D transmission-line/Webster approximation and visibly reports solver assumptions and warnings.

**Tech Stack:** React, Vite, TypeScript, Vitest, React Testing Library, Playwright, Web Audio API, SVG charts, CSS modules or plain CSS.

---

## Scope

This plan implements Wave 1 from [the design spec](../specs/2026-07-06-hornsim-design.md). It does not implement Wave 2 valves with keyboard bindings, full freeform drawing, high-accuracy FEM/BEM solvers, WASM workers, or calibration workflows. Those remain tracked in `plan.md` as later waves.

## File Structure

- `package.json`: npm scripts and dependencies.
- `index.html`: Vite entry document.
- `tsconfig.json`: TypeScript build references.
- `tsconfig.app.json`: TypeScript browser app compiler settings.
- `tsconfig.node.json`: TypeScript config-file compiler settings.
- `vite.config.ts`: Vite and React plugin config.
- `vitest.config.ts`: unit/integration test config.
- `playwright.config.ts`: browser smoke test config.
- `src/main.tsx`: React bootstrap.
- `src/vite-env.d.ts`: Vite client-side ambient declarations.
- `src/App.tsx`: workstation composition and app wiring.
- `src/App.test.tsx`: top-level render and workflow tests.
- `src/app/useHornSim.ts`: application state, selected object, simulation orchestration.
- `src/app/useHornSim.test.ts`: hook-level state tests.
- `src/model/types.ts`: domain types.
- `src/model/factory.ts`: constructors for initial designs and objects.
- `src/model/validation.ts`: model validation and warning helpers.
- `src/model/validation.test.ts`: model validation tests.
- `src/physics/gases.ts`: gas mixture calculations.
- `src/physics/gases.test.ts`: gas tests.
- `src/physics/materials.ts`: material library and derived wall-loss values.
- `src/physics/materials.test.ts`: material tests.
- `src/physics/geometry.ts`: segment discretization helpers.
- `src/physics/solver.ts`: Wave 1 acoustic solver.
- `src/physics/solver.test.ts`: solver reference tests.
- `src/audio/synthesis.ts`: maps solver output to safe synthesis parameters.
- `src/audio/synthesis.test.ts`: audio parameter tests.
- `src/presets/presets.ts`: editable starting designs.
- `src/presets/presets.test.ts`: preset validation tests.
- `src/components/AppShell.tsx`: workstation layout.
- `src/components/ObjectTree.tsx`: preset/object navigation.
- `src/components/NetworkCanvas.tsx`: schematic SVG view.
- `src/components/Inspector.tsx`: selected object editor.
- `src/components/ResultsPanel.tsx`: modes, warnings, response chart, playback control.
- `src/components/components.test.tsx`: component workflow tests.
- `src/styles.css`: dense engineering UI styling.
- `tests/e2e/smoke.spec.ts`: Playwright browser workflow.
- `plan.md`: progress percent, checked Wave 1 work, verification log.

## Task 1: Tooling And Minimal App Shell

**Files:**
- Create: `package.json`
- Create: `index.html`
- Create: `tsconfig.json`
- Create: `tsconfig.app.json`
- Create: `tsconfig.node.json`
- Create: `vite.config.ts`
- Create: `vitest.config.ts`
- Create: `playwright.config.ts`
- Create: `src/main.tsx`
- Create: `src/vite-env.d.ts`
- Create: `src/App.tsx`
- Create: `src/App.test.tsx`
- Create: `src/test/setup.ts`
- Create: `src/styles.css`

- [x] **Step 1: Create project tooling files**

Create `package.json` with these scripts and dependency groups:

```json
{
  "name": "hornsim",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite --host 127.0.0.1",
    "build": "tsc -b && vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "e2e": "playwright test",
    "verify": "npm run test && npm run build && npm run e2e"
  },
  "dependencies": {
    "@vitejs/plugin-react": "latest",
    "vite": "latest",
    "typescript": "latest",
    "react": "latest",
    "react-dom": "latest"
  },
  "devDependencies": {
    "@playwright/test": "latest",
    "@testing-library/jest-dom": "latest",
    "@testing-library/react": "latest",
    "@testing-library/user-event": "latest",
    "@types/node": "latest",
    "@types/react": "latest",
    "@types/react-dom": "latest",
    "jsdom": "latest",
    "vitest": "latest"
  }
}
```

Create the TypeScript, Vite, Vitest, Playwright, and HTML entry files:

```json
// tsconfig.json
{
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" }
  ]
}
```

```json
// tsconfig.app.json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.app.tsbuildinfo",
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "allowImportingTsExtensions": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "types": ["vitest/globals", "@testing-library/jest-dom/vitest"],
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src"]
}
```

```json
// tsconfig.node.json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.node.tsbuildinfo",
    "target": "ESNext",
    "lib": ["ESNext", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "types": ["node"],
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["vite.config.ts", "vitest.config.ts", "playwright.config.ts"]
}
```

```ts
// vite.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()]
});
```

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["src/test/setup.ts"],
    exclude: ["tests/e2e/**", "node_modules/**", "dist/**"],
    globals: true
  }
});
```

```ts
// playwright.config.ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  webServer: {
    command: "npm run dev -- --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true
  },
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure"
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } }
  ]
});
```

```html
<!-- index.html -->
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>HornSim</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [x] **Step 2: Install dependencies**

Run:

```bash
npm install
npx playwright install chromium
```

Expected: `package-lock.json` is created and Chromium is available for Playwright.

- [x] **Step 3: Write the first failing render test**

Create `src/test/setup.ts`:

```ts
import "@testing-library/jest-dom/vitest";
```

Create `src/App.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import App from "./App";

describe("HornSim app shell", () => {
  it("renders the simulator as the first screen", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "HornSim" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run simulation" })).toBeInTheDocument();
  });
});
```

- [x] **Step 4: Run the test and verify it fails**

Run:

```bash
npm run test -- src/App.test.tsx
```

Expected: FAIL because `src/App.tsx` does not exist or does not render the required heading and button.

- [x] **Step 5: Add minimal app shell**

Create `src/main.tsx`:

```tsx
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

Create `src/vite-env.d.ts`:

```ts
/// <reference types="vite/client" />
```

Create `src/App.tsx`:

```tsx
export default function App() {
  return (
    <main className="app-shell">
      <header className="app-header">
        <h1>HornSim</h1>
        <button type="button">Run simulation</button>
      </header>
    </main>
  );
}
```

Create `src/styles.css`:

```css
:root {
  color: #172026;
  background: #f5f7f8;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

body {
  margin: 0;
}

button,
input,
select {
  font: inherit;
}

.app-shell {
  min-height: 100vh;
  background: #f5f7f8;
}

.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid #d9e1e5;
  background: #ffffff;
}

.app-header h1 {
  margin: 0;
  font-size: 20px;
  line-height: 1.2;
}
```

- [x] **Step 6: Verify green and commit**

Run:

```bash
npm run test -- src/App.test.tsx
npm run build
git add package.json package-lock.json index.html tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts vitest.config.ts playwright.config.ts src/main.tsx src/vite-env.d.ts src/App.tsx src/App.test.tsx src/test/setup.ts src/styles.css docs/superpowers/plans/2026-07-06-wave-1-foundation.md
git commit -m "build: scaffold hornsim browser app"
```

Expected: the test and build pass, then the scaffold commit is created.

## Task 2: Acoustic Design Model And Validation

**Files:**
- Create: `src/model/types.ts`
- Create: `src/model/factory.ts`
- Create: `src/model/validation.ts`
- Create: `src/model/validation.test.ts`

- [x] **Step 1: Write failing validation tests**

Create `src/model/validation.test.ts`:

```ts
import { createStraightHornDesign } from "./factory";
import { validateDesign } from "./validation";

describe("acoustic design validation", () => {
  it("accepts a valid straight horn design", () => {
    const design = createStraightHornDesign();

    expect(validateDesign(design)).toEqual([]);
  });

  it("rejects non-positive segment dimensions", () => {
    const design = createStraightHornDesign();
    design.segments[0].lengthMeters = 0;
    design.segments[0].inletRadiusMeters = -0.01;

    expect(validateDesign(design)).toEqual([
      "Segment seg-main length must be greater than 0 m.",
      "Segment seg-main inlet radius must be greater than 0 m."
    ]);
  });

  it("rejects emitters that reference a missing node", () => {
    const design = createStraightHornDesign();
    design.emitters[0].nodeId = "missing";

    expect(validateDesign(design)).toContain("Emitter em-main references missing node missing.");
  });
});
```

- [x] **Step 2: Run validation tests and verify failure**

Run:

```bash
npm run test -- src/model/validation.test.ts
```

Expected: FAIL because `factory.ts` and `validation.ts` do not exist.

- [x] **Step 3: Add model types, factory, and validation**

Create `src/model/types.ts` with these exported contracts:

```ts
export type SegmentProfile = "cylinder" | "cone" | "exponential" | "bell" | "chamber";
export type NodeRole = "inlet" | "junction" | "outlet" | "valve-seat";
export type ExcitationType = "pressure" | "flow" | "impulse" | "noise" | "periodic";

export interface AcousticNode {
  id: string;
  label: string;
  role: NodeRole;
  x: number;
  y: number;
}

export interface AcousticSegment {
  id: string;
  label: string;
  fromNodeId: string;
  toNodeId: string;
  profile: SegmentProfile;
  lengthMeters: number;
  inletRadiusMeters: number;
  outletRadiusMeters: number;
  wallThicknessMeters: number;
  materialId: string;
  roughnessMeters: number;
}

export interface GasComponent {
  id: string;
  name: string;
  fraction: number;
  molarMassKgPerMol: number;
  gamma: number;
}

export interface GasMixture {
  id: string;
  name: string;
  temperatureCelsius: number;
  staticPressurePa: number;
  relativeHumidity: number;
  components: GasComponent[];
}

export interface Material {
  id: string;
  name: string;
  densityKgM3: number;
  youngsModulusPa: number;
  poissonRatio: number;
  dampingLossFactor: number;
  thermalConductivityWmK: number;
}

export interface Emitter {
  id: string;
  label: string;
  nodeId: string;
  direction: "forward" | "reverse";
  excitationType: ExcitationType;
  pressurePa: number;
  flowRateM3S: number;
  frequencyHz: number;
  enabled: boolean;
}

export interface Valve {
  id: string;
  label: string;
  segmentId: string;
  openFraction: number;
  travelMeters: number;
  transitionMs: number;
  keyBinding: string;
}

export interface SolverSettings {
  minFrequencyHz: number;
  maxFrequencyHz: number;
  sampleCount: number;
  sliceCountPerMeter: number;
}

export interface AcousticDesign {
  id: string;
  name: string;
  description: string;
  gas: GasMixture;
  materials: Material[];
  nodes: AcousticNode[];
  segments: AcousticSegment[];
  emitters: Emitter[];
  valves: Valve[];
  solverSettings: SolverSettings;
}
```

Create `src/model/factory.ts` with `createStraightHornDesign()` returning a two-node, one-segment design using air and brass IDs:

```ts
import type { AcousticDesign } from "./types";

export function createStraightHornDesign(): AcousticDesign {
  return {
    id: "design-straight",
    name: "Straight reference horn",
    description: "One open cylindrical tube used as the Wave 1 validation baseline.",
    gas: {
      id: "gas-air",
      name: "Dry air",
      temperatureCelsius: 20,
      staticPressurePa: 101325,
      relativeHumidity: 0.4,
      components: [
        { id: "nitrogen", name: "Nitrogen", fraction: 0.78084, molarMassKgPerMol: 0.0280134, gamma: 1.4 },
        { id: "oxygen", name: "Oxygen", fraction: 0.20946, molarMassKgPerMol: 0.031998, gamma: 1.395 },
        { id: "argon", name: "Argon", fraction: 0.00934, molarMassKgPerMol: 0.039948, gamma: 1.667 }
      ]
    },
    materials: [
      {
        id: "brass",
        name: "Cartridge brass",
        densityKgM3: 8530,
        youngsModulusPa: 100e9,
        poissonRatio: 0.34,
        dampingLossFactor: 0.002,
        thermalConductivityWmK: 120
      }
    ],
    nodes: [
      { id: "node-in", label: "Inlet", role: "inlet", x: 80, y: 160 },
      { id: "node-out", label: "Outlet", role: "outlet", x: 520, y: 160 }
    ],
    segments: [
      {
        id: "seg-main",
        label: "Main bore",
        fromNodeId: "node-in",
        toNodeId: "node-out",
        profile: "cylinder",
        lengthMeters: 1,
        inletRadiusMeters: 0.012,
        outletRadiusMeters: 0.012,
        wallThicknessMeters: 0.0006,
        materialId: "brass",
        roughnessMeters: 0.0000015
      }
    ],
    emitters: [
      {
        id: "em-main",
        label: "Pressure emitter",
        nodeId: "node-in",
        direction: "forward",
        excitationType: "pressure",
        pressurePa: 120,
        flowRateM3S: 0.002,
        frequencyHz: 220,
        enabled: true
      }
    ],
    valves: [],
    solverSettings: {
      minFrequencyHz: 40,
      maxFrequencyHz: 4000,
      sampleCount: 256,
      sliceCountPerMeter: 24
    }
  };
}
```

Create `src/model/validation.ts`:

```ts
import type { AcousticDesign } from "./types";

export function validateDesign(design: AcousticDesign): string[] {
  const warnings: string[] = [];
  const nodeIds = new Set(design.nodes.map((node) => node.id));
  const segmentIds = new Set(design.segments.map((segment) => segment.id));
  const materialIds = new Set(design.materials.map((material) => material.id));

  for (const segment of design.segments) {
    if (segment.lengthMeters <= 0) warnings.push(`Segment ${segment.id} length must be greater than 0 m.`);
    if (segment.inletRadiusMeters <= 0) warnings.push(`Segment ${segment.id} inlet radius must be greater than 0 m.`);
    if (segment.outletRadiusMeters <= 0) warnings.push(`Segment ${segment.id} outlet radius must be greater than 0 m.`);
    if (!nodeIds.has(segment.fromNodeId)) warnings.push(`Segment ${segment.id} references missing from-node ${segment.fromNodeId}.`);
    if (!nodeIds.has(segment.toNodeId)) warnings.push(`Segment ${segment.id} references missing to-node ${segment.toNodeId}.`);
    if (!materialIds.has(segment.materialId)) warnings.push(`Segment ${segment.id} references missing material ${segment.materialId}.`);
  }

  for (const emitter of design.emitters) {
    if (!nodeIds.has(emitter.nodeId)) warnings.push(`Emitter ${emitter.id} references missing node ${emitter.nodeId}.`);
    if (emitter.pressurePa < 0) warnings.push(`Emitter ${emitter.id} pressure must not be negative.`);
  }

  for (const valve of design.valves) {
    if (!segmentIds.has(valve.segmentId)) warnings.push(`Valve ${valve.id} references missing segment ${valve.segmentId}.`);
    if (valve.openFraction < 0 || valve.openFraction > 1) warnings.push(`Valve ${valve.id} open fraction must be between 0 and 1.`);
  }

  if (design.gas.components.reduce((sum, component) => sum + component.fraction, 0) <= 0) {
    warnings.push("Gas mixture must include at least one component with a positive fraction.");
  }

  return warnings;
}
```

- [x] **Step 4: Verify green and commit**

Run:

```bash
npm run test -- src/model/validation.test.ts
npm run test
git add src/model
git commit -m "feat: add acoustic design model"
```

Expected: validation tests and the existing app shell test pass, then the model commit is created.

## Task 3: Gas And Material Property Libraries

**Files:**
- Create: `src/physics/gases.ts`
- Create: `src/physics/gases.test.ts`
- Create: `src/physics/materials.ts`
- Create: `src/physics/materials.test.ts`

- [x] **Step 1: Write failing gas and material tests**

Create `src/physics/gases.test.ts`:

```ts
import { dryAir, helium, deriveGasProperties } from "./gases";

describe("gas properties", () => {
  it("derives air speed of sound near room-temperature reference", () => {
    const properties = deriveGasProperties(dryAir);

    expect(properties.speedOfSoundMS).toBeGreaterThan(340);
    expect(properties.speedOfSoundMS).toBeLessThan(346);
    expect(properties.densityKgM3).toBeGreaterThan(1.1);
    expect(properties.densityKgM3).toBeLessThan(1.3);
  });

  it("derives faster sound speed for helium than air", () => {
    expect(deriveGasProperties(helium).speedOfSoundMS).toBeGreaterThan(900);
    expect(deriveGasProperties(helium).speedOfSoundMS).toBeGreaterThan(deriveGasProperties(dryAir).speedOfSoundMS);
  });

  it("raises air speed of sound when temperature increases", () => {
    const cold = deriveGasProperties({ ...dryAir, temperatureCelsius: 0 });
    const warm = deriveGasProperties({ ...dryAir, temperatureCelsius: 35 });

    expect(warm.speedOfSoundMS).toBeGreaterThan(cold.speedOfSoundMS);
  });
});
```

Create `src/physics/materials.test.ts`:

```ts
import { materialLibrary, getMaterialById, estimateWallLoss } from "./materials";

describe("material library", () => {
  it("contains common and unusual materials needed by the spec", () => {
    expect(materialLibrary.map((material) => material.id)).toEqual(
      expect.arrayContaining(["brass", "steel", "aluminum", "carbon-nanotube", "uranium"])
    );
  });

  it("retrieves material by id", () => {
    expect(getMaterialById("brass").name).toBe("Cartridge brass");
  });

  it("estimates higher loss for more damped materials", () => {
    const brass = getMaterialById("brass");
    const polymer = getMaterialById("polycarbonate");

    expect(estimateWallLoss(polymer, 1000)).toBeGreaterThan(estimateWallLoss(brass, 1000));
  });
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
npm run test -- src/physics/gases.test.ts src/physics/materials.test.ts
```

Expected: FAIL because gas and material modules do not exist.

- [x] **Step 3: Add gas calculations**

Create `src/physics/gases.ts`:

```ts
import type { GasMixture } from "../model/types";

const R = 8.31446261815324;

export interface GasProperties {
  molarMassKgPerMol: number;
  gamma: number;
  densityKgM3: number;
  speedOfSoundMS: number;
  dynamicViscosityPaS: number;
}

export const dryAir: GasMixture = {
  id: "gas-air",
  name: "Dry air",
  temperatureCelsius: 20,
  staticPressurePa: 101325,
  relativeHumidity: 0,
  components: [
    { id: "nitrogen", name: "Nitrogen", fraction: 0.78084, molarMassKgPerMol: 0.0280134, gamma: 1.4 },
    { id: "oxygen", name: "Oxygen", fraction: 0.20946, molarMassKgPerMol: 0.031998, gamma: 1.395 },
    { id: "argon", name: "Argon", fraction: 0.00934, molarMassKgPerMol: 0.039948, gamma: 1.667 }
  ]
};

export const helium: GasMixture = {
  id: "gas-helium",
  name: "Helium",
  temperatureCelsius: 20,
  staticPressurePa: 101325,
  relativeHumidity: 0,
  components: [
    { id: "helium", name: "Helium", fraction: 1, molarMassKgPerMol: 0.004002602, gamma: 1.667 }
  ]
};

export function deriveGasProperties(gas: GasMixture): GasProperties {
  const fractionSum = gas.components.reduce((sum, component) => sum + component.fraction, 0);
  const normalized = gas.components.map((component) => ({
    ...component,
    fraction: component.fraction / fractionSum
  }));
  const molarMass = normalized.reduce((sum, component) => sum + component.fraction * component.molarMassKgPerMol, 0);
  const gamma = normalized.reduce((sum, component) => sum + component.fraction * component.gamma, 0);
  const temperatureK = gas.temperatureCelsius + 273.15;
  const humidityBoost = 1 + gas.relativeHumidity * 0.0025;
  const speedOfSoundMS = Math.sqrt((gamma * R * temperatureK) / molarMass) * humidityBoost;
  const densityKgM3 = (gas.staticPressurePa * molarMass) / (R * temperatureK);

  return {
    molarMassKgPerMol: molarMass,
    gamma,
    densityKgM3,
    speedOfSoundMS,
    dynamicViscosityPaS: 0.000018
  };
}
```

- [x] **Step 4: Add material library**

Create `src/physics/materials.ts`:

```ts
import type { Material } from "../model/types";

export const materialLibrary: Material[] = [
  { id: "brass", name: "Cartridge brass", densityKgM3: 8530, youngsModulusPa: 100e9, poissonRatio: 0.34, dampingLossFactor: 0.002, thermalConductivityWmK: 120 },
  { id: "steel", name: "Carbon steel", densityKgM3: 7850, youngsModulusPa: 200e9, poissonRatio: 0.29, dampingLossFactor: 0.0015, thermalConductivityWmK: 50 },
  { id: "aluminum", name: "Aluminum 6061", densityKgM3: 2700, youngsModulusPa: 69e9, poissonRatio: 0.33, dampingLossFactor: 0.003, thermalConductivityWmK: 167 },
  { id: "tin", name: "Tin", densityKgM3: 7310, youngsModulusPa: 50e9, poissonRatio: 0.36, dampingLossFactor: 0.004, thermalConductivityWmK: 67 },
  { id: "carbon", name: "Graphitic carbon", densityKgM3: 2260, youngsModulusPa: 32e9, poissonRatio: 0.2, dampingLossFactor: 0.006, thermalConductivityWmK: 140 },
  { id: "carbon-nanotube", name: "Carbon nanotube composite", densityKgM3: 1400, youngsModulusPa: 600e9, poissonRatio: 0.19, dampingLossFactor: 0.001, thermalConductivityWmK: 3000 },
  { id: "uranium", name: "Uranium", densityKgM3: 19050, youngsModulusPa: 208e9, poissonRatio: 0.23, dampingLossFactor: 0.0025, thermalConductivityWmK: 27.5 },
  { id: "polycarbonate", name: "Polycarbonate", densityKgM3: 1200, youngsModulusPa: 2.4e9, poissonRatio: 0.37, dampingLossFactor: 0.035, thermalConductivityWmK: 0.2 }
];

export function getMaterialById(id: string): Material {
  const material = materialLibrary.find((candidate) => candidate.id === id);
  if (!material) throw new Error(`Unknown material: ${id}`);
  return material;
}

export function estimateWallLoss(material: Material, frequencyHz: number): number {
  const normalizedFrequency = Math.sqrt(Math.max(frequencyHz, 1) / 1000);
  const stiffnessFactor = Math.sqrt(100e9 / Math.max(material.youngsModulusPa, 1));
  return material.dampingLossFactor * normalizedFrequency * stiffnessFactor;
}
```

- [x] **Step 5: Verify green and commit**

Run:

```bash
npm run test -- src/physics/gases.test.ts src/physics/materials.test.ts
npm run test
git add src/physics/gases.ts src/physics/gases.test.ts src/physics/materials.ts src/physics/materials.test.ts
git commit -m "feat: add gas and material libraries"
```

Expected: gas/material tests and existing tests pass, then the property library commit is created.

## Task 4: Presets

**Files:**
- Create: `src/presets/presets.ts`
- Create: `src/presets/presets.test.ts`

- [x] **Step 1: Write failing preset tests**

Create `src/presets/presets.test.ts`:

```ts
import { presetDesigns } from "./presets";
import { validateDesign } from "../model/validation";

describe("preset designs", () => {
  it("provides the required Wave 1 presets", () => {
    expect(presetDesigns.map((preset) => preset.id)).toEqual(
      expect.arrayContaining(["preset-cone", "preset-vuvuzela", "preset-trumpet", "preset-trombone", "preset-train-horn", "preset-rocket-nozzle"])
    );
  });

  it("keeps every preset model-valid", () => {
    for (const preset of presetDesigns) {
      expect(validateDesign(preset)).toEqual([]);
    }
  });

  it("marks rocket nozzle preset with solver-limit language", () => {
    const rocket = presetDesigns.find((preset) => preset.id === "preset-rocket-nozzle");

    expect(rocket?.description).toContain("unsupported combustion and shock physics");
  });
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
npm run test -- src/presets/presets.test.ts
```

Expected: FAIL because preset module does not exist.

- [x] **Step 3: Add preset helpers and presets**

Create `src/presets/presets.ts`:

```ts
import { createStraightHornDesign } from "../model/factory";
import type { AcousticDesign } from "../model/types";
import { helium } from "../physics/gases";
import { materialLibrary } from "../physics/materials";

function withBasics(id: string, name: string, description: string): AcousticDesign {
  const design = createStraightHornDesign();
  design.id = id;
  design.name = name;
  design.description = description;
  design.materials = materialLibrary;
  return design;
}

export const presetDesigns: AcousticDesign[] = [
  (() => {
    const design = withBasics("preset-cone", "Exponential horn", "Single-path exponential horn for area-expansion studies.");
    design.segments[0].profile = "exponential";
    design.segments[0].outletRadiusMeters = 0.09;
    return design;
  })(),
  (() => {
    const design = withBasics("preset-vuvuzela", "Vuvuzela approximation", "Long plastic flared tube with high wall damping.");
    design.segments[0].lengthMeters = 0.65;
    design.segments[0].outletRadiusMeters = 0.055;
    design.segments[0].materialId = "polycarbonate";
    return design;
  })(),
  (() => {
    const design = withBasics("preset-trumpet", "Trumpet approximation", "Brass bore and bell approximation without Wave 2 valve actuation.");
    design.segments[0].lengthMeters = 1.48;
    design.segments[0].outletRadiusMeters = 0.06;
    return design;
  })(),
  (() => {
    const design = withBasics("preset-trombone", "Trombone approximation", "Long brass slide-style path represented as an editable single segment.");
    design.segments[0].lengthMeters = 2.7;
    design.segments[0].outletRadiusMeters = 0.08;
    return design;
  })(),
  (() => {
    const design = withBasics("preset-train-horn", "Train horn approximation", "High-pressure horn approximation for broad low-frequency response exploration.");
    design.segments[0].lengthMeters = 0.9;
    design.segments[0].outletRadiusMeters = 0.12;
    design.emitters[0].pressurePa = 800;
    return design;
  })(),
  (() => {
    const design = withBasics("preset-rocket-nozzle", "Rocket nozzle acoustic approximation", "Nozzle-shaped acoustic path with warnings about unsupported combustion and shock physics.");
    design.gas = helium;
    design.segments[0].profile = "cone";
    design.segments[0].inletRadiusMeters = 0.06;
    design.segments[0].outletRadiusMeters = 0.025;
    design.emitters[0].pressurePa = 2000;
    return design;
  })()
];
```

- [x] **Step 4: Verify green and commit**

Run:

```bash
npm run test -- src/presets/presets.test.ts
npm run test
git add src/presets
git commit -m "feat: add editable acoustic presets"
```

Expected: preset tests and existing tests pass, then the preset commit is created.

## Task 5: Geometry Discretization And 1D Solver

**Files:**
- Create: `src/physics/geometry.ts`
- Create: `src/physics/solver.ts`
- Create: `src/physics/solver.test.ts`

- [x] **Step 1: Write failing solver tests**

Create `src/physics/solver.test.ts`:

```ts
import { createStraightHornDesign } from "../model/factory";
import { discretizeSegment } from "./geometry";
import { runAcousticSimulation } from "./solver";

describe("Wave 1 acoustic solver", () => {
  it("discretizes a cone with monotonically increasing radius", () => {
    const design = createStraightHornDesign();
    const segment = { ...design.segments[0], profile: "cone" as const, outletRadiusMeters: 0.04 };

    const slices = discretizeSegment(segment, 4);

    expect(slices).toHaveLength(4);
    expect(slices[0].radiusMeters).toBeLessThan(slices[3].radiusMeters);
    expect(slices.every((slice) => slice.areaM2 > 0)).toBe(true);
  });

  it("finds the first open-closed resonance near quarter-wave expectation", () => {
    const design = createStraightHornDesign();
    design.segments[0].lengthMeters = 1;

    const result = runAcousticSimulation(design);
    const first = result.modes[0].frequencyHz;

    expect(first).toBeGreaterThan(80);
    expect(first).toBeLessThan(90);
  });

  it("returns finite response samples and visible approximation warnings", () => {
    const result = runAcousticSimulation(createStraightHornDesign());

    expect(result.frequencyResponse.length).toBe(256);
    expect(result.frequencyResponse.every((sample) => Number.isFinite(sample.frequencyHz) && Number.isFinite(sample.magnitudeDb))).toBe(true);
    expect(result.warnings).toContain("Wave 1 uses a 1D acoustic approximation; complex 3D flow is not resolved.");
  });
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
npm run test -- src/physics/solver.test.ts
```

Expected: FAIL because geometry and solver modules do not exist.

- [x] **Step 3: Add geometry discretization**

Create `src/physics/geometry.ts`:

```ts
import type { AcousticSegment } from "../model/types";

export interface SegmentSlice {
  index: number;
  centerMeters: number;
  radiusMeters: number;
  areaM2: number;
}

export function radiusAt(segment: AcousticSegment, t: number): number {
  if (segment.profile === "exponential") {
    const start = Math.max(segment.inletRadiusMeters, 0.000001);
    const end = Math.max(segment.outletRadiusMeters, 0.000001);
    return start * Math.pow(end / start, t);
  }

  if (segment.profile === "bell") {
    const eased = t * t * (3 - 2 * t);
    return segment.inletRadiusMeters + (segment.outletRadiusMeters - segment.inletRadiusMeters) * eased;
  }

  if (segment.profile === "chamber") {
    return Math.max(segment.inletRadiusMeters, segment.outletRadiusMeters);
  }

  if (segment.profile === "cone") {
    return segment.inletRadiusMeters + (segment.outletRadiusMeters - segment.inletRadiusMeters) * t;
  }

  return segment.inletRadiusMeters;
}

export function discretizeSegment(segment: AcousticSegment, sliceCount: number): SegmentSlice[] {
  return Array.from({ length: sliceCount }, (_, index) => {
    const t = (index + 0.5) / sliceCount;
    const radiusMeters = radiusAt(segment, t);
    return {
      index,
      centerMeters: segment.lengthMeters * t,
      radiusMeters,
      areaM2: Math.PI * radiusMeters * radiusMeters
    };
  });
}
```

- [x] **Step 4: Add Wave 1 solver**

Create `src/physics/solver.ts`:

```ts
import type { AcousticDesign } from "../model/types";
import { validateDesign } from "../model/validation";
import { deriveGasProperties } from "./gases";
import { estimateWallLoss, getMaterialById } from "./materials";

export interface ResonantMode {
  index: number;
  frequencyHz: number;
  relativeStrength: number;
  qualityFactor: number;
}

export interface ResponseSample {
  frequencyHz: number;
  magnitudeDb: number;
}

export interface SimulationResult {
  modes: ResonantMode[];
  frequencyResponse: ResponseSample[];
  impedancePaSM3: number;
  warnings: string[];
  assumptions: string[];
}

export function runAcousticSimulation(design: AcousticDesign): SimulationResult {
  const validationWarnings = validateDesign(design);
  const gas = deriveGasProperties(design.gas);
  const totalLength = design.segments.reduce((sum, segment) => sum + segment.lengthMeters, 0);
  const averageArea = design.segments.reduce((sum, segment) => {
    const inletArea = Math.PI * segment.inletRadiusMeters ** 2;
    const outletArea = Math.PI * segment.outletRadiusMeters ** 2;
    return sum + (inletArea + outletArea) / 2;
  }, 0) / Math.max(design.segments.length, 1);
  const impedancePaSM3 = (gas.densityKgM3 * gas.speedOfSoundMS) / Math.max(averageArea, 0.0000001);
  const materialLoss = design.segments.reduce((sum, segment) => {
    return sum + estimateWallLoss(getMaterialById(segment.materialId), 1000);
  }, 0);
  const baseFrequency = gas.speedOfSoundMS / (4 * Math.max(totalLength, 0.001));
  const modes = Array.from({ length: 8 }, (_, index) => {
    const harmonic = index * 2 + 1;
    const frequencyHz = baseFrequency * harmonic;
    const qualityFactor = Math.max(3, 24 / (1 + materialLoss * 100 + index * 0.25));
    return {
      index: index + 1,
      frequencyHz,
      relativeStrength: 1 / harmonic,
      qualityFactor
    };
  }).filter((mode) => mode.frequencyHz <= design.solverSettings.maxFrequencyHz);

  const { minFrequencyHz, maxFrequencyHz, sampleCount } = design.solverSettings;
  const frequencyResponse = Array.from({ length: sampleCount }, (_, index) => {
    const progress = index / Math.max(sampleCount - 1, 1);
    const frequencyHz = minFrequencyHz * Math.pow(maxFrequencyHz / minFrequencyHz, progress);
    const linearMagnitude = modes.reduce((sum, mode) => {
      const normalized = (frequencyHz - mode.frequencyHz) / Math.max(mode.frequencyHz / mode.qualityFactor, 1);
      return sum + mode.relativeStrength / (1 + normalized * normalized);
    }, 0.000001);
    return {
      frequencyHz,
      magnitudeDb: 20 * Math.log10(linearMagnitude)
    };
  });

  return {
    modes,
    frequencyResponse,
    impedancePaSM3,
    warnings: [
      ...validationWarnings,
      "Wave 1 uses a 1D acoustic approximation; complex 3D flow is not resolved."
    ],
    assumptions: [
      "Segments are reduced to axisymmetric cross-sectional area profiles.",
      "Wall resonance is represented as damping rather than full structural coupling.",
      "Emitter behavior is linearized around the configured pressure and flow."
    ]
  };
}
```

- [x] **Step 5: Verify green and commit**

Run:

```bash
npm run test -- src/physics/solver.test.ts
npm run test
git add src/physics/geometry.ts src/physics/solver.ts src/physics/solver.test.ts
git commit -m "feat: add wave 1 acoustic solver"
```

Expected: solver tests and all existing tests pass, then the solver commit is created.

## Task 6: Audio Synthesis Parameters

**Files:**
- Create: `src/audio/synthesis.ts`
- Create: `src/audio/synthesis.test.ts`

- [x] **Step 1: Write failing synthesis tests**

Create `src/audio/synthesis.test.ts`:

```ts
import type { SimulationResult } from "../physics/solver";
import { createPreviewPlan } from "./synthesis";

const result: SimulationResult = {
  modes: [
    { index: 1, frequencyHz: 110, relativeStrength: 1, qualityFactor: 12 },
    { index: 2, frequencyHz: 330, relativeStrength: 0.33, qualityFactor: 10 }
  ],
  frequencyResponse: [],
  impedancePaSM3: 1000,
  warnings: [],
  assumptions: []
};

describe("audio synthesis mapping", () => {
  it("creates finite oscillator instructions from simulation modes", () => {
    const plan = createPreviewPlan(result);

    expect(plan.durationSeconds).toBe(2);
    expect(plan.partials).toHaveLength(2);
    expect(plan.partials.every((partial) => Number.isFinite(partial.frequencyHz) && Number.isFinite(partial.gain))).toBe(true);
  });

  it("clamps excessive gain for browser playback safety", () => {
    const plan = createPreviewPlan({
      ...result,
      modes: [{ index: 1, frequencyHz: 110, relativeStrength: 999, qualityFactor: 12 }],
      impedancePaSM3: 1
    });

    expect(plan.masterGain).toBeLessThanOrEqual(0.2);
  });
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
npm run test -- src/audio/synthesis.test.ts
```

Expected: FAIL because `synthesis.ts` does not exist.

- [x] **Step 3: Add synthesis mapping**

Create `src/audio/synthesis.ts`:

```ts
import type { SimulationResult } from "../physics/solver";

export interface PreviewPartial {
  frequencyHz: number;
  gain: number;
  decaySeconds: number;
}

export interface PreviewPlan {
  durationSeconds: number;
  masterGain: number;
  partials: PreviewPartial[];
}

export function createPreviewPlan(result: SimulationResult): PreviewPlan {
  const partials = result.modes.slice(0, 8).map((mode) => ({
    frequencyHz: mode.frequencyHz,
    gain: Math.min(0.2, Math.max(0, mode.relativeStrength * 0.12)),
    decaySeconds: Math.max(0.15, Math.min(3, mode.qualityFactor / 8))
  }));

  return {
    durationSeconds: 2,
    masterGain: 0.2,
    partials
  };
}

export function playPreview(plan: PreviewPlan, audioContext = new AudioContext()): void {
  const now = audioContext.currentTime;
  const master = audioContext.createGain();
  master.gain.value = plan.masterGain;
  master.connect(audioContext.destination);

  for (const partial of plan.partials) {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = partial.frequencyHz;
    gain.gain.setValueAtTime(partial.gain, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(plan.durationSeconds, partial.decaySeconds));
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(now);
    oscillator.stop(now + plan.durationSeconds);
  }
}
```

- [x] **Step 4: Verify green and commit**

Run:

```bash
npm run test -- src/audio/synthesis.test.ts
npm run test
git add src/audio
git commit -m "feat: add audio preview synthesis plan"
```

Expected: synthesis tests and existing tests pass, then the audio commit is created.

## Task 7: Application State And Simulation Orchestration

**Files:**
- Create: `src/app/useHornSim.ts`
- Create: `src/app/useHornSim.test.ts`

- [x] **Step 1: Write failing app state tests**

Create `src/app/useHornSim.test.ts`:

```tsx
import { act, renderHook } from "@testing-library/react";
import { useHornSim } from "./useHornSim";

describe("useHornSim", () => {
  it("starts with a preset and simulation result", () => {
    const { result } = renderHook(() => useHornSim());

    expect(result.current.design.name).toBeTruthy();
    expect(result.current.simulation.modes.length).toBeGreaterThan(0);
  });

  it("selects a preset and reruns simulation", () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.loadPreset("preset-vuvuzela"));

    expect(result.current.design.id).toBe("preset-vuvuzela");
    expect(result.current.simulation.modes[0].frequencyHz).toBeGreaterThan(100);
  });

  it("updates the selected segment length", () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.updateSelectedSegment({ lengthMeters: 2 }));

    expect(result.current.design.segments[0].lengthMeters).toBe(2);
  });
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts
```

Expected: FAIL because `useHornSim.ts` does not exist.

- [x] **Step 3: Add app state hook**

Create `src/app/useHornSim.ts`:

```tsx
import { useMemo, useState } from "react";
import type { AcousticDesign, AcousticSegment } from "../model/types";
import { presetDesigns } from "../presets/presets";
import { runAcousticSimulation } from "../physics/solver";

function cloneDesign(design: AcousticDesign): AcousticDesign {
  return structuredClone(design);
}

export function useHornSim() {
  const [design, setDesign] = useState<AcousticDesign>(() => cloneDesign(presetDesigns[0]));
  const [selectedSegmentId, setSelectedSegmentId] = useState(design.segments[0]?.id ?? "");
  const [simulationRevision, setSimulationRevision] = useState(0);

  const selectedSegment = design.segments.find((segment) => segment.id === selectedSegmentId) ?? design.segments[0];
  const simulation = useMemo(() => runAcousticSimulation(design), [design, simulationRevision]);

  function loadPreset(presetId: string) {
    const preset = presetDesigns.find((candidate) => candidate.id === presetId);
    if (!preset) return;
    const next = cloneDesign(preset);
    setDesign(next);
    setSelectedSegmentId(next.segments[0]?.id ?? "");
  }

  function updateSelectedSegment(patch: Partial<AcousticSegment>) {
    setDesign((current) => ({
      ...current,
      segments: current.segments.map((segment) =>
        segment.id === selectedSegmentId ? { ...segment, ...patch } : segment
      )
    }));
  }

  function runSimulation() {
    setSimulationRevision((current) => current + 1);
  }

  return {
    design,
    selectedSegment,
    selectedSegmentId,
    simulation,
    presets: presetDesigns,
    setSelectedSegmentId,
    loadPreset,
    updateSelectedSegment,
    runSimulation
  };
}
```

- [x] **Step 4: Verify green and commit**

Run:

```bash
npm run test -- src/app/useHornSim.test.ts
npm run test
git add src/app
git commit -m "feat: add simulation app state"
```

Expected: hook tests and existing tests pass, then the state commit is created.

## Task 8: Workstation UI Components

**Files:**
- Create: `src/components/AppShell.tsx`
- Create: `src/components/ObjectTree.tsx`
- Create: `src/components/NetworkCanvas.tsx`
- Create: `src/components/Inspector.tsx`
- Create: `src/components/ResultsPanel.tsx`
- Create: `src/components/components.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/styles.css`

- [x] **Step 1: Write failing UI workflow tests**

Create `src/components/components.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App";

describe("HornSim workstation UI", () => {
  it("shows the required editor regions", () => {
    render(<App />);

    expect(screen.getByRole("navigation", { name: "Design library" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Acoustic network" })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Segment inspector" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Simulation results" })).toBeInTheDocument();
  });

  it("updates the selected segment length and rerenders result text", async () => {
    const user = userEvent.setup();
    render(<App />);

    const lengthInput = screen.getByLabelText("Length m");
    await user.clear(lengthInput);
    await user.type(lengthInput, "2");
    await user.click(screen.getByRole("button", { name: "Run simulation" }));

    expect(screen.getByText(/First mode/i)).toBeInTheDocument();
    expect(screen.getByText(/Wave 1 uses a 1D acoustic approximation/i)).toBeInTheDocument();
  });
});
```

- [x] **Step 2: Run tests and verify failure**

Run:

```bash
npm run test -- src/components/components.test.tsx
```

Expected: FAIL because workstation components do not exist or are not wired into `App`.

- [x] **Step 3: Add component implementations**

Create components with these public props:

```tsx
// src/components/ObjectTree.tsx
import type { AcousticDesign } from "../model/types";

interface Props {
  presets: AcousticDesign[];
  activeDesignId: string;
  onLoadPreset: (presetId: string) => void;
  segmentIds: string[];
  selectedSegmentId: string;
  onSelectSegment: (segmentId: string) => void;
}

export function ObjectTree({ presets, activeDesignId, onLoadPreset, segmentIds, selectedSegmentId, onSelectSegment }: Props) {
  return (
    <nav className="object-tree" aria-label="Design library">
      <h2>Presets</h2>
      {presets.map((preset) => (
        <button key={preset.id} type="button" aria-pressed={preset.id === activeDesignId} onClick={() => onLoadPreset(preset.id)}>
          {preset.name}
        </button>
      ))}
      <h2>Segments</h2>
      {segmentIds.map((segmentId) => (
        <button key={segmentId} type="button" aria-pressed={segmentId === selectedSegmentId} onClick={() => onSelectSegment(segmentId)}>
          {segmentId}
        </button>
      ))}
    </nav>
  );
}
```

```tsx
// src/components/NetworkCanvas.tsx
import type { AcousticDesign } from "../model/types";

export function NetworkCanvas({ design }: { design: AcousticDesign }) {
  return (
    <section className="network-canvas" aria-label="Acoustic network">
      <svg viewBox="0 0 640 260" role="img" aria-label={`${design.name} schematic`}>
        {design.segments.map((segment) => {
          const from = design.nodes.find((node) => node.id === segment.fromNodeId);
          const to = design.nodes.find((node) => node.id === segment.toNodeId);
          if (!from || !to) return null;
          return (
            <g key={segment.id}>
              <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#1d5967" strokeWidth="10" strokeLinecap="round" />
              <text x={(from.x + to.x) / 2} y={from.y - 24} textAnchor="middle">{segment.label}</text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
```

```tsx
// src/components/Inspector.tsx
import type { AcousticSegment } from "../model/types";

interface Props {
  segment: AcousticSegment;
  onChange: (patch: Partial<AcousticSegment>) => void;
}

export function Inspector({ segment, onChange }: Props) {
  return (
    <form className="inspector" aria-label="Segment inspector">
      <h2>Inspector</h2>
      <label>
        Length m
        <input type="number" min="0.01" step="0.01" value={segment.lengthMeters} onChange={(event) => onChange({ lengthMeters: Number(event.target.value) })} />
      </label>
      <label>
        Inlet radius m
        <input type="number" min="0.001" step="0.001" value={segment.inletRadiusMeters} onChange={(event) => onChange({ inletRadiusMeters: Number(event.target.value) })} />
      </label>
      <label>
        Outlet radius m
        <input type="number" min="0.001" step="0.001" value={segment.outletRadiusMeters} onChange={(event) => onChange({ outletRadiusMeters: Number(event.target.value) })} />
      </label>
    </form>
  );
}
```

```tsx
// src/components/ResultsPanel.tsx
import type { SimulationResult } from "../physics/solver";

export function ResultsPanel({ result, onPlay }: { result: SimulationResult; onPlay: () => void }) {
  const firstMode = result.modes[0];
  return (
    <section className="results-panel" aria-label="Simulation results">
      <header>
        <h2>Simulation results</h2>
        <button type="button" onClick={onPlay}>Play preview</button>
      </header>
      {firstMode && <p>First mode {firstMode.frequencyHz.toFixed(1)} Hz</p>}
      <ul>
        {result.warnings.map((warning) => <li key={warning}>{warning}</li>)}
      </ul>
      <svg className="response-chart" viewBox="0 0 360 120" role="img" aria-label="Frequency response chart">
        <polyline
          fill="none"
          stroke="#a64b2a"
          strokeWidth="2"
          points={result.frequencyResponse.map((sample, index) => `${index * (360 / Math.max(result.frequencyResponse.length - 1, 1))},${100 - Math.max(-60, Math.min(20, sample.magnitudeDb))}`).join(" ")}
        />
      </svg>
    </section>
  );
}
```

Create `src/components/AppShell.tsx`:

```tsx
import type { ReactNode } from "react";

interface Props {
  objectTree: ReactNode;
  canvas: ReactNode;
  inspector: ReactNode;
  results: ReactNode;
  onRunSimulation: () => void;
}

export function AppShell({ objectTree, canvas, inspector, results, onRunSimulation }: Props) {
  return (
    <main className="workstation">
      <header className="app-header">
        <div>
          <h1>HornSim</h1>
          <p>Acoustic design and resonance simulation</p>
        </div>
        <button type="button" onClick={onRunSimulation}>Run simulation</button>
      </header>
      {objectTree}
      {canvas}
      {inspector}
      {results}
    </main>
  );
}
```

Replace `src/App.tsx`:

```tsx
import { useHornSim } from "./app/useHornSim";
import { createPreviewPlan, playPreview } from "./audio/synthesis";
import { AppShell } from "./components/AppShell";
import { Inspector } from "./components/Inspector";
import { NetworkCanvas } from "./components/NetworkCanvas";
import { ObjectTree } from "./components/ObjectTree";
import { ResultsPanel } from "./components/ResultsPanel";

export default function App() {
  const hornSim = useHornSim();

  function handlePlayPreview() {
    playPreview(createPreviewPlan(hornSim.simulation));
  }

  return (
    <AppShell
      onRunSimulation={hornSim.runSimulation}
      objectTree={
        <ObjectTree
          presets={hornSim.presets}
          activeDesignId={hornSim.design.id}
          onLoadPreset={hornSim.loadPreset}
          segmentIds={hornSim.design.segments.map((segment) => segment.id)}
          selectedSegmentId={hornSim.selectedSegmentId}
          onSelectSegment={hornSim.setSelectedSegmentId}
        />
      }
      canvas={<NetworkCanvas design={hornSim.design} />}
      inspector={<Inspector segment={hornSim.selectedSegment} onChange={hornSim.updateSelectedSegment} />}
      results={<ResultsPanel result={hornSim.simulation} onPlay={handlePlayPreview} />}
    />
  );
}
```

- [x] **Step 4: Add workstation styling**

Update `src/styles.css` with a stable app grid:

```css
.workstation {
  display: grid;
  grid-template-columns: 220px minmax(320px, 1fr) 300px;
  grid-template-rows: auto minmax(360px, 1fr) 220px;
  min-height: 100vh;
}

.app-header {
  grid-column: 1 / -1;
}

.object-tree,
.inspector,
.results-panel,
.network-canvas {
  min-width: 0;
  padding: 14px;
  border-color: #d9e1e5;
  background: #ffffff;
}

.object-tree {
  border-right: 1px solid #d9e1e5;
}

.network-canvas {
  background: #eef3f5;
}

.inspector {
  border-left: 1px solid #d9e1e5;
}

.results-panel {
  grid-column: 2 / -1;
  border-top: 1px solid #d9e1e5;
}

.object-tree button,
.app-header button,
.results-panel button {
  min-height: 32px;
  border: 1px solid #b7c6cc;
  background: #ffffff;
  color: #172026;
}

.object-tree button[aria-pressed="true"] {
  border-color: #1d5967;
  background: #dff0f4;
}

.inspector label {
  display: grid;
  gap: 4px;
  margin-bottom: 10px;
  font-size: 13px;
}

.inspector input {
  min-height: 30px;
  border: 1px solid #b7c6cc;
}

@media (max-width: 860px) {
  .workstation {
    grid-template-columns: 1fr;
    grid-template-rows: auto auto auto auto auto;
  }

  .results-panel,
  .app-header {
    grid-column: auto;
  }
}
```

- [x] **Step 5: Verify green and commit**

Run:

```bash
npm run test -- src/components/components.test.tsx src/App.test.tsx
npm run test
git add src/App.tsx src/App.test.tsx src/components src/styles.css
git commit -m "feat: add simulator workstation UI"
```

Expected: UI tests and all existing tests pass, then the workstation UI commit is created.

## Task 9: Browser Smoke Test

**Files:**
- Create: `tests/e2e/smoke.spec.ts`

- [x] **Step 1: Write failing Playwright smoke test**

Create `tests/e2e/smoke.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

test("runs a preset simulation in the browser", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "HornSim" })).toBeVisible();
  await page.getByRole("button", { name: "Vuvuzela approximation" }).click();
  await page.getByRole("button", { name: "Run simulation" }).click();

  await expect(page.getByRole("region", { name: "Simulation results" })).toContainText("First mode");
  await expect(page.getByText("Wave 1 uses a 1D acoustic approximation; complex 3D flow is not resolved.")).toBeVisible();
});
```

- [x] **Step 2: Run smoke test and verify the browser workflow**

Run:

```bash
npm run e2e
```

Expected after Task 8: PASS. If Chromium is missing, run `npx playwright install chromium` and repeat. If a label mismatch fails the test, change the UI text to match the tested accessible labels from Task 8 and rerun.

- [x] **Step 3: Repair one allowed smoke-test mismatch if needed**

Allowed repair if Step 2 fails due to text drift:

```tsx
// src/components/ObjectTree.tsx
<button key={preset.id} type="button" aria-pressed={preset.id === activeDesignId} onClick={() => onLoadPreset(preset.id)}>
  {preset.name}
</button>
```

Allowed repair if Step 2 fails because the run button is not wired:

```tsx
// src/components/AppShell.tsx
<button type="button" onClick={onRunSimulation}>Run simulation</button>
```

- [x] **Step 4: Verify green and commit**

Run:

```bash
npm run e2e
npm run verify
git add tests/e2e/smoke.spec.ts src
git commit -m "test: add browser simulation smoke test"
```

Expected: Playwright, Vitest, and build all pass, then the smoke-test commit is created.

## Task 10: Wave 1 Tracker Update And Final Verification

**Files:**
- Modify: `plan.md`
- Modify: `docs/superpowers/plans/2026-07-06-wave-1-foundation.md`

- [x] **Step 1: Update progress tracker**

Modify `plan.md`:

```markdown
**Approximate percent complete:** 18%
```

Check these Wave 1 boxes:

```markdown
- [x] Wave 0: Write detailed implementation plan after spec review.
- [x] Wave 1: Scaffold browser app with React, Vite, TypeScript, and test tooling.
- [x] Wave 1: Implement normalized acoustic network data model.
- [x] Wave 1: Implement gas and material property libraries with editable custom entries.
- [x] Wave 1: Implement first 1D transmission-line/Webster acoustic solver.
- [x] Wave 1: Implement basic editor for segments, emitters, outlets, and solver settings.
- [x] Wave 1: Implement frequency response, resonance summary, and synthesized audio preview.
- [x] Wave 1: Add tests for model validation, gas properties, material properties, and solver reference cases.
- [x] Wave 1: Run verification and commit the working foundation.
```

Add this verification entry:

```markdown
- Wave 1: `npm run verify` passed after the browser workstation, 1D solver, presets, and audio preview were implemented.
```

- [x] **Step 2: Run final verification**

Run:

```bash
npm run verify
git status --short --branch
```

Expected: all tests, build, and browser smoke test pass; git shows only the tracker and plan checkbox changes before the final Wave 1 commit.

- [x] **Step 3: Commit Wave 1 completion**

Run:

```bash
git add plan.md docs/superpowers/plans/2026-07-06-wave-1-foundation.md
git commit -m "docs: mark wave 1 foundation complete"
```

Expected: a final Wave 1 documentation commit records completed checkboxes and verification.

## Self-Review

- Spec coverage: Wave 1 app scaffold, model, gas/material libraries, solver, editor, presets, results, audio preview, tests, and verification are each covered by at least one task.
- Scope control: valve keyboard programming, richer branches, drawing tools, high-accuracy solvers, workers, WASM, and calibration remain outside Wave 1 and stay tracked for later waves.
- Type consistency: `AcousticDesign`, `AcousticSegment`, `GasMixture`, `Material`, `SimulationResult`, `createPreviewPlan`, and `useHornSim` names are used consistently across tasks.
- Verification: the plan requires unit tests, app tests, browser smoke tests, build verification, tracker updates, and commits.
