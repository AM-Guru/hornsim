# HornSim Authoring, Sirens, Timeline, And Presets Design

## Purpose

HornSim needs to move from parameter forms toward an instrument workbench: users should be able to draw geometry, assign material and motion behavior to components, preview 3D extrusions, hold airflow continuously, create siren/fan mechanisms, schedule actions on a timeline, and start from common wind-instrument presets. The work is intentionally staged so each wave produces verified browser behavior while preserving the larger scientific scope.

## Current State

The app already has a React/Vite workstation, acoustic network model, material/gas catalogs, 1D acoustic solver, programmable valves, vector surface metadata, worker execution, calibration, presets, and Playwright smoke coverage. Segment vector data currently exists mostly as JSON in the inspector. The audio path has a root-cause defect for held airflow: keydown updates `emitter.airflowPressed`, but sound is only produced by `playPreview(createPreviewPlan(...))`, which creates short decaying oscillators when the Play Preview button is clicked. No sustained audio engine observes held airflow state.

The current solver remains a 1D equivalent acoustic approximation. New 2D/3D authoring and siren controls must expose assumptions clearly and feed procedural preview behavior without claiming validated CFD, FDTD, FEM, turbulence, nonlinear jet, combustion, or full structural coupling.

## Staged Scope

### Wave 7: Authoring Foundation And Sustained Airflow

Wave 7 builds the browser authoring surface that later solver and timeline work depends on.

- Add a curve editor panel where users can click or drag vector control points for the selected segment surface.
- Keep the existing JSON control-point textarea as an advanced edit/debug escape hatch.
- Add parameterized geometry controls for interpolation, wall thickness, extrusion depth, sweep angle, radial segments, axial segments, bevel radius, and curve tension.
- Add a 3D viewer panel that shows a deterministic projected preview of the selected design from vector surfaces and extrusion metadata. This viewer is an interactive browser preview, not a physically solved mesh.
- Keep segment/component selection unified: clicking a segment in the schematic, curve editor, or 3D preview selects the same segment and drives the material inspector.
- Add material assignment from each selectable segment/component.
- Fix sustained airflow by adding an audio engine abstraction that starts sound on airflow keydown or airflow button hold and releases it on keyup/pointer release. The engine uses simulation modes plus emitter pressure/flow settings and editable attack/release curves.
- Add editable airflow envelope pattern points so users can shape easing beyond named presets.

Wave 7 completion evidence:

- Component tests prove control-point editing, geometry parameter updates, material selection, and airflow key labels.
- Hook tests prove selected segment geometry updates and airflow pressed state transitions.
- Audio tests prove sustained plan creation and attack/release envelope mapping.
- Playwright smoke proves drawing/editing points, selecting material, seeing a 3D preview, holding airflow, and releasing airflow.
- `plan.md` records Wave 7 verification and keeps future waves open.

### Wave 8: Timeline, Valves, Fans, Sirens, And Motion

Wave 8 adds time-based control and siren-specific procedural sources.

- Add timeline data types: tracks, clips, keyframes, property targets, easing, duration, loop flag, and playhead.
- Add a timeline editor resembling a compact DAW: tracks for airflow, valves, fan/spinner RPM, listener/source velocity, and material/geometry automation. It must support adding keyframes, selecting them, editing time/value/easing, and previewing the playhead position.
- Extend valves with editable keyboard bindings, motion curves, transition time, keyframe targets, and action buttons that show their bound keys.
- Add fan/spinner/siren components with rotor RPM, spin-up/down curve, port count, slot/blade count, modulation depth, and direction.
- Add procedural siren preview math that maps rotor RPM and port count to modulation/tone frequencies.
- Add Doppler/redshift-style calculations for moving source/listener velocity. The UI must label this as a procedural Doppler approximation for acoustic preview.
- Add default air raid/tornado siren timelines that demonstrate spin-up, sustain, and spin-down.

Wave 8 completion evidence:

- Model tests prove keyframe interpolation, easing, timeline sampling, siren frequency mapping, and Doppler factor calculations.
- Component tests prove the timeline editor can add/edit keyframes and valve/fan controls show key bindings.
- Playwright smoke proves a siren preset can play a timeline preview and update visible timeline state.

### Wave 9: Searchable Real-World Presets And Calibration

Wave 9 broadens starting points, real-world reference presets, and measured-reference workflows.

- Add common wind-instrument presets: trumpet, trombone, tuba, French horn, clarinet, alto saxophone, flute, recorder, organ pipe, whistle, train horn, vuvuzela, air raid siren, and tornado siren.
- Add sourced real-world train horn presets from `docs/research/2026-07-06-real-world-train-horn-presets.md`, including Nathan AirChime K5LA, P5, K3LA/K3H, K5HL, K5LLA, PC-12345/P-12345, Leslie SuperTyfon S5T/RS5T, Leslie S3L/RS3L, Wabco/Westinghouse E2, and Nathan M5.
- Each preset includes geometry defaults, material defaults, gas defaults, emitters, valves or siren components where relevant, and visible assumptions.
- Add preset categories and search/filter support so the left rail remains usable as the library grows.
- Add preset cards with procedural vector silhouettes instead of external photos, plus material composition, wall thickness, dimensions, airflow/pressure defaults, target frequencies, source URLs, and confidence labels.
- Add calibration metadata: measured first mode, optional measured response points, reference atmosphere, reference material, notes, and source label.
- Add a calibration panel that lists preset references and makes the current solver’s calibration factor visible.
- Keep accuracy messaging honest: presets are procedural approximations designed for exploration, not certified instrument models.

Wave 9 completion evidence:

- Preset tests prove all named presets load, validate, and produce simulation modes.
- Component tests prove search, category filtering, vector silhouette rendering, source metadata rendering, and calibration metadata rendering.
- Playwright smoke proves searching for a real-world train horn, loading it, and viewing material/dimension/airflow/frequency/source details.

### Wave 10: Project Files And WAV Export

Wave 10 gives users durable local outputs.

- Add `Save project` and `Open project` controls that download and load `.hornsim.json` files using the existing design serialization format plus version metadata.
- Add project-file validation that rejects incompatible or malformed files with a visible message.
- Add `Export WAV` for procedural previews by rendering the current simulation/timeline into a PCM WAV blob and triggering a local browser download.
- Add optional recording capture for sustained airflow sessions after the deterministic WAV renderer exists.
- Add visible export metadata: sample rate, duration, bit depth, channel count, and solver/timeline assumptions embedded in a sidecar JSON or project metadata.

Wave 10 completion evidence:

- Serialization tests prove saved project files can be loaded later and invalid files are rejected.
- Audio export tests prove valid RIFF/WAVE headers and finite PCM samples.
- Component tests prove Save project, Open project, and Export WAV controls are visible and call the correct browser APIs.
- Playwright smoke proves a project can be downloaded, re-opened, and a WAV export can be triggered.

## Architecture

### Model Additions

The existing `AcousticDesign` remains the top-level document. New fields should be additive and serializable so import/export stays stable.

- `VectorSurface` gains `bevelRadiusMeters`, `curveTension`, and optional `envelopePoints` for radial/profile shaping.
- `Emitter` gains editable `attackEnvelope` and `releaseEnvelope` point arrays in addition to named acceleration/stop curve defaults.
- `Valve` gains a named motion curve and optional motion keyframes.
- `AcousticDesign` gains `components` for non-tube procedural sources such as fans/spinners/sirens.
- `AcousticDesign` gains `timeline` for tracks and keyframes.
- `AcousticDesign` gains `presetMetadata` for category, assumptions, calibration references, and tags.
- Presets gain source metadata for manufacturer, model, family, confidence, source URLs, dimensions, target frequencies, pressure defaults, material composition, and a procedural vector preview definition.

### Authoring UI

The workstation layout remains dense and tool-oriented. The center canvas becomes a tabbed work area with:

- Network view: existing node/segment schematic.
- Curve view: selected segment vector profile editor.
- 3D view: projected extrusion/sweep preview.
- Timeline view: DAW-like tracks and keyframes once Wave 8 lands.

The right inspector keeps solver/environment/segment/emitter/valve controls but adds focused panels instead of burying every property in one form. The left rail adds preset filtering after Wave 9.

Preset search becomes a first-class browser panel rather than a long button stack. Each preset result includes a small procedural vector silhouette, tags, source confidence, and key parameters so train-horn references can be compared without loading each preset.

### Audio Runtime

Short preview playback and sustained airflow playback become separate functions.

- `createPreviewPlan(result)` remains for one-shot previews.
- `createSustainedAirflowPlan(result, design)` creates oscillator partials plus attack/release envelopes.
- `AirflowAudioEngine` owns a single `AudioContext`, tracks active emitter voices by key, starts voices on press, and schedules release ramps on release.
- React owns intent/state; the engine owns Web Audio nodes. Tests use a fake audio context.

### Timeline Runtime

Timeline sampling is pure TypeScript. A function samples the timeline at a given time and returns property values for emitters, valves, fan RPM, and Doppler velocity. The browser UI uses this for preview, while solver integration remains explicit and incremental.

### File And WAV Export Runtime

Project files use JSON with a schema/version wrapper around `AcousticDesign`. WAV export uses deterministic offline sample generation from simulation modes, sustained airflow envelopes, siren/timeline controls, and current gas/material assumptions. Browser recording of live sessions is secondary to deterministic WAV render because deterministic export is easier to test and reproduce.

### Siren And Doppler Runtime

Fan/spinner/siren preview functions are pure calculations:

- Rotor frequency in Hz is `rpm / 60`.
- Port/slot tone frequency is `rotorHz * portCount`.
- Modulation frequency can use blade or slot count.
- Doppler factor uses a clamped acoustic approximation based on source/listener velocity relative to gas speed of sound.

These values can drive audio preview and result summaries without claiming full CFD or mechanical simulation.

## Data Flow

1. User selects a preset or component.
2. Left rail/canvas/curve editor/3D preview all use the same selected segment or component id.
3. Inspector updates the `AcousticDesign` document through existing hook methods plus new geometry/timeline/component methods.
4. Running simulation still calls the 1D acoustic solver and shows projection assumptions for 2D/3D and siren/fan approximations.
5. Holding airflow starts the sustained audio engine immediately using the latest simulation result and design settings.
6. Timeline playback samples procedural values and updates preview state; solver recalculation remains an explicit Run Simulation action.

## Error Handling

- Invalid control-point edits are ignored with visible validation text instead of corrupting the design.
- Geometry numeric fields clamp to safe minimums in UI handlers and validation.
- Audio engine failures are contained: unavailable Web Audio or blocked autoplay shows an error message and leaves design state intact.
- Timeline keyframes with non-finite time/value are rejected by validation.
- Presets include assumption text so unsupported physics are visible in results.
- Project-file import failures show a visible validation error and never replace the current design.
- WAV export failures show a visible error and never mutate project state.

## Testing Strategy

- Pure model/math modules get Vitest coverage first.
- React components use Testing Library to verify visible controls and state changes.
- Audio runtime tests use a fake Web Audio surface so continuous airflow behavior is testable without real browser audio.
- Playwright covers one realistic workflow per wave.
- Rendered QA uses the in-app Browser when available; otherwise Playwright fallback records the reason in `plan.md`.
- Real-world preset tests must verify source metadata is visible and approximate values are labeled as editable assumptions where primary measurements are missing.

## Non-Goals For These Waves

- Validated 2D FDTD or 3D FEM/BEM acoustic solve.
- CFD, turbulent jets, combustion, shocks, or nonlinear brass/reed/lip physics.
- Accurate structural finite-element resonance for arbitrary materials.
- Import/export of STL, OBJ, STEP, DXF, or external CAD formats.
- Full multitrack audio editing with waveform clips.

These are appropriate future solver/CAD/audio-engine waves after the authoring, timeline, and preset foundations are in place.
