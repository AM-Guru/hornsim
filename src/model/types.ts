export type SegmentProfile = "cylinder" | "cone" | "exponential" | "bell" | "chamber";
// "cap" is a closed (stopped) end: a dead-end wall rather than an open mouth.
export type NodeRole = "inlet" | "junction" | "outlet" | "valve-seat" | "cap";
export type ExcitationType = "pressure" | "flow" | "impulse" | "noise" | "periodic";
export type SolverAccuracyMode = "fast" | "balanced" | "high";
export type SolverExecutionMode = "direct" | "worker";
export type SolverBackend = "webster-1d" | "fdtd-2d-hybrid" | "mesh-3d-fem";
export type MaterialCategory = "element" | "alloy" | "metal" | "polymer" | "rubber" | "plastic" | "composite" | "glass" | "crystal" | "ceramic" | "mixture";
export type ControlCurve = "linear" | "ease-in" | "ease-out" | "ease-in-out" | "quick-start" | "soft-stop";
export type SurfaceFinish = "polished" | "smooth" | "machined" | "brushed" | "matte" | "cast" | "rough";
export type SimulationDimensionality = "one-d" | "two-d-axisymmetric" | "three-d";
export type PresetCategory = "generic" | "train-horn" | "wind-instrument" | "siren" | "steam-horn" | "nozzle";
export type SourceConfidence = "sourced" | "engineering-estimate" | "approximation";
export type TimelineTargetType =
  | "emitter-pressure"
  | "emitter-flow"
  | "valve-open"
  | "siren-rpm"
  | "part-rate"
  | "doppler-source-velocity"
  | "doppler-observer-velocity";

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
  surfaceFinish: SurfaceFinish;
  surface: VectorSurface;
  grime?: GrimeSettings;
  // Side holes drilled through the wall (woodwind finger holes, vents).
  toneHoles?: ToneHole[];
  // 0 = a thin unflanged pipe end, 1 = mouth set in a large baffle/flange.
  // Only used when this segment ends at an outlet. Defaults to 0.
  mouthFlange?: number;
}

// A side hole through the bore wall. Open, it vents the air column at that
// point and shortens the sounding length; closed, it is a small dead volume.
// A bound key toggles it from its rest state while held (a finger or a pad).
export interface ToneHole {
  id: string;
  label: string;
  // Distance from the host segment's inlet to the hole centerline.
  positionMeters: number;
  radiusMeters: number;
  // Wall/chimney height the hole passes through.
  chimneyMeters: number;
  // Rest state: true = open until its key closes it (a finger hole).
  open: boolean;
  keyBinding: string;
  pressed: boolean;
}

export interface PresetFrequencyEstimate {
  label: string;
  note?: string;
  frequencyHz: number;
}

export interface PresetDimensions {
  overallLengthMeters?: number;
  bellDiameterMeters?: number;
  bellLengthsMeters?: number[];
  manifoldLengthMeters?: number;
}

export interface PresetAirflow {
  pressurePa: number;
  flowRateM3S: number;
}

export interface PresetMetadata {
  category: PresetCategory;
  manufacturer?: string;
  model?: string;
  sourceConfidence: SourceConfidence;
  sourceUrls: string[];
  vectorSilhouettePath: string;
  materialComposition: string;
  wallThicknessMeters: number;
  dimensions: PresetDimensions;
  airflow: PresetAirflow;
  frequencyEstimates: PresetFrequencyEstimate[];
  calibrationNotes: string[];
}

export interface VectorSurface {
  dimensionality: SimulationDimensionality;
  interpolation: "linear" | "quadratic" | "cubic-bezier" | "catmull-rom";
  controlPoints: VectorControlPoint[];
  radialSegments: number;
  axialSegments: number;
  sweepAngleDegrees: number;
  extrusionDepthMeters: number;
  bevelRadiusMeters: number;
  curveTension: number;
}

export interface VectorControlPoint {
  xMeters: number;
  yMeters: number;
  zMeters: number;
  radiusMeters: number;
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
  category: MaterialCategory;
  densityKgM3: number;
  youngsModulusPa: number;
  poissonRatio: number;
  dampingLossFactor: number;
  thermalConductivityWmK: number;
  components?: MaterialComponent[];
}

export interface MaterialComponent {
  materialId: string;
  fraction: number;
}

export interface EnvelopePoint {
  timeMs: number;
  value: number;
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
  continuous: boolean;
  airflowKeyBinding: string;
  airflowPressed: boolean;
  accelerationCurve: ControlCurve;
  stopCurve: ControlCurve;
  accelerationMs: number;
  stopMs: number;
  attackEnvelope: EnvelopePoint[];
  releaseEnvelope: EnvelopePoint[];
}

export type ValveAreaCurve = "linear" | "equal-percentage" | "quick-opening";

// Real components collect contamination — dust in the bore, oil films on
// valves, corrosion pits, condensed moisture. Grime adds wall loss, damps the
// ring, and puts breath/crackle noise into the voice so the sound stops being
// a mathematically ideal resonator.
export type GrimeCharacter = "dust" | "oily" | "corrosion" | "moisture";

export interface GrimeSettings {
  amount: number; // 0 = factory-clean, 1 = heavily fouled
  character: GrimeCharacter;
}

// A valve is rarely one material: a metal body rides in a bore with an
// elastomer gasket (and sometimes a spring or cap) that decides how well it
// seals. Layers with a rubber/polymer seal close tight; metal-on-metal leaks.
export type ValveComponentRole = "body" | "seal" | "spring" | "cap";

// What the valve does to the air column. A throttle gates flow through its
// host segment (train-horn style). A bypass valve is the brass-instrument
// mechanism: at rest air passes straight through the valve ports, and pressing
// it reroutes the column through an extra loop of tubing (the valve slide),
// lengthening the instrument and lowering every resonance. Piston and rotary
// bypass valves share the acoustics; they differ in structure and feel.
export type ValveKind = "throttle" | "piston-bypass" | "rotary-bypass";

// Geometry of a bypass valve: where it sits in its host segment, the bore of
// the ports drilled through the piston/rotor, the casing it rides in, and the
// slide loop it splices into the air column when engaged.
export interface ValveBypass {
  // Distance from the host segment's inlet to the valve centerline.
  positionMeters: number;
  // Extra tubing length spliced in at full engagement (the valve slide loop).
  loopLengthMeters: number;
  // Bore radius of the slide loop tubing.
  loopRadiusMeters: number;
  // Radius of the ports drilled through the piston/rotor (the constriction the
  // air always crosses, engaged or not).
  portRadiusMeters: number;
  // Outer radius of the valve casing the piston/rotor rides in (structure).
  casingRadiusMeters: number;
  // Slide loop tubing material; defaults to the host segment's material.
  loopMaterialId?: string;
}

export interface ValveComponentLayer {
  id: string;
  role: ValveComponentRole;
  materialId: string;
  thicknessMeters: number;
}

export interface Valve {
  id: string;
  label: string;
  segmentId: string;
  // For a throttle valve: how open the gate is. For a bypass valve: how far
  // the piston/rotor has rotated the slide loop into the air column
  // (0 = straight through, 1 = fully rerouted through the loop).
  openFraction: number;
  travelMeters: number;
  transitionMs: number;
  keyBinding: string;
  areaCurve: ValveAreaCurve;
  pressed: boolean;
  // How far a key press drives the valve, as a fraction of full travel.
  pressTravelFraction?: number;
  // Defaults to "throttle" for designs authored before bypass valves existed.
  kind?: ValveKind;
  // Required geometry for piston/rotary bypass valves.
  bypass?: ValveBypass;
  components?: ValveComponentLayer[];
  // How precisely the seat/seal is fitted: 0 = sloppy (full leak for its
  // construction), 1 = lapped-in tight. Defaults to 0.85.
  sealFit?: number;
  grime?: GrimeSettings;
}

// The player's lips. When enabled, the voice locks onto one solved bore
// resonance (like a brass player's embouchure selecting a partial) and plays
// a periodic tone there instead of ringing every mode at once — this is what
// makes a valved instrument playable: valve combination picks the tube length,
// lip tension picks which resonance of that tube sounds.
export interface EmbouchureSettings {
  enabled: boolean;
  // 0-based index into the solved mode list (0 = pedal/fundamental).
  partialIndex: number;
}

// Moving and flow-shaping parts mounted in a segment. Rotary parts (fan,
// turbine) chop the airstream into a pass tone; reciprocating parts (piston,
// compression chamber) pump the flow at a cycle rate; a loose ball circulating
// in a whistle chamber warbles the tone; a deflector is a solid baffle that
// blocks part of the path; a cavity is a Helmholtz side resonator.
export type MechanicalPartKind =
  | "fan"
  | "turbine"
  | "piston"
  | "compression-chamber"
  | "ball-whistle"
  | "deflector"
  | "cavity";

export interface MechanicalPart {
  id: string;
  label: string;
  kind: MechanicalPartKind;
  segmentId: string;
  enabled: boolean;
  materialId: string;
  // rotary drive
  bladeCount: number;
  rpm: number;
  // reciprocating drive
  strokeMeters: number;
  cycleRateHz: number;
  // ball whistle
  ballDiameterMeters: number;
  chamberDiameterMeters: number;
  // deflector
  blockedFraction: number;
  // cavity (Helmholtz)
  cavityVolumeM3: number;
  neckRadiusMeters: number;
  neckLengthMeters: number;
  // interaction & motion mapping
  keyBinding: string;
  pressed: boolean;
  accelerationMs: number;
  stopMs: number;
  motionCurve: ControlCurve;
  grime?: GrimeSettings;
}

// ---------------------------------------------------------------------------
// Sound generators: the physical mechanism that turns steady supply air (or
// electrical/mechanical drive) into an oscillating flow at the throat of a
// bore. The time-domain engine couples each generator to the reflection
// function of the bore it is mounted on, so the emitted pitch and timbre are
// decided by the physics, not by a table of target notes.
export type SoundGeneratorKind =
  | "diaphragm" // air-horn diaphragm valve (train, truck, ship horns)
  | "lip-reed" // a player's lips (brass, vuvuzela, bugle)
  | "cane-reed" // inward-beating reed (clarinet, saxophone, reed horns)
  | "air-jet" // jet across an edge (flute, flue pipe, steam and pea whistles)
  | "siren-chopper" // rotor ports chopping a blower stream
  | "electro-driver" // compression driver fed by a tone generator
  | "klaxon" // motor-driven toothed wheel rasping a diaphragm
  | "turbulent-jet"; // steady blast: broadband jet/nozzle noise only

export interface DiaphragmParams {
  radiusMeters: number;
  thicknessMeters: number;
  materialId: string;
  // Radius of the throat nozzle the diaphragm seats against.
  nozzleRadiusMeters: number;
  // How far the diaphragm is pressed into its seat at rest (preload).
  preloadMeters: number;
  // Match the diaphragm resonance to the bore the way a horn maker pairs a
  // diaphragm with its bell: resonance = tuneRatio x first bore resonance.
  autoTune: boolean;
  tuneRatio: number;
}

export interface LipParams {
  // Lip resonance used when the embouchure is not locked to a bore partial.
  frequencyHz: number;
  // Lip resonance as a fraction of the targeted bore resonance when the
  // embouchure lock is on (outward-striking lips buzz a little below pitch).
  tensionRatio: number;
  restOpeningMeters: number;
  widthMeters: number;
  quality: number;
}

export interface ReedParams {
  resonanceHz: number;
  // Blowing pressure that just holds the reed shut against the lay.
  closingPressurePa: number;
  restOpeningMeters: number;
  widthMeters: number;
  quality: number;
}

export interface JetParams {
  // Height of the flue slit the jet emerges from.
  flueHeightMeters: number;
  // Width of the mouth (for an annular steam-whistle slot, its circumference).
  mouthWidthMeters: number;
  // Flue-to-edge distance (the "cut-up").
  cutUpMeters: number;
  // Cut the mouth automatically so the pipe's lowest mode speaks at the
  // current blowing pressure (cutUpMeters is then ignored).
  autoVoice?: boolean;
}

export interface ChopperParams {
  rotorRadiusMeters: number;
  // Total stator port area uncovered when the ports line up (per rotor row).
  portAreaM2: number;
  // Angular fraction of each port pitch that is open, rotor and stator.
  rotorDuty: number;
  statorDuty: number;
  // True when the rotor is its own centrifugal blower (most sirens); false
  // when a separate blower holds the supply pressure (Thunderbolt-style).
  selfBlowing: boolean;
  leakFraction: number;
}

export type ToneProgram = "steady" | "two-tone" | "wail" | "yelp" | "hi-lo" | "pulse" | "phaser";

export interface DriverParams {
  program: ToneProgram;
  lowFrequencyHz: number;
  highFrequencyHz: number;
  // Sweeps/alternations per second for wail, yelp, hi-lo, pulse, phaser.
  cycleRateHz: number;
  waveform: "sine" | "square";
  amplifierVolts: number;
  movingMassKg: number;
  resonanceHz: number;
  forceFactorTm: number;
  coilResistanceOhms: number;
  diaphragmRadiusMeters: number;
}

export interface KlaxonParams {
  teeth: number;
  rpm: number;
  toothHeightMeters: number;
  diaphragmRadiusMeters: number;
  diaphragmThicknessMeters: number;
  materialId: string;
  spinUpMs: number;
  spinDownMs: number;
}

export interface TurbulentJetParams {
  orificeRadiusMeters: number;
}

export interface SoundGenerator {
  id: string;
  label: string;
  kind: SoundGeneratorKind;
  enabled: boolean;
  // Mounted at the inlet of this segment; it excites everything downstream.
  segmentId: string;
  // Air supply that gates it. Defaults to the first enabled emitter.
  emitterId?: string;
  // Gauge pressure of the supply at the generator (blowing pressure).
  supplyPressurePa: number;
  // Turbulence noise riding on the flow, 0 = ideal laminar, 1 = typical.
  flowNoise: number;
  diaphragm?: DiaphragmParams;
  lips?: LipParams;
  reed?: ReedParams;
  jet?: JetParams;
  chopper?: ChopperParams;
  driver?: DriverParams;
  klaxon?: KlaxonParams;
  turbulentJet?: TurbulentJetParams;
}

export type SynthesisEngine = "physical" | "modal";

export interface SynthesisSettings {
  // "physical" runs the time-domain engine; "modal" keeps the earlier
  // additive voice built from solved resonances and documented preset tones.
  engine: SynthesisEngine;
}

export interface TimelineKeyframe {
  id: string;
  timeSeconds: number;
  value: number;
  curve: ControlCurve;
}

export interface TimelineTrack {
  id: string;
  label: string;
  enabled: boolean;
  targetType: TimelineTargetType;
  targetId: string;
  keyframes: TimelineKeyframe[];
}

export interface SirenRotor {
  id: string;
  label: string;
  segmentId: string;
  enabled: boolean;
  ports: number;
  blades: number;
  rpm: number;
  keyBinding: string;
  pressed: boolean;
  accelerationMs: number;
  stopMs: number;
  motionCurve: ControlCurve;
}

export interface DopplerSettings {
  enabled: boolean;
  referenceFrequencyHz: number;
  sourceVelocityMS: number;
  observerVelocityMS: number;
}

export interface Timeline {
  durationSeconds: number;
  currentTimeSeconds: number;
  loop: boolean;
  tracks: TimelineTrack[];
  sirenRotors: SirenRotor[];
  doppler: DopplerSettings;
}

export interface DopplerPreview {
  referenceFrequencyHz: number;
  shiftedFrequencyHz: number;
  ratio: number;
  cents: number;
  sourceVelocityMS: number;
  observerVelocityMS: number;
  speedOfSoundMS: number;
}

export interface TimelineEvaluation {
  timeSeconds: number;
  trackValues: Record<string, number>;
  emitterPressureScales: Record<string, number>;
  emitterFlowScales: Record<string, number>;
  valveOpenFractions: Record<string, number>;
  sirenRotorFrequenciesHz: Record<string, number>;
  mechanicalPartRatesHz: Record<string, number>;
  doppler: DopplerPreview;
}

export interface SolverCalibration {
  enabled: boolean;
  measuredFirstModeHz: number;
  datasetId?: string;
  datasetBlend?: number;
}

export interface SolverSettings {
  backend: SolverBackend;
  minFrequencyHz: number;
  maxFrequencyHz: number;
  sampleCount: number;
  sliceCountPerMeter: number;
  accuracyMode: SolverAccuracyMode;
  executionMode: SolverExecutionMode;
  calibration: SolverCalibration;
}

// How the source sits in a space relative to the listener/microphone: distance,
// direction, wind, and source motion. These shape how the modeled source
// actually sounds once placed in the world.
export interface SceneSettings {
  listenerDistanceMeters: number;
  listenerAzimuthDeg: number;
  windSpeedMS: number;
  windGustiness: number;
  sourceVelocityMS: number;
  groundReflection: boolean;
}

export interface AcousticDesign {
  id: string;
  name: string;
  description: string;
  presetMetadata?: PresetMetadata;
  gas: GasMixture;
  materials: Material[];
  nodes: AcousticNode[];
  segments: AcousticSegment[];
  emitters: Emitter[];
  valves: Valve[];
  embouchure?: EmbouchureSettings;
  mechanicalParts?: MechanicalPart[];
  // When absent, generators are inferred from the design (see
  // model/generators.ts) so designs saved before the physical engine load.
  generators?: SoundGenerator[];
  synthesis?: SynthesisSettings;
  timeline: Timeline;
  solverSettings: SolverSettings;
  scene?: SceneSettings;
}
