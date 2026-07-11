export type SegmentProfile = "cylinder" | "cone" | "exponential" | "bell" | "chamber";
export type NodeRole = "inlet" | "junction" | "outlet" | "valve-seat";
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
  timeline: Timeline;
  solverSettings: SolverSettings;
  scene?: SceneSettings;
}
