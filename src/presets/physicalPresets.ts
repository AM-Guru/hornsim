import { createStraightHornDesign } from "../model/factory";
import { createSoundGenerator } from "../model/generators";
import type { AcousticDesign, AcousticSegment, PresetCategory, PresetFrequencyEstimate, SoundGenerator, ToneHole } from "../model/types";
import { materialLibrary } from "../physics/materials";

// Presets authored for the physical engine: each one is a bore plus an
// explicit sound generator, and its pitch comes out of the simulation.

interface BaseConfig {
  id: string;
  name: string;
  description: string;
  category: PresetCategory;
  materialComposition: string;
  frequencyEstimates: PresetFrequencyEstimate[];
  notes: string[];
  // Where the documented tones come from, when they are a published standard.
  sourceUrls?: string[];
}

function base(config: BaseConfig): AcousticDesign {
  const design = createStraightHornDesign();
  design.id = config.id;
  design.name = config.name;
  design.description = config.description;
  design.materials = materialLibrary;
  design.synthesis = { engine: "physical" };
  design.presetMetadata = {
    category: config.category,
    sourceConfidence: config.sourceUrls?.length ? "sourced" : "engineering-estimate",
    sourceUrls: config.sourceUrls ?? [],
    vectorSilhouettePath: "M10 100 L70 100 L150 50 L150 180 L70 130 L10 130 Z",
    materialComposition: config.materialComposition,
    wallThicknessMeters: 0.002,
    dimensions: { overallLengthMeters: 0, bellDiameterMeters: 0 },
    airflow: { pressurePa: design.emitters[0].pressurePa, flowRateM3S: design.emitters[0].flowRateM3S },
    frequencyEstimates: config.frequencyEstimates,
    calibrationNotes: config.notes
  };
  return design;
}

function segment(design: AcousticDesign, patch: Partial<AcousticSegment> & Pick<AcousticSegment, "id" | "label" | "fromNodeId" | "toNodeId">): AcousticSegment {
  return { ...design.segments[0], surface: structuredClone(design.segments[0].surface), ...patch };
}

function finish(design: AcousticDesign, segments: AcousticSegment[], generators: SoundGenerator[]): AcousticDesign {
  design.segments = segments;
  design.generators = generators;
  const metadata = design.presetMetadata!;
  metadata.dimensions.overallLengthMeters = segments.reduce((sum, item) => sum + item.lengthMeters, 0);
  metadata.dimensions.bellDiameterMeters = 2 * Math.max(...segments.map((item) => item.outletRadiusMeters));
  design.emitters[0].frequencyHz = metadata.frequencyEstimates[0]?.frequencyHz ?? design.emitters[0].frequencyHz;
  return design;
}

function generator(kind: SoundGenerator["kind"], segmentId: string, patch: Partial<SoundGenerator> = {}, index = 1): SoundGenerator {
  return { ...createSoundGenerator(kind, segmentId, index, "em-main"), ...patch };
}

function holes(specs: Array<[positionMeters: number, radiusMeters: number]>): ToneHole[] {
  return specs.map(([positionMeters, radiusMeters], index) => ({
    id: `hole-${index + 1}`,
    label: `Hole ${index + 1}`,
    positionMeters,
    radiusMeters,
    chimneyMeters: 0.003,
    // Fingers down at rest; holding the key lifts the finger.
    open: false,
    keyBinding: String(index + 1),
    pressed: false
  }));
}

function speakerHorn(design: AcousticDesign): AcousticSegment[] {
  return [
    segment(design, { id: "seg-throat", label: "Driver throat", fromNodeId: "node-in", toNodeId: "node-mid", profile: "cylinder", lengthMeters: 0.03, inletRadiusMeters: 0.0125, outletRadiusMeters: 0.0125, materialId: "aluminum", wallThicknessMeters: 0.003 }),
    segment(design, { id: "seg-main", label: "Projector flare", fromNodeId: "node-mid", toNodeId: "node-out", profile: "exponential", lengthMeters: 0.34, inletRadiusMeters: 0.0125, outletRadiusMeters: 0.14, materialId: "aluminum", wallThicknessMeters: 0.0025 })
  ];
}

function withMidNode(design: AcousticDesign): AcousticDesign {
  design.nodes = [
    { id: "node-in", label: "Inlet", role: "inlet", x: 80, y: 160 },
    { id: "node-mid", label: "Throat", role: "junction", x: 220, y: 160 },
    { id: "node-out", label: "Mouth", role: "outlet", x: 520, y: 160 }
  ];
  return design;
}

function electronicPreset(id: string, name: string, description: string, driver: Partial<NonNullable<SoundGenerator["driver"]>>, estimates: PresetFrequencyEstimate[], sourceUrls: string[] = []): AcousticDesign {
  const design = withMidNode(base({
    id,
    name,
    description,
    category: "siren",
    materialComposition: "Spun aluminum projector, phenolic compression-driver diaphragm",
    frequencyEstimates: estimates,
    sourceUrls,
    notes: ["The tone generator's waveform drives a voice-coil diaphragm; the horn's throat loading and flare cut-off shape the emitted spectrum."]
  }));
  const gen = generator("electro-driver", "seg-throat", { label: "Compression driver" });
  gen.driver = { ...gen.driver!, ...driver };
  return finish(design, speakerHorn(design), [gen]);
}

function airHornPreset(id: string, name: string, description: string, bells: Array<{ note: string; frequencyHz: number; mouthRadiusMeters: number }>, supplyPressurePa: number, tuneRatio = 0.82): AcousticDesign {
  const design = base({
    id,
    name,
    description,
    category: "train-horn",
    materialComposition: "Cast aluminum bells, stainless-steel diaphragms",
    frequencyEstimates: bells.map((bell, index) => ({ label: `Bell ${index + 1}`, note: bell.note, frequencyHz: bell.frequencyHz })),
    notes: ["Each bell is cut to length by solving its air column until the resonance the diaphragm locks to matches the listed note."]
  });
  design.nodes = [
    { id: "node-in", label: "Air inlet", role: "inlet", x: 72, y: 160 },
    { id: "node-manifold", label: "Manifold", role: "junction", x: 200, y: 160 },
    ...bells.map((_, index) => ({ id: `node-bell-${index + 1}`, label: `Bell ${index + 1}`, role: "outlet" as const, x: 540, y: 80 + index * 80 }))
  ];
  const segments = [
    segment(design, { id: "seg-manifold", label: "Manifold", fromNodeId: "node-in", toNodeId: "node-manifold", profile: "cylinder", lengthMeters: 0.08, inletRadiusMeters: 0.028, outletRadiusMeters: 0.028, materialId: "aluminum", wallThicknessMeters: 0.004 }),
    ...bells.map((bell, index) =>
      segment(design, {
        id: `seg-bell-${index + 1}`,
        label: bell.note,
        fromNodeId: "node-manifold",
        toNodeId: `node-bell-${index + 1}`,
        profile: "exponential",
        lengthMeters: 343 / (4 * bell.frequencyHz) * 1.6,
        inletRadiusMeters: 0.028,
        outletRadiusMeters: bell.mouthRadiusMeters,
        materialId: "aluminum",
        wallThicknessMeters: 0.004
      })
    )
  ];
  const generators = bells.map((bell, index) => {
    const gen = generator("diaphragm", `seg-bell-${index + 1}`, { label: `Diaphragm · ${bell.note}`, supplyPressurePa }, index + 1);
    return { ...gen, diaphragm: { ...gen.diaphragm!, tuneRatio } };
  });
  return finish(design, segments, generators);
}

function createClarinet(): AcousticDesign {
  const design = base({
    id: "preset-clarinet",
    name: "Clarinet-style reed pipe",
    description: "A cylindrical bore closed by a beating cane reed. It sounds near the odd resonances of the air column; number keys 1-6 lift fingers off the tone holes.",
    category: "wind-instrument",
    materialComposition: "Grenadilla body (modelled as ABS), cane reed",
    frequencyEstimates: [{ label: "All holes closed", note: "D3", frequencyHz: 146.83 }],
    notes: ["A closed-open cylinder plays an octave below a flute of the same length and overblows at the twelfth."]
  });
  const pipe = segment(design, {
    id: "seg-main",
    label: "Cylindrical bore",
    fromNodeId: "node-in",
    toNodeId: "node-out",
    profile: "cylinder",
    lengthMeters: 0.57,
    inletRadiusMeters: 0.0075,
    outletRadiusMeters: 0.0075,
    materialId: "abs-plastic",
    wallThicknessMeters: 0.004,
    toneHoles: holes([[0.50, 0.004], [0.45, 0.004], [0.40, 0.0045], [0.34, 0.004], [0.30, 0.004], [0.25, 0.0035]])
  });
  return finish(design, [pipe], [generator("cane-reed", "seg-main", { label: "Reed" })]);
}

function createRecorder(): AcousticDesign {
  const design = base({
    id: "preset-recorder",
    name: "Recorder-style flue pipe",
    description: "An open pipe sounded by an air jet on an edge. Blow harder (raise the supply pressure) and it overblows to the octave; number keys 1-6 lift fingers off the tone holes.",
    category: "wind-instrument",
    materialComposition: "Maple body (modelled as ABS)",
    frequencyEstimates: [{ label: "All holes closed", note: "C5", frequencyHz: 523.25 }],
    notes: ["The jet's transit time across the mouth selects the mode: pitch regime follows blowing pressure as in a real duct flute."]
  });
  const pipe = segment(design, {
    id: "seg-main",
    label: "Pipe body",
    fromNodeId: "node-in",
    toNodeId: "node-out",
    profile: "cylinder",
    lengthMeters: 0.3,
    inletRadiusMeters: 0.008,
    outletRadiusMeters: 0.008,
    materialId: "abs-plastic",
    wallThicknessMeters: 0.003,
    toneHoles: holes([[0.255, 0.0035], [0.225, 0.0035], [0.195, 0.004], [0.16, 0.0035], [0.135, 0.0035], [0.11, 0.003]])
  });
  const gen = generator("air-jet", "seg-main", { label: "Windway", supplyPressurePa: 300 });
  gen.jet = { flueHeightMeters: 0.001, mouthWidthMeters: 0.011, cutUpMeters: 0.004, autoVoice: true };
  return finish(design, [pipe], [gen]);
}

function createStoppedOrganPipe(): AcousticDesign {
  const design = base({
    id: "preset-organ-stopped",
    name: "Stopped organ flue pipe",
    description: "A capped flue pipe: the stopper makes it sound an octave lower than an open pipe of the same length, with mostly odd harmonics.",
    category: "wind-instrument",
    materialComposition: "Tin-lead pipe metal (modelled as brass)",
    frequencyEstimates: [{ label: "Stopped diapason", note: "C3", frequencyHz: 130.81 }],
    notes: ["The far node is a cap (closed end). Organ wind is about 0.7 kPa."]
  });
  design.nodes = design.nodes.map((node) => (node.id === "node-out" ? { ...node, label: "Stopper", role: "cap" } : node));
  const pipe = segment(design, { id: "seg-main", label: "Pipe body", fromNodeId: "node-in", toNodeId: "node-out", profile: "cylinder", lengthMeters: 0.62, inletRadiusMeters: 0.03, outletRadiusMeters: 0.03, materialId: "brass", wallThicknessMeters: 0.0012 });
  const gen = generator("air-jet", "seg-main", { label: "Flue", supplyPressurePa: 700 });
  gen.jet = { flueHeightMeters: 0.0008, mouthWidthMeters: 0.045, cutUpMeters: 0.012, autoVoice: true };
  return finish(design, [pipe], [gen]);
}

function createBugle(): AcousticDesign {
  const design = base({
    id: "preset-bugle",
    name: "B-flat bugle",
    description: "A valveless conical horn. Its notes are the resonances of one fixed air column, picked by lip tension: use the embouchure partial control to play bugle calls.",
    category: "wind-instrument",
    materialComposition: "Yellow brass",
    frequencyEstimates: [
      { label: "2nd partial", note: "A#3", frequencyHz: 233.08 },
      { label: "3rd partial", note: "F4", frequencyHz: 349.23 },
      { label: "4th partial", note: "A#4", frequencyHz: 466.16 }
    ],
    notes: ["A complete cone has resonances at every multiple of c/2L, so the bugle's open notes fall on a harmonic series."]
  });
  design.embouchure = { enabled: true, partialIndex: 1 };
  const cone = segment(design, { id: "seg-main", label: "Conical tubing", fromNodeId: "node-in", toNodeId: "node-out", profile: "cone", lengthMeters: 1.31, inletRadiusMeters: 0.005, outletRadiusMeters: 0.06, materialId: "brass", wallThicknessMeters: 0.0005 });
  return finish(design, [cone], [generator("lip-reed", "seg-main", { label: "Lips" })]);
}

function createKlaxon(): AcousticDesign {
  const design = base({
    id: "preset-klaxon",
    name: "Motor klaxon (ah-OO-gah)",
    description: "An electric motor spins a toothed wheel against a stud on a spring-steel diaphragm. The rasp rises as the motor runs up and droops as it coasts down.",
    category: "siren",
    materialComposition: "Spring-steel diaphragm, steel projector",
    frequencyEstimates: [{ label: "Running tone", note: "A4", frequencyHz: 450 }],
    notes: ["Tone frequency is teeth x rev/s; the diaphragm's own plate resonance and the short horn give the nasal formant."]
  });
  const horn = segment(design, { id: "seg-main", label: "Projector", fromNodeId: "node-in", toNodeId: "node-out", profile: "cone", lengthMeters: 0.28, inletRadiusMeters: 0.02, outletRadiusMeters: 0.065, materialId: "steel", wallThicknessMeters: 0.0012 });
  return finish(design, [horn], [generator("klaxon", "seg-main", { label: "Wheel and diaphragm" })]);
}

export const physicalPresets: AcousticDesign[] = [
  electronicPreset(
    "preset-eas-attention",
    "Emergency Alert attention signal (853 + 960 Hz)",
    "The two simultaneous sine tones that open a broadcast emergency alert, played through a siren speaker horn.",
    { program: "two-tone", lowFrequencyHz: 853, highFrequencyHz: 960, waveform: "sine" },
    [{ label: "Low tone", note: "G#5", frequencyHz: 853 }, { label: "High tone", note: "A#5", frequencyHz: 960 }],
    ["https://en.wikipedia.org/wiki/Emergency_Alert_System"]
  ),
  electronicPreset(
    "preset-noaa-weather-alert",
    "Weather radio warning alarm (1050 Hz)",
    "The single 1050 Hz tone a weather radio sounds for about ten seconds ahead of a warning broadcast.",
    { program: "steady", lowFrequencyHz: 1050, highFrequencyHz: 1050, waveform: "sine" },
    [{ label: "Alarm tone", note: "C6", frequencyHz: 1050 }],
    ["https://en.wikipedia.org/wiki/NOAA_Weather_Radio"]
  ),
  electronicPreset(
    "preset-electronic-wail",
    "Electronic siren: wail",
    "A 100 W siren amplifier sweeping slowly between about 600 and 1350 Hz into a compression-driver horn.",
    { program: "wail", lowFrequencyHz: 600, highFrequencyHz: 1350, cycleRateHz: 0.22, waveform: "square" },
    [{ label: "Sweep low", note: "D5", frequencyHz: 600 }, { label: "Sweep high", note: "E6", frequencyHz: 1350 }]
  ),
  electronicPreset(
    "preset-electronic-yelp",
    "Electronic siren: yelp",
    "The same sweep as the wail, cycled about three times a second.",
    { program: "yelp", lowFrequencyHz: 600, highFrequencyHz: 1350, cycleRateHz: 3.2, waveform: "square" },
    [{ label: "Sweep low", note: "D5", frequencyHz: 600 }, { label: "Sweep high", note: "E6", frequencyHz: 1350 }]
  ),
  electronicPreset(
    "preset-electronic-hilo",
    "Electronic siren: hi-lo",
    "Alternating two-note European-style signal.",
    { program: "hi-lo", lowFrequencyHz: 435, highFrequencyHz: 580, cycleRateHz: 0.9, waveform: "square" },
    [{ label: "Low", note: "A4", frequencyHz: 435 }, { label: "High", note: "D5", frequencyHz: 580 }]
  ),
  createKlaxon(),
  airHornPreset(
    "preset-truck-air-horn",
    "Truck dual air horn",
    "Two diaphragm trumpets a minor third apart, fed from the brake air tank.",
    [{ note: "D#4", frequencyHz: 311.13, mouthRadiusMeters: 0.06 }, { note: "F#4", frequencyHz: 369.99, mouthRadiusMeters: 0.055 }],
    830_000
  ),
  airHornPreset(
    "preset-ship-horn",
    "Ship's whistle (typhon)",
    "A single long diaphragm horn sounding a low D, as carried by a mid-size vessel.",
    [{ note: "D3", frequencyHz: 146.83, mouthRadiusMeters: 0.15 }],
    1_000_000,
    0.7
  ),
  createBugle(),
  createClarinet(),
  createRecorder(),
  createStoppedOrganPipe()
];
