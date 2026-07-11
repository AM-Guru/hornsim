# HornSim Design Spec

## Purpose

HornSim is a browser-based engineering tool for designing and evaluating horn-like acoustic systems. Users define physical structure, gas contents, material properties, airflow sources, valves, branches, and multi-piece assemblies, then compute how the system is expected to resonate and sound. The app is designed to grow from a credible 1D acoustic foundation into richer multiphysics simulation waves.

## Approved Direction

The approved first build is a browser-first engineering simulator. The app will use a typed acoustic network model as the source of truth. The editor edits the model, the physics engine reads the model, and the audio renderer consumes solver output. This avoids coupling visual drawing choices to simulation behavior and allows the solver to improve across later waves without replacing the entire UI.

The first solver will be a documented approximation, not a claim of validated arbitrary 3D finite-element accuracy. Wave 1 will implement a 1D acoustic transmission-line/Webster horn approximation that can model cylinders, cones, bells, area changes, gas sound speed, humidity influence, wall losses, idealized branches, and idealized valve states. Later waves add richer structural resonance, nonlinear flow, turbulence/nozzle behavior, finite-difference or finite-element style solvers, and calibration workflows.

## Users And Workflows

Primary users are experimenters, acoustic designers, instrument builders, educators, and technically curious users who want to compare horn shapes and materials. They should be able to start from a preset, edit physical dimensions and properties, run a simulation, inspect resonances and response curves, and play a synthesized sound preview.

Wave 1 workflow:

1. Select a preset or start from a blank single-path design.
2. Add or edit acoustic segments such as cylinders, cones, bells, chambers, emitters, and outlets.
3. Assign gas and material properties from built-in libraries or custom numeric values.
4. Set emitter pressure, flow, and excitation characteristics.
5. Run the 1D solver.
6. Inspect resonant modes, impedance, frequency response, warnings, and assumptions.
7. Play a synthesized preview based on solver output.

Wave 2 and later workflows add keyboard-programmable valves, branch editing, richer drawing, multi-piece assemblies, import/export, and higher-accuracy solver paths.

## Core Architecture

The app will be organized around small, independently testable modules:

- `model`: normalized horn graph, dimensions, topology, materials, gases, emitters, outlets, valves, and solver settings.
- `physics`: gas properties, material properties, acoustic impedance, resonant modes, frequency response, losses, and solver warnings.
- `audio`: Web Audio synthesis driven by resonant modes and frequency response.
- `editor`: browser UI for editing the acoustic network and displaying simulation results.
- `presets`: known starting designs such as trumpet, trombone, vuvuzela, train horn, simple rocket nozzle, and generic branching horn.
- `validation`: tests and reference cases that document approximation limits.

The model is the stable contract between layers. UI components may render the design as a schematic, form, table, or canvas, but solver code must operate on validated model objects rather than DOM or visual state.

## Data Model

The design will be represented as an acoustic graph:

- `AcousticDesign`: metadata, global environment, graph nodes, graph edges, materials, gases, valves, emitters, outlets, and solver settings.
- `AcousticNode`: connection point with a position for editor display and a role such as junction, inlet, outlet, or valve seat.
- `AcousticSegment`: physical section between nodes with length, inlet radius, outlet radius, profile type, wall material, wall thickness, roughness, and optional chamber parameters.
- `Emitter`: source of airflow or pressure with pressure, flow rate, excitation type, direction, waveform/noise model, and enabled state.
- `Valve`: controllable restriction with travel distance, transition time, open fraction, keyboard binding, and area curve.
- `GasMixture`: gas components, temperature, pressure, humidity, molar mass, gamma, density, viscosity, and derived speed of sound.
- `Material`: density, Young's modulus, Poisson ratio, damping/loss factor, thermal conductivity, and notes for hazardous or unusual materials.

The app will allow any periodic-table-derived element or custom material as an entry, but simulation quality depends on available numeric properties. For Wave 1, custom material entries must provide the properties needed by the active solver. Later waves can add compound builders, element lookups, and richer solid models.

## Simulation Model

Wave 1 uses a 1D acoustic transmission-line/Webster horn approximation:

- Segment profiles are discretized into slices with cross-sectional area, equivalent radius, and local wave impedance.
- Gas properties determine speed of sound, density, and impedance.
- Geometry determines reflection points, impedance transitions, resonant modes, and approximate frequency response.
- Wall material affects damping through parameterized loss terms rather than full structural finite element coupling.
- Branches are modeled as acoustic network junctions with pressure continuity and volume velocity splitting in the approximation layer.
- Valves are restrictions that alter effective area over time or state.
- Emitters excite the network using pressure, flow, impulse, noise, or periodic excitation models.

The solver output will include resonant frequencies, relative modal strength, frequency response samples, impedance estimates, stability/validity warnings, and summary assumptions. The UI must show these warnings visibly whenever the requested design exceeds the active solver's assumptions.

## Accuracy Boundaries

Wave 1 is intended for comparative design exploration and educational insight. It is not a replacement for laboratory measurement, certified engineering analysis, or full multiphysics simulation.

Known Wave 1 limits:

- Complex 3D geometry is reduced to 1D cross-sectional profiles.
- Strong shocks, turbulence, combustion, choked flow, and rocket plume chemistry are not physically resolved.
- Structural resonance is approximated as wall loss and coupling coefficients.
- Valve and branch behavior is idealized.
- Radiation loading and mouthpiece/embouchure models are simplified.
- Hazardous materials such as uranium can be represented numerically, but the app does not provide safety advice or material handling guidance.

Later waves can add optional finite-difference, finite-element, or boundary-element solvers, likely using Web Workers and possibly WASM for compute-heavy paths.

## Browser App Experience

The first screen should be the usable simulator, not a marketing page. The app should feel like an engineering workstation:

- Left rail: project/preset selection and object tree.
- Center: schematic or canvas view of the acoustic network.
- Right inspector: selected object dimensions, material, gas, emitter, valve, and solver properties.
- Bottom or side results area: frequency response, resonant modes, warnings, and playback controls.
- Toolbar: add segment, add emitter, add valve, add outlet, run simulation, play preview, import/export in later waves.

Controls should be dense but legible, with stable dimensions and no decorative card-heavy layout. The UI should prioritize repeated editing, scanning, comparison, and quick simulation iteration.

## Presets

Initial presets should be simplified, documented starting points rather than exact manufacturer replicas:

- Straight cone or exponential horn.
- Vuvuzela-style flared tube.
- Trumpet-style valve-capable brass horn approximation.
- Trombone-style slide-capable brass horn approximation.
- Train horn multi-bell approximation.
- Rocket nozzle acoustic approximation with clear warnings about unsupported combustion and shock physics.

Each preset must include geometry, gas, material, emitter, outlet, and solver settings. Presets should be editable after loading.

## Testing And Verification

Each implementation wave must include verification before commit. For Wave 1 and later, verification should include:

- Unit tests for model validation and property calculations.
- Solver tests against simple analytical expectations such as quarter-wave and half-wave resonances.
- UI smoke tests for loading the app, editing a preset, running simulation, and seeing updated results.
- Audio-path tests for producing bounded, finite synthesis parameters.
- Manual browser verification for desktop and mobile-sized layouts when UI changes are introduced.

The top-level `plan.md` must be updated each wave with percent complete, checked-off tasks, and a short verification log entry.

## Implementation Waves

Wave 0 establishes the repo, design spec, and progress tracker.

Wave 1 delivers the first usable foundation: app scaffold, model, property libraries, first acoustic solver, basic editor, results display, synthesized preview, tests, and a commit.

Wave 2 adds valves, keyboard bindings, branch networks, richer presets, and verification.

Wave 3 adds richer material resonance, humidity and gas mixture controls, density and elasticity tuning, and more validation.

Wave 4 adds drawing tools, multi-piece structures, import/export, and improved visualization.

Wave 5 adds higher-accuracy solver options, Web Worker or WASM compute paths, calibration data flows, and performance tuning.

## Repository Practices

The project will use local git from the start. Each wave must end with:

1. Updated `plan.md` percent complete and checklist.
2. Passing relevant verification commands.
3. A git commit with a concise message.
4. A short summary of what changed and what remains.

Implementation work should follow test-first development for behavior-bearing code. UI-only layout work should still include practical smoke tests and browser verification.

