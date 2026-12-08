import type {
  AcousticDesign,
  AcousticSegment,
  ChopperParams,
  DiaphragmParams,
  DriverParams,
  JetParams,
  KlaxonParams,
  LipParams,
  ReedParams,
  SoundGenerator,
  SoundGeneratorKind,
  SynthesisEngine,
  ToneProgram,
  TurbulentJetParams
} from "./types";

export const SOUND_GENERATOR_KINDS: SoundGeneratorKind[] = [
  "diaphragm",
  "lip-reed",
  "cane-reed",
  "air-jet",
  "siren-chopper",
  "electro-driver",
  "klaxon",
  "turbulent-jet"
];

export const SOUND_GENERATOR_LABELS: Record<SoundGeneratorKind, string> = {
  diaphragm: "Diaphragm valve (air horn)",
  "lip-reed": "Lips (brass embouchure)",
  "cane-reed": "Beating reed (clarinet/sax)",
  "air-jet": "Air jet on an edge (flute/whistle)",
  "siren-chopper": "Rotor chopper (siren)",
  "electro-driver": "Compression driver (electronic)",
  klaxon: "Toothed wheel + diaphragm (klaxon)",
  "turbulent-jet": "Turbulent jet (blast/nozzle)"
};

export const SOUND_GENERATOR_DESCRIPTIONS: Record<SoundGeneratorKind, string> = {
  diaphragm: "Compressed air lifts a sprung diaphragm off the throat nozzle; the horn's returning pressure wave slams it shut again. The bell decides the pitch.",
  "lip-reed": "Blowing pressure parts the lips; the bore's standing wave drives them. Lip tension picks which resonance sounds.",
  "cane-reed": "The reed is blown toward closure and the bore's pressure wave reopens it, sounding near the bore's impedance peaks.",
  "air-jet": "A thin jet crosses the mouth and flips in and out of the pipe at the edge. Higher pressure shortens the jet delay and overblows to higher modes.",
  "siren-chopper": "A spinning rotor uncovers stator ports, chopping the airstream into puffs at ports x rev/s. Spin-up and coast-down make the wail.",
  "electro-driver": "A voice-coil diaphragm pumps the horn throat from an electronic tone generator (wail, yelp, hi-lo, alert tones).",
  klaxon: "A motor spins a toothed wheel against a stud on a steel diaphragm, rasping it at teeth x rev/s into the horn.",
  "turbulent-jet": "Steady flow through an orifice with no oscillator: broadband jet noise coloured by the bore."
};

export const TONE_PROGRAMS: ToneProgram[] = ["steady", "two-tone", "wail", "yelp", "hi-lo", "pulse", "phaser"];

// Typical blowing/supply gauge pressures, used as defaults and slider ranges.
export const SUPPLY_PRESSURE_RANGE: Record<SoundGeneratorKind, { min: number; max: number; default: number }> = {
  diaphragm: { min: 50_000, max: 1_000_000, default: 620_000 },
  "lip-reed": { min: 300, max: 15_000, default: 3_500 },
  "cane-reed": { min: 500, max: 9_000, default: 3_200 },
  "air-jet": { min: 50, max: 30_000, default: 500 },
  "siren-chopper": { min: 200, max: 60_000, default: 4_000 },
  "electro-driver": { min: 0, max: 1, default: 1 },
  klaxon: { min: 0, max: 1, default: 1 },
  "turbulent-jet": { min: 500, max: 1_000_000, default: 100_000 }
};

export function defaultDiaphragm(): DiaphragmParams {
  return {
    radiusMeters: 0.05,
    thicknessMeters: 0.0005,
    materialId: "steel",
    nozzleRadiusMeters: 0.012,
    preloadMeters: 0.00005,
    autoTune: true,
    tuneRatio: 0.82
  };
}

export function defaultLips(): LipParams {
  return { frequencyHz: 220, tensionRatio: 1, restOpeningMeters: 0.0003, widthMeters: 0.009, quality: 10 };
}

export function defaultReed(): ReedParams {
  return { resonanceHz: 2200, closingPressurePa: 7500, restOpeningMeters: 0.0006, widthMeters: 0.012, quality: 2.5 };
}

export function defaultJet(): JetParams {
  return { flueHeightMeters: 0.001, mouthWidthMeters: 0.02, cutUpMeters: 0.005 };
}

export function defaultChopper(): ChopperParams {
  return { rotorRadiusMeters: 0.15, portAreaM2: 0.004, rotorDuty: 0.5, statorDuty: 0.5, selfBlowing: true, leakFraction: 0.04 };
}

export function defaultDriver(): DriverParams {
  return {
    program: "wail",
    lowFrequencyHz: 600,
    highFrequencyHz: 1350,
    cycleRateHz: 0.22,
    waveform: "square",
    amplifierVolts: 28,
    movingMassKg: 0.004,
    resonanceHz: 520,
    forceFactorTm: 9,
    coilResistanceOhms: 8,
    diaphragmRadiusMeters: 0.038
  };
}

export function defaultKlaxon(): KlaxonParams {
  return {
    teeth: 10,
    rpm: 2700,
    toothHeightMeters: 0.0006,
    diaphragmRadiusMeters: 0.045,
    diaphragmThicknessMeters: 0.0006,
    materialId: "steel",
    spinUpMs: 450,
    spinDownMs: 900
  };
}

export function defaultTurbulentJet(): TurbulentJetParams {
  return { orificeRadiusMeters: 0.006 };
}

export function createSoundGenerator(kind: SoundGeneratorKind, segmentId: string, index = 1, emitterId?: string): SoundGenerator {
  const generator: SoundGenerator = {
    id: `gen-${index}`,
    label: `${SOUND_GENERATOR_LABELS[kind].split(" (")[0]} ${index}`,
    kind,
    enabled: true,
    segmentId,
    emitterId,
    supplyPressurePa: SUPPLY_PRESSURE_RANGE[kind].default,
    flowNoise: 1
  };
  return withKindDefaults(generator);
}

// Make sure the parameter block for the generator's kind exists.
export function withKindDefaults(generator: SoundGenerator): SoundGenerator {
  switch (generator.kind) {
    case "diaphragm":
      return generator.diaphragm ? generator : { ...generator, diaphragm: defaultDiaphragm() };
    case "lip-reed":
      return generator.lips ? generator : { ...generator, lips: defaultLips() };
    case "cane-reed":
      return generator.reed ? generator : { ...generator, reed: defaultReed() };
    case "air-jet":
      return generator.jet ? generator : { ...generator, jet: defaultJet() };
    case "siren-chopper":
      return generator.chopper ? generator : { ...generator, chopper: defaultChopper() };
    case "electro-driver":
      return generator.driver ? generator : { ...generator, driver: defaultDriver() };
    case "klaxon":
      return generator.klaxon ? generator : { ...generator, klaxon: defaultKlaxon() };
    case "turbulent-jet":
      return generator.turbulentJet ? generator : { ...generator, turbulentJet: defaultTurbulentJet() };
    default:
      return generator;
  }
}

export function resolveSynthesisEngine(design: Pick<AcousticDesign, "synthesis">): SynthesisEngine {
  return design.synthesis?.engine === "modal" ? "modal" : "physical";
}

// Segments a generator would naturally be mounted on: follow the air from the
// emitter; a manifold that fans out into several bells or pipes gets one
// generator per branch, anything else gets one at the first segment.
export function findVoiceSegments(design: Pick<AcousticDesign, "segments" | "emitters" | "nodes">): AcousticSegment[] {
  if (design.segments.length === 0) return [];
  const outgoing = (nodeId: string) => design.segments.filter((segment) => segment.fromNodeId === nodeId);
  const startNodeId = design.emitters.find((emitter) => emitter.enabled)?.nodeId ?? design.emitters[0]?.nodeId ?? design.segments[0].fromNodeId;
  let first = outgoing(startNodeId);
  if (first.length === 0) first = [design.segments[0]];
  if (first.length >= 2) return first;
  const next = outgoing(first[0].toNodeId);
  return next.length >= 2 ? next : first;
}

function inferKind(design: AcousticDesign): SoundGeneratorKind {
  const category = design.presetMetadata?.category;
  if ((design.timeline?.sirenRotors ?? []).some((rotor) => rotor.enabled) || category === "siren") return "siren-chopper";
  if (design.embouchure?.enabled || category === "wind-instrument") return "lip-reed";
  if (category === "steam-horn") return "air-jet";
  if (category === "nozzle") return "turbulent-jet";
  if (category === "train-horn") return "diaphragm";
  const text = `${design.name} ${design.id}`.toLowerCase();
  if (/(vuvuzela|trumpet|trombone|bugle|tuba|cornet)/.test(text)) return "lip-reed";
  if (/(whistle|flute|recorder|organ)/.test(text)) return "air-jet";
  if (/(nozzle|rocket)/.test(text)) return "turbulent-jet";
  if (/siren/.test(text)) return "siren-chopper";
  return "diaphragm";
}

// Generators for a design. Explicit ones win; otherwise they are inferred so
// that designs authored before the physical engine still make sound.
export function resolveGenerators(design: AcousticDesign): SoundGenerator[] {
  if (design.generators) {
    // A generator whose segment was since deleted or split moves to the
    // first voice segment rather than falling silent.
    const fallback = findVoiceSegments(design)[0]?.id;
    return design.generators.map((generator) => {
      const mounted = design.segments.some((segment) => segment.id === generator.segmentId) || !fallback ? generator : { ...generator, segmentId: fallback };
      return withKindDefaults(mounted);
    });
  }
  const kind = inferKind(design);
  const emitterId = design.emitters.find((emitter) => emitter.enabled)?.id ?? design.emitters[0]?.id;
  if (kind === "siren-chopper") {
    // Mount at the projector: the segment fed by the rotor chamber, if any.
    const rotorSegmentId = design.timeline?.sirenRotors?.[0]?.segmentId;
    const rotorSegment = design.segments.find((segment) => segment.id === rotorSegmentId);
    const projector = rotorSegment ? design.segments.find((segment) => segment.fromNodeId === rotorSegment.toNodeId) : undefined;
    const mount = projector ?? rotorSegment ?? design.segments[0];
    return mount ? [{ ...createSoundGenerator(kind, mount.id, 1, emitterId), label: "Chopper" }] : [];
  }
  return findVoiceSegments(design).map((segment, index) => {
    const generator = createSoundGenerator(kind, segment.id, index + 1, emitterId);
    return { ...generator, label: `${SOUND_GENERATOR_LABELS[kind].split(" (")[0]} · ${segment.label}` };
  });
}

export function getNextGeneratorIndex(generators: SoundGenerator[]): number {
  const indexes = generators
    .map((generator) => /^gen-(\d+)$/.exec(generator.id)?.[1])
    .filter((value): value is string => Boolean(value))
    .map((value) => Number(value));
  return Math.max(0, ...indexes) + 1;
}
