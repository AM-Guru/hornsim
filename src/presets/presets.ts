import { physicalPresets } from "./physicalPresets";
import { createStraightHornDesign } from "../model/factory";
import type { AcousticDesign, PresetFrequencyEstimate, SourceConfidence, Valve } from "../model/types";
import { helium } from "../physics/gases";
import { materialLibrary } from "../physics/materials";

function withBasics(id: string, name: string, description: string): AcousticDesign {
  const design = createStraightHornDesign();
  design.id = id;
  design.name = name;
  design.description = description;
  design.materials = materialLibrary;
  // Presets default to the high-accuracy 2D axisymmetric backend and surface.
  design.solverSettings.backend = "fdtd-2d-hybrid";
  design.solverSettings.accuracyMode = "high";
  for (const segment of design.segments) segment.surface.dimensionality = "two-d-axisymmetric";
  return design;
}

interface TrainHornBellSpec {
  label: string;
  note: string;
  // Published or measured pitch when it is not an equal-tempered note.
  frequencyHz?: number;
}

interface TrainHornPresetConfig {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  description: string;
  bells: TrainHornBellSpec[];
  sourceUrls: string[];
  sourceConfidence: SourceConfidence;
  materialComposition: string;
  pressurePa?: number;
  flowRateM3S?: number;
}

const sourceUrls = {
  nathanOfficial: "https://nathanairchime.com/",
  hornblastersNathan: "https://hornblasters.com/pages/nathan-airchime-train-horns",
  kTuningReference: "https://www.hornwhistleforum.com/viewtopic.php?t=7",
  vibrationDataTrainHorn: "https://www.vibrationdata.com/Newsletters/June2003_NL.pdf",
  leslieReference: "https://locomotivehorns.info/leslie/supertyfon.shtml",
  pSeriesReference: "https://trainweb.us/mdamtrak199/horns/phorn.html",
  thunderboltWiki: "https://en.wikipedia.org/wiki/Thunderbolt_(siren)",
  civilDefenseChopper: "https://www.civildefensemuseum.com/sirens/chop.html",
  civilDefenseSiren: "https://en.wikipedia.org/wiki/Civil_defense_siren",
  steamWhistleReference: "https://en.wikipedia.org/wiki/Steam_whistle"
};

interface SirenRotorSpec {
  id: string;
  label: string;
  ports: number;
  rpm: number;
}

interface SirenPresetConfig {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  description: string;
  rotors: SirenRotorSpec[];
  toneEstimates: Array<{ label: string; note?: string; frequencyHz: number }>;
  projectorLengthMeters?: number;
  projectorRadiusMeters?: number;
  sourceUrls: string[];
  materialComposition: string;
  pressurePa?: number;
  flowRateM3S?: number;
}

// A mechanical siren: a blower forces air through a spinning chopper (rotor) that
// slices it into puffs, and a flaring projector horn radiates the resulting tone.
// The chopper pass frequency (ports x rev/s) sets the pitch; dual-tone units use
// two port rows on the same shaft.
function createSirenPreset(config: SirenPresetConfig): AcousticDesign {
  const design = withBasics(config.id, config.name, config.description);
  const projectorLength = config.projectorLengthMeters ?? 0.9;
  const projectorRadius = config.projectorRadiusMeters ?? 0.42;
  const base = design.segments[0];
  design.nodes = [
    { id: "node-in", label: "Blower", role: "inlet", x: 72, y: 160 },
    { id: "node-chopper", label: "Chopper", role: "junction", x: 250, y: 160 },
    { id: "node-out", label: "Projector mouth", role: "outlet", x: 566, y: 160 }
  ];
  design.segments = [
    { ...base, id: "seg-chamber", label: "Rotor chamber", fromNodeId: "node-in", toNodeId: "node-chopper", profile: "chamber", lengthMeters: 0.34, inletRadiusMeters: 0.1, outletRadiusMeters: 0.13, materialId: "steel", wallThicknessMeters: 0.005 },
    { ...base, id: "seg-projector", label: "Projector horn", fromNodeId: "node-chopper", toNodeId: "node-out", profile: "exponential", lengthMeters: projectorLength, inletRadiusMeters: 0.1, outletRadiusMeters: projectorRadius, materialId: "steel", wallThicknessMeters: 0.005 }
  ];
  design.emitters[0].label = "Blower airflow";
  design.emitters[0].pressurePa = config.pressurePa ?? 1400;
  design.emitters[0].flowRateM3S = config.flowRateM3S ?? 0.35;
  design.emitters[0].frequencyHz = config.toneEstimates[0]?.frequencyHz ?? 500;
  design.timeline.durationSeconds = 10;
  design.timeline.currentTimeSeconds = 4;
  design.timeline.sirenRotors = config.rotors.map((rotor) => ({
    id: rotor.id,
    label: rotor.label,
    segmentId: "seg-chamber",
    enabled: true,
    ports: rotor.ports,
    blades: rotor.ports,
    rpm: rotor.rpm,
    keyBinding: "R",
    pressed: false,
    accelerationMs: 3000,
    stopMs: 3600,
    motionCurve: "ease-in-out"
  }));
  const wailRpm = config.rotors[0]?.rpm ?? 3000;
  design.timeline.tracks = [
    ...design.timeline.tracks,
    {
      id: "track-siren-wail",
      label: "Rotor RPM",
      enabled: true,
      targetType: "siren-rpm",
      targetId: config.rotors[0]?.id ?? "rotor-main",
      keyframes: [
        { id: "kf-wail-start", timeSeconds: 0, value: 0, curve: "ease-in" },
        { id: "kf-wail-up", timeSeconds: 4, value: wailRpm, curve: "ease-in-out" },
        { id: "kf-wail-hold", timeSeconds: 7, value: wailRpm, curve: "linear" },
        { id: "kf-wail-down", timeSeconds: 10, value: 0, curve: "soft-stop" }
      ]
    }
  ];
  design.solverSettings.minFrequencyHz = 80;
  design.solverSettings.maxFrequencyHz = 6000;
  design.presetMetadata = {
    category: "siren",
    manufacturer: config.manufacturer,
    model: config.model,
    sourceConfidence: "engineering-estimate",
    sourceUrls: config.sourceUrls,
    vectorSilhouettePath: createProjectorSilhouettePath(),
    materialComposition: config.materialComposition,
    wallThicknessMeters: 0.005,
    dimensions: { overallLengthMeters: 0.34 + projectorLength, bellDiameterMeters: projectorRadius * 2, manifoldLengthMeters: 0.34 },
    airflow: { pressurePa: design.emitters[0].pressurePa, flowRateM3S: design.emitters[0].flowRateM3S },
    frequencyEstimates: config.toneEstimates.map((tone): PresetFrequencyEstimate => ({ label: tone.label, note: tone.note, frequencyHz: tone.frequencyHz })),
    calibrationNotes: [
      "Tones are the chopper pass frequency (ports x rev/s); dual-tone units place two port rows on one shaft.",
      "Real sirens add nonlinear chopper flow, blower ramp, horn directivity, and terrain/building reflections."
    ]
  };
  return design;
}

interface SteamWhistleConfig {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  description: string;
  chimeNotes: string[];
  boreRadiusMeters?: number;
  sourceUrls: string[];
  materialComposition: string;
  pressurePa?: number;
  flowRateM3S?: number;
}

// A steam whistle is a set of organ-pipe-like resonators (chimes) over an annular
// jet: each cylindrical pipe is a closed-open resonator whose length sets its
// pitch, and several tuned pipes make a chord. This maps directly onto the
// transfer-matrix bore solver.
function createSteamWhistlePreset(config: SteamWhistleConfig): AcousticDesign {
  const design = withBasics(config.id, config.name, config.description);
  const radius = config.boreRadiusMeters ?? 0.028;
  const frequencies = config.chimeNotes.map((note, index) => ({ note, label: `Chime ${index + 1}`, frequencyHz: noteFrequencyHz(note) }));
  const pipeLengths = frequencies.map((estimate) => quarterWaveLengthMeters(estimate.frequencyHz));
  const base = design.segments[0];
  const spacing = frequencies.length > 1 ? 180 / (frequencies.length - 1) : 0;
  design.nodes = [
    { id: "node-in", label: "Steam inlet", role: "inlet", x: 72, y: 160 },
    { id: "node-bowl", label: "Bowl", role: "junction", x: 220, y: 160 },
    ...frequencies.map((estimate, index) => ({ id: `node-chime-${index + 1}`, label: estimate.label, role: "outlet" as const, x: 540, y: 48 + index * spacing }))
  ];
  design.segments = [
    { ...base, id: "seg-bowl", label: "Steam bowl", fromNodeId: "node-in", toNodeId: "node-bowl", profile: "cylinder", lengthMeters: 0.06, inletRadiusMeters: radius, outletRadiusMeters: radius, materialId: "brass", wallThicknessMeters: 0.0025 },
    ...frequencies.map((estimate, index) => ({
      ...base,
      id: `seg-chime-${index + 1}`,
      label: estimate.note,
      fromNodeId: "node-bowl",
      toNodeId: `node-chime-${index + 1}`,
      profile: "cylinder" as const,
      lengthMeters: pipeLengths[index],
      inletRadiusMeters: radius,
      outletRadiusMeters: radius,
      materialId: "brass",
      wallThicknessMeters: 0.0025
    }))
  ];
  design.emitters[0].label = "Steam supply";
  design.emitters[0].pressurePa = config.pressurePa ?? 1200;
  design.emitters[0].flowRateM3S = config.flowRateM3S ?? 0.06;
  design.emitters[0].frequencyHz = frequencies[0]?.frequencyHz ?? 235;
  design.solverSettings.minFrequencyHz = 80;
  design.solverSettings.maxFrequencyHz = 4000;
  design.presetMetadata = {
    category: "steam-horn",
    manufacturer: config.manufacturer,
    model: config.model,
    sourceConfidence: "engineering-estimate",
    sourceUrls: config.sourceUrls,
    vectorSilhouettePath: createTrainHornSilhouettePath(frequencies.length),
    materialComposition: config.materialComposition,
    wallThicknessMeters: 0.0025,
    dimensions: { overallLengthMeters: 0.06 + Math.max(...pipeLengths), bellDiameterMeters: radius * 2, bellLengthsMeters: pipeLengths, manifoldLengthMeters: 0.06 },
    airflow: { pressurePa: design.emitters[0].pressurePa, flowRateM3S: design.emitters[0].flowRateM3S },
    frequencyEstimates: frequencies.map((estimate): PresetFrequencyEstimate => ({ label: estimate.label, note: estimate.note, frequencyHz: estimate.frequencyHz })),
    calibrationNotes: [
      "Chime pipe lengths are closed-open quarter-wave estimates from the listed notes.",
      "Steam temperature raises the speed of sound and pitch; real whistles vary with boiler pressure and bell geometry."
    ]
  };
  return design;
}

function createProjectorSilhouettePath(): string {
  return "M10 96 L58 96 L150 40 L150 190 L58 134 L10 134 Z M18 104 L50 104 L50 126 L18 126 Z";
}

const sirenPresets: AcousticDesign[] = [
  createSirenPreset({
    id: "preset-federal-sd10",
    name: "Federal Signal SD-10 (dual tone)",
    manufacturer: "Federal Signal",
    model: "SD-10",
    description: "Dual-tone electromechanical siren; 9- and 12-port chopper rows on one shaft sound a fixed perfect fourth (the 12/9 ratio documented for the SD-10).",
    rotors: [
      { id: "rotor-low", label: "Low chopper row (9 ports)", ports: 9, rpm: 3450 },
      { id: "rotor-high", label: "High chopper row (12 ports)", ports: 12, rpm: 3450 }
    ],
    toneEstimates: [
      { label: "Low tone", frequencyHz: 517.5 },
      { label: "High tone", frequencyHz: 690 }
    ],
    sourceUrls: [sourceUrls.civilDefenseChopper, sourceUrls.civilDefenseSiren],
    materialComposition: "Cast aluminum chopper and stator with a steel projector; blower-fed low-pressure air."
  }),
  createSirenPreset({
    id: "preset-federal-thunderbolt",
    name: "Federal Signal Thunderbolt 1003 (dual tone)",
    manufacturer: "Federal Signal",
    model: "Thunderbolt 1003",
    description: "Blower-driven dual-tone Thunderbolt approximation; 5- and 6-port chopper rows a minor third apart, matched to a Thunderbolt 1003 recording (~539/647 Hz).",
    rotors: [
      { id: "rotor-low", label: "Low chopper row (5 ports)", ports: 5, rpm: 6468 },
      { id: "rotor-high", label: "High chopper row (6 ports)", ports: 6, rpm: 6468 }
    ],
    toneEstimates: [
      { label: "Low tone", frequencyHz: 539 },
      { label: "High tone", frequencyHz: 647 }
    ],
    projectorLengthMeters: 1.2,
    projectorRadiusMeters: 0.32,
    sourceUrls: [sourceUrls.thunderboltWiki, sourceUrls.civilDefenseChopper],
    materialComposition: "Cast siren head with a roots-blower air supply and a large steel projector horn."
  }),
  createSirenPreset({
    id: "preset-tornado-dual",
    name: "ACA Allertor 125 (dual tone)",
    manufacturer: "American Signal (ACA)",
    model: "Allertor 125",
    description: "Rotational dual-tone outdoor-warning siren. 9- and 12-port rows on one shaft give the documented 12/9 (perfect fourth) interval; the speed is set so the tones match an Allertor 125 recording at 498 and 663 Hz.",
    rotors: [
      { id: "rotor-low", label: "Low row (9 ports)", ports: 9, rpm: 3318 },
      { id: "rotor-high", label: "High row (12 ports)", ports: 12, rpm: 3318 }
    ],
    toneEstimates: [
      { label: "Low tone", frequencyHz: 497.7 },
      { label: "High tone", frequencyHz: 663.6 }
    ],
    sourceUrls: [sourceUrls.civilDefenseSiren],
    materialComposition: "Cast rotor and stator with a rotating projector for area coverage."
  }),
  createSirenPreset({
    id: "preset-wwii-air-raid",
    name: "Luftschutzsirene (WWII air-raid)",
    manufacturer: "Generic",
    model: "Hand/motor rotary",
    description: "Wartime single-tone motor siren. The short reference clip shows a strong component near 400 Hz while the rotor is still changing speed, in line with the 400 Hz civil-defence tone quoted for European sirens; modelled as 9 ports at 2670 rpm.",
    rotors: [{ id: "rotor-main", label: "Chopper (9 ports)", ports: 9, rpm: 2670 }],
    toneEstimates: [
      { label: "Fundamental", frequencyHz: 400.5 }
    ],
    projectorLengthMeters: 0.8,
    projectorRadiusMeters: 0.34,
    sourceUrls: [sourceUrls.civilDefenseSiren],
    materialComposition: "Cast siren head, hand- or motor-cranked, with a short flared projector."
  })
];

const steamWhistlePresets: AcousticDesign[] = [
  createSteamWhistlePreset({
    id: "preset-steam-single",
    name: "Steamboat whistle (single, low)",
    manufacturer: "Generic",
    model: "Single-note",
    description: "Single-note brass steamboat whistle approximated as a closed-open organ pipe, tuned to a boat-whistle recording near 159 Hz (D#3) with a strong harmonic series.",
    chimeNotes: ["D#3"],
    boreRadiusMeters: 0.04,
    sourceUrls: [sourceUrls.steamWhistleReference],
    materialComposition: "Turned brass or bronze whistle bell over an annular steam jet."
  }),
  createSteamWhistlePreset({
    id: "preset-steam-chime",
    name: "Three-chime steam whistle",
    manufacturer: "Generic",
    model: "Three-chime",
    description: "Three-chime steamboat-style whistle sounding a minor chord from three tuned brass pipes.",
    chimeNotes: ["A3", "C4", "E4"],
    boreRadiusMeters: 0.026,
    sourceUrls: [sourceUrls.steamWhistleReference],
    materialComposition: "Three concentric brass chime pipes over a shared steam bowl."
  })
];

const realWorldTrainHornPresets: AcousticDesign[] = [
  createTrainHornPreset({
    id: "preset-nathan-k5la",
    name: "Nathan AirChime K5LA",
    manufacturer: "Nathan AirChime",
    model: "K5LA",
    description: "Five-chime low-profile North American locomotive horn in its published factory tuning D#, F#, G#, B, D# (311, 370, 415, 494, 622 Hz: a B major sixth chord). A field recording measures the same chord 3-4% sharp.",
    bells: notes(["D#4", "F#4", "G#4", "B4", "D#5"]),
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.hornblastersNathan, sourceUrls.kTuningReference, sourceUrls.vibrationDataTrainHorn],
    sourceConfidence: "sourced",
    materialComposition: "Cast aluminum horn bells and manifold with stainless fasteners; exact alloy varies by production run."
  }),
  createTrainHornPreset({
    id: "preset-nathan-p5",
    name: "Nathan AirChime P5 / P-12345",
    manufacturer: "Nathan AirChime",
    model: "P5 / P-12345",
    description: "Five-chime sand-cast P-series locomotive horn in its original factory tuning, C#, E, G, A, C# (an A dominant seventh chord), as tabulated in Irvine's Train Horn Acoustics.",
    bells: notes(["C#4", "E4", "G4", "A4", "C#5"]),
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.hornblastersNathan, sourceUrls.pSeriesReference, sourceUrls.vibrationDataTrainHorn],
    sourceConfidence: "sourced",
    materialComposition: "Sand-cast aluminum bells on a heavier cast manifold; exact alloy and bell vintage affect tuning."
  }),
  createTrainHornPreset({
    id: "preset-nathan-k3la",
    name: "Nathan AirChime K3LA",
    manufacturer: "Nathan AirChime",
    model: "K3LA",
    description: "Three-chime K-series low-profile horn with the published D#, F#, B tuning (311, 370, 494 Hz), a B major triad.",
    bells: notes(["D#4", "F#4", "B4"]),
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.hornblastersNathan, sourceUrls.kTuningReference, sourceUrls.vibrationDataTrainHorn],
    sourceConfidence: "sourced",
    materialComposition: "Cast aluminum K-series bells and low-profile manifold."
  }),
  createTrainHornPreset({
    id: "preset-nathan-k5hl",
    name: "Nathan AirChime K5HL",
    manufacturer: "Nathan AirChime",
    model: "K5HL",
    description: "Five-chime K-series high/low tuning approximation with C, D#, F#, A#, C chord set.",
    bells: notes(["C4", "D#4", "F#4", "A#4", "C5"]),
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.kTuningReference],
    sourceConfidence: "engineering-estimate",
    materialComposition: "Cast aluminum K-series bells and manifold."
  }),
  createTrainHornPreset({
    id: "preset-nathan-k5lla",
    name: "Nathan AirChime K5LLA",
    manufacturer: "Nathan AirChime",
    model: "K5LLA",
    description: "Five-chime K-series low-low American tuning approximation with C, D#, F#, G#, B chord set.",
    bells: notes(["C4", "D#4", "F#4", "G#4", "B4"]),
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.kTuningReference],
    sourceConfidence: "engineering-estimate",
    materialComposition: "Cast aluminum K-series bells and manifold."
  }),
  createTrainHornPreset({
    id: "preset-leslie-s5t",
    name: "Leslie SuperTyfon S5T / RS5T",
    manufacturer: "Leslie",
    model: "S5T / RS5T",
    description: "Five-chime SuperTyfon. Its three lower bells follow the published RS-3L pitches (255, 311, 440 Hz) with F# and C# added; a field recording measures 263, 320, 371, 445 and 559 Hz, the same chord about 3% sharp.",
    bells: [{ label: "C4", note: "C4", frequencyHz: 255 }, ...notes(["D#4", "F#4", "A4", "C#5"])],
    sourceUrls: [sourceUrls.leslieReference, sourceUrls.vibrationDataTrainHorn],
    sourceConfidence: "engineering-estimate",
    materialComposition: "Cast metal SuperTyfon bells with separate power chambers and manifold; vintage castings vary."
  }),
  createTrainHornPreset({
    id: "preset-leslie-s3l",
    name: "Leslie S3L / RS3L",
    manufacturer: "Leslie",
    model: "S3L / RS3L",
    description: "Three-chime Leslie with the published RS-3L pitches 255, 311 and 440 Hz (the low bell sits between B and C); a field recording measures 263, 321 and 455 Hz.",
    bells: [{ label: "C4", note: "C4", frequencyHz: 255 }, ...notes(["D#4", "A4"])],
    sourceUrls: [sourceUrls.leslieReference, sourceUrls.vibrationDataTrainHorn],
    sourceConfidence: "sourced",
    materialComposition: "Cast SuperTyfon bells with separate chambers and manifold."
  }),
  createTrainHornPreset({
    id: "preset-wabco-e2",
    name: "Wabco / Westinghouse E2",
    manufacturer: "Wabco / Westinghouse",
    model: "E2",
    description: "Single-note early diesel-era \"honker\". A recording measures a 151 Hz fundamental (just under D#3) with a long, strong harmonic series and no second chime.",
    bells: [{ label: "D#3", note: "D#3", frequencyHz: 151 }],
    sourceUrls: [sourceUrls.vibrationDataTrainHorn, sourceUrls.leslieReference],
    sourceConfidence: "engineering-estimate",
    materialComposition: "Cast metal dual-chime horn body; exact production metallurgy varies."
  }),
  createTrainHornPreset({
    id: "preset-nathan-m5",
    name: "Nathan AirChime M5",
    manufacturer: "Nathan AirChime",
    model: "M5",
    description: "Five-chime M-series horn in the original tuning C#, E, G, A, C# (277, 330, 392, 440, 554 Hz) it shares with the first P5 and the Canadian H5; a recording measures 286, 334, 389, 464 and 569 Hz.",
    bells: notes(["C#4", "E4", "G4", "A4", "C#5"]),
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.hornblastersNathan, sourceUrls.vibrationDataTrainHorn],
    sourceConfidence: "sourced",
    materialComposition: "Cast aluminum M-series bells and manifold."
  }),
  createTrainHornPreset({
    id: "preset-nathan-k3h",
    name: "Nathan AirChime K3H",
    manufacturer: "Nathan AirChime",
    model: "K3H",
    description: "Three-chime K-series high tuning with the published D#, F#, A# chord (311, 370, 466 Hz).",
    bells: notes(["D#4", "F#4", "A#4"]),
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.kTuningReference, sourceUrls.vibrationDataTrainHorn],
    sourceConfidence: "sourced",
    materialComposition: "Cast aluminum K-series bells and manifold."
  }),
  createTrainHornPreset({
    id: "preset-nathan-k5h",
    name: "Nathan AirChime K5H",
    manufacturer: "Nathan AirChime",
    model: "K5H",
    description: "Five-chime K-series high tuning D#, F#, A#, C, D# (311, 370, 466, 523, 622 Hz) as tabulated in Irvine's Train Horn Acoustics: a diminished-flavoured chord, brighter than the K5LA.",
    bells: notes(["D#4", "F#4", "A#4", "C5", "D#5"]),
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.vibrationDataTrainHorn],
    sourceConfidence: "sourced",
    materialComposition: "Cast aluminum K-series bells and manifold."
  }),
  createTrainHornPreset({
    id: "preset-nathan-p5a",
    name: "Nathan AirChime P5A",
    manufacturer: "Nathan AirChime",
    model: "P5A",
    description: "American-tuned P5: the fourth bell is raised a semitone to give C#, E, G, A#, C# (277, 330, 392, 466, 554 Hz), a fully diminished seventh chord.",
    bells: notes(["C#4", "E4", "G4", "A#4", "C#5"]),
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.vibrationDataTrainHorn],
    sourceConfidence: "sourced",
    materialComposition: "Sand-cast aluminum P-series bells on a cast manifold."
  }),
  createTrainHornPreset({
    id: "preset-nathan-p3",
    name: "Nathan AirChime P3",
    manufacturer: "Nathan AirChime",
    model: "P3",
    description: "Three-chime P-series horn sounding C#, E, A (277, 330, 440 Hz), an A major triad in first inversion.",
    bells: notes(["C#4", "E4", "A4"]),
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.vibrationDataTrainHorn],
    sourceConfidence: "sourced",
    materialComposition: "Sand-cast aluminum P-series bells on a cast manifold."
  }),
  createTrainHornPreset({
    id: "preset-leslie-a200",
    name: "Leslie A-200-156 (single)",
    manufacturer: "Leslie",
    model: "A-200-156",
    description: "Single-note Leslie SuperTyfon approximation. The '156' is the fundamental: a recording measures ~156 Hz (D#3) with a strong harmonic series, so the perceived pitch is D#3, not the octave-up D#4.",
    bells: notes(["D#3"]),
    sourceUrls: [sourceUrls.leslieReference, sourceUrls.vibrationDataTrainHorn],
    sourceConfidence: "engineering-estimate",
    materialComposition: "Single cast SuperTyfon bell and power chamber."
  })
];

export const presetDesigns: AcousticDesign[] = [
  (() => {
    const design = withBasics("preset-cone", "Exponential horn", "Single-path exponential horn for area-expansion studies.");
    design.segments[0].profile = "exponential";
    design.segments[0].outletRadiusMeters = 0.09;
    return design;
  })(),
  (() => {
    const design = withBasics("preset-vuvuzela", "Vuvuzela approximation", "Plastic stadium horn: a flaring tube blown with the lips on its lowest resonance, cut to sound the B flat 3 (about 235 Hz) that recordings measure.");
    design.segments[0].lengthMeters = 0.65;
    design.segments[0].outletRadiusMeters = 0.055;
    design.segments[0].materialId = "polycarbonate";
    return design;
  })(),
  createBbTrumpetPreset(),
  (() => {
    const design = withBasics("preset-trombone", "Trombone approximation", "Tenor trombone, slide closed, reduced to one flaring tube cut so its second resonance is B flat 2. Being a single cone, its upper partials run sharper than a real trombone's.");
    design.segments[0].lengthMeters = 2.7;
    design.segments[0].outletRadiusMeters = 0.08;
    return design;
  })(),
  (() => {
    const design = withBasics("preset-train-horn", "Train horn approximation", "High-pressure three-bell horn approximation for broad low-frequency response exploration.");
    const baseSegment = design.segments[0];
    design.nodes = [
      { id: "node-in", label: "Inlet", role: "inlet", x: 80, y: 160 },
      { id: "node-manifold", label: "Manifold", role: "junction", x: 250, y: 160 },
      { id: "node-out-a", label: "Low bell", role: "outlet", x: 540, y: 88 },
      { id: "node-out-b", label: "Mid bell", role: "outlet", x: 560, y: 160 },
      { id: "node-out-c", label: "High bell", role: "outlet", x: 540, y: 232 }
    ];
    design.segments = [
      {
        ...baseSegment,
        id: "seg-train-trunk",
        label: "Pressure trunk",
        fromNodeId: "node-in",
        toNodeId: "node-manifold",
        profile: "cone",
        lengthMeters: 0.24,
        inletRadiusMeters: 0.018,
        outletRadiusMeters: 0.028
      },
      {
        ...baseSegment,
        id: "seg-train-low",
        label: "Low bell",
        fromNodeId: "node-manifold",
        toNodeId: "node-out-a",
        profile: "exponential",
        lengthMeters: 1.18,
        inletRadiusMeters: 0.028,
        outletRadiusMeters: 0.14
      },
      {
        ...baseSegment,
        id: "seg-train-mid",
        label: "Mid bell",
        fromNodeId: "node-manifold",
        toNodeId: "node-out-b",
        profile: "exponential",
        lengthMeters: 0.96,
        inletRadiusMeters: 0.028,
        outletRadiusMeters: 0.12
      },
      {
        ...baseSegment,
        id: "seg-train-high",
        label: "High bell",
        fromNodeId: "node-manifold",
        toNodeId: "node-out-c",
        profile: "exponential",
        lengthMeters: 0.78,
        inletRadiusMeters: 0.028,
        outletRadiusMeters: 0.1
      }
    ];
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
  })(),
  (() => {
    const design = withBasics("preset-air-raid-siren", "Air Raid / Tornado Siren approximation", "Single-tone motor siren with rotor RPM automation and Doppler preview. Eight ports at 2910 rpm give 388 Hz, the steady pitch measured in two field recordings of municipal air-raid sirens (and close to the 400 Hz civil-defence tone quoted for European sirens).");
    design.segments[0].profile = "chamber";
    design.segments[0].label = "Rotor chamber";
    design.segments[0].lengthMeters = 0.52;
    design.segments[0].inletRadiusMeters = 0.12;
    design.segments[0].outletRadiusMeters = 0.16;
    design.segments[0].wallThicknessMeters = 0.004;
    design.segments[0].materialId = "aluminum";
    design.emitters[0].label = "Blower airflow";
    design.emitters[0].pressurePa = 900;
    design.emitters[0].flowRateM3S = 0.18;
    design.emitters[0].frequencyHz = 388;
    design.timeline.durationSeconds = 8;
    design.timeline.currentTimeSeconds = 1.5;
    design.timeline.doppler = {
      enabled: true,
      referenceFrequencyHz: 600,
      sourceVelocityMS: 0,
      observerVelocityMS: 0
    };
    design.timeline.sirenRotors = [
      {
        id: "rotor-main",
        label: "Main chopper rotor",
        segmentId: "seg-main",
        enabled: true,
        ports: 8,
        blades: 8,
        rpm: 2910,
        keyBinding: "R",
        pressed: false,
        accelerationMs: 1800,
        stopMs: 2200,
        motionCurve: "ease-in-out"
      }
    ];
    design.timeline.tracks = [
      ...design.timeline.tracks,
      {
        id: "track-rotor-main-rpm",
        label: "Rotor RPM",
        enabled: true,
        targetType: "siren-rpm",
        targetId: "rotor-main",
        keyframes: [
          { id: "kf-rotor-rpm-start", timeSeconds: 0, value: 0, curve: "linear" },
          { id: "kf-rotor-rpm-accel", timeSeconds: 2, value: 2910, curve: "ease-in-out" },
          { id: "kf-rotor-rpm-hold", timeSeconds: 6, value: 2910, curve: "linear" },
          { id: "kf-rotor-rpm-stop", timeSeconds: 8, value: 0, curve: "soft-stop" }
        ]
      },
      {
        id: "track-doppler-source",
        label: "Doppler source velocity",
        enabled: true,
        targetType: "doppler-source-velocity",
        targetId: "doppler",
        keyframes: [
          { id: "kf-doppler-start", timeSeconds: 0, value: 0, curve: "linear" },
          { id: "kf-doppler-approach", timeSeconds: 3, value: 24, curve: "ease-in-out" },
          { id: "kf-doppler-pass", timeSeconds: 5, value: -18, curve: "ease-in-out" },
          { id: "kf-doppler-end", timeSeconds: 8, value: 0, curve: "ease-out" }
        ]
      }
    ];
    return design;
  })(),
  ...realWorldTrainHornPresets,
  ...sirenPresets,
  ...steamWhistlePresets,
  ...physicalPresets
];

function createTrainHornPreset(config: TrainHornPresetConfig): AcousticDesign {
  const design = withBasics(config.id, config.name, config.description);
  const frequencies = config.bells.map((bell, index) => ({
    ...bell,
    label: `Bell ${index + 1}`,
    frequencyHz: bell.frequencyHz ?? noteFrequencyHz(bell.note)
  }));
  const bellLengthsMeters = frequencies.map((estimate) => quarterWaveLengthMeters(estimate.frequencyHz));
  const outletRadii = frequencies.map((estimate) => Math.min(0.18, Math.max(0.075, 0.055 * Math.sqrt(440 / estimate.frequencyHz))));
  const maxOutletRadius = Math.max(...outletRadii);
  const trunkLengthMeters = 0.24;
  const baseSegment = design.segments[0];
  const outletSpacing = frequencies.length > 1 ? 180 / (frequencies.length - 1) : 0;

  design.nodes = [
    { id: "node-in", label: "Inlet", role: "inlet", x: 72, y: 160 },
    { id: "node-manifold", label: "Manifold", role: "junction", x: 236, y: 160 },
    ...frequencies.map((estimate, index) => ({
      id: `node-bell-${index + 1}`,
      label: estimate.label,
      role: "outlet" as const,
      x: 540 + (index % 2) * 28,
      y: 48 + index * outletSpacing
    }))
  ];
  design.segments = [
    {
      ...baseSegment,
      id: "seg-manifold",
      label: "Shared manifold",
      fromNodeId: "node-in",
      toNodeId: "node-manifold",
      profile: "cone",
      lengthMeters: trunkLengthMeters,
      inletRadiusMeters: 0.018,
      outletRadiusMeters: 0.032,
      materialId: "aluminum",
      wallThicknessMeters: 0.0035
    },
    ...frequencies.map((estimate, index) => ({
      ...baseSegment,
      id: `seg-bell-${index + 1}`,
      label: estimate.note,
      fromNodeId: "node-manifold",
      toNodeId: `node-bell-${index + 1}`,
      profile: "exponential" as const,
      lengthMeters: bellLengthsMeters[index],
      inletRadiusMeters: 0.028,
      outletRadiusMeters: outletRadii[index],
      materialId: "aluminum",
      wallThicknessMeters: 0.0035
    }))
  ];
  design.emitters[0].label = "Locomotive air feed";
  design.emitters[0].pressurePa = config.pressurePa ?? 900;
  design.emitters[0].flowRateM3S = config.flowRateM3S ?? 0.08;
  design.emitters[0].frequencyHz = frequencies[0]?.frequencyHz ?? 440;
  design.solverSettings.minFrequencyHz = 80;
  design.solverSettings.maxFrequencyHz = 2200;
  design.presetMetadata = {
    category: "train-horn",
    manufacturer: config.manufacturer,
    model: config.model,
    sourceConfidence: config.sourceConfidence,
    sourceUrls: config.sourceUrls,
    vectorSilhouettePath: createTrainHornSilhouettePath(frequencies.length),
    materialComposition: config.materialComposition,
    wallThicknessMeters: 0.0035,
    dimensions: {
      overallLengthMeters: trunkLengthMeters + Math.max(...bellLengthsMeters),
      bellDiameterMeters: maxOutletRadius * 2,
      bellLengthsMeters,
      manifoldLengthMeters: trunkLengthMeters
    },
    airflow: {
      pressurePa: design.emitters[0].pressurePa,
      flowRateM3S: design.emitters[0].flowRateM3S
    },
    frequencyEstimates: frequencies.map((estimate): PresetFrequencyEstimate => ({
      label: estimate.label,
      note: estimate.note,
      frequencyHz: estimate.frequencyHz
    })),
    calibrationNotes: [
      "Bell lengths are quarter-wave engineering estimates from the listed note frequencies.",
      "Published train-horn dimensions and exact alloys vary by casting, production date, railroad setup, and maintenance condition."
    ]
  };

  return design;
}

function notes(values: string[]): TrainHornBellSpec[] {
  return values.map((note) => ({ label: note, note }));
}

function noteFrequencyHz(note: string): number {
  const match = /^([A-G])(#|b)?(\d)$/.exec(note);
  if (!match) return 440;
  const [, letter, accidental = "", octaveText] = match;
  const semitonesByNote: Record<string, number> = {
    C: -9,
    D: -7,
    E: -5,
    F: -4,
    G: -2,
    A: 0,
    B: 2
  };
  const accidentalOffset = accidental === "#" ? 1 : accidental === "b" ? -1 : 0;
  const octave = Number(octaveText);
  const semitoneDistanceFromA4 = semitonesByNote[letter] + accidentalOffset + (octave - 4) * 12;
  return 440 * 2 ** (semitoneDistanceFromA4 / 12);
}

function quarterWaveLengthMeters(frequencyHz: number): number {
  return Math.min(1.35, Math.max(0.18, 344 / (4 * frequencyHz)));
}

function createTrainHornSilhouettePath(bellCount: number): string {
  const step = 38;
  return Array.from({ length: bellCount }, (_, index) => {
    const y = 18 + index * step;
    return `M8 ${y + 10} L54 ${y + 2} C94 ${y - 2} 122 ${y + 4} 154 ${y + 10} L154 ${y + 30} C122 ${y + 36} 94 ${y + 42} 54 ${y + 38} L8 ${y + 30} Z`;
  }).join(" ");
}

// A Bb trumpet with real published geometry: ~1.48 m of tubing from mouthpiece
// to bell at an ML 11.66 mm (0.459") bore, a 12.2 cm bell flare, and three
// piston bypass valves whose slide loops splice extra tubing into the column —
// valve 2 a semitone (~8.8 cm), valve 1 a whole tone (~18 cm), valve 3 a minor
// third (~28 cm). Keys 1/2/3 press the valves; , and . move the embouchure
// down/up the partial ladder, so valve combination + lip tension covers the
// chromatic range exactly the way the real instrument does.
function createBbTrumpetPreset(): AcousticDesign {
  const design = withBasics(
    "preset-trumpet",
    "Bb trumpet (piston valves)",
    "Bb trumpet with measured-geometry mouthpiece, leadpipe, valve block, tuning slide, and bell. Piston valves 1/2/3 (keys 1/2/3) reroute the column through whole-tone, semitone, and minor-third slide loops; , and . change lip tension to climb the partials."
  );
  const boreRadius = 0.00583; // ML bore: 11.66 mm diameter

  design.nodes = [
    { id: "node-in", label: "Mouthpiece rim", role: "inlet", x: 60, y: 160 },
    { id: "node-leadpipe", label: "Backbore exit", role: "junction", x: 150, y: 160 },
    { id: "node-valve-block", label: "Valve block in", role: "junction", x: 250, y: 160 },
    { id: "node-tuning", label: "Tuning slide", role: "junction", x: 360, y: 160 },
    { id: "node-bell-bow", label: "Bell bow", role: "junction", x: 460, y: 160 },
    { id: "node-out", label: "Bell rim", role: "outlet", x: 560, y: 160 }
  ];

  const baseSegment = design.segments[0];
  design.segments = [
    {
      ...baseSegment,
      id: "seg-trumpet-mouthpiece",
      label: "Mouthpiece (cup, throat, backbore)",
      fromNodeId: "node-in",
      toNodeId: "node-leadpipe",
      profile: "cone",
      lengthMeters: 0.088,
      inletRadiusMeters: 0.0082,
      outletRadiusMeters: 0.00445,
      wallThicknessMeters: 0.003,
      surface: {
        ...baseSegment.surface,
        interpolation: "catmull-rom",
        // Authored cross-section of a 1.5C-style mouthpiece: 16.4 mm cup,
        // 3.7 mm throat, expanding backbore into the leadpipe.
        controlPoints: [
          { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.0082 },
          { xMeters: 0.011, yMeters: 0, zMeters: 0, radiusMeters: 0.0055 },
          { xMeters: 0.021, yMeters: 0, zMeters: 0, radiusMeters: 0.00185 },
          { xMeters: 0.05, yMeters: 0, zMeters: 0, radiusMeters: 0.0031 },
          { xMeters: 0.088, yMeters: 0, zMeters: 0, radiusMeters: 0.00445 }
        ]
      }
    },
    {
      ...baseSegment,
      id: "seg-trumpet-leadpipe",
      label: "Leadpipe (tapered)",
      fromNodeId: "node-leadpipe",
      toNodeId: "node-valve-block",
      profile: "cone",
      lengthMeters: 0.235,
      inletRadiusMeters: 0.00445,
      outletRadiusMeters: boreRadius,
      wallThicknessMeters: 0.0005
    },
    {
      ...baseSegment,
      id: "seg-trumpet-valve-block",
      label: "Valve block (cylindrical)",
      fromNodeId: "node-valve-block",
      toNodeId: "node-tuning",
      profile: "cylinder",
      lengthMeters: 0.3,
      inletRadiusMeters: boreRadius,
      outletRadiusMeters: boreRadius,
      wallThicknessMeters: 0.0005
    },
    {
      ...baseSegment,
      id: "seg-trumpet-tuning-slide",
      label: "Main tuning slide + bottom bow",
      fromNodeId: "node-tuning",
      toNodeId: "node-bell-bow",
      profile: "cylinder",
      // Pulled in to tune the model: the 1D solver's end correction, mouthpiece
      // cup, and Bessel-bell acoustics add effective length beyond the physical
      // tube, so the modeled slide is shorter than the real ~357 mm. Set so the
      // open ladder lands on the measured note series (see
      // spectrumComparison.test.ts).
      lengthMeters: 0.251,
      inletRadiusMeters: boreRadius,
      outletRadiusMeters: boreRadius,
      wallThicknessMeters: 0.0005
    },
    {
      ...baseSegment,
      id: "seg-trumpet-bell",
      label: "Bell (Bessel flare)",
      fromNodeId: "node-bell-bow",
      toNodeId: "node-out",
      profile: "bell",
      lengthMeters: 0.5,
      inletRadiusMeters: boreRadius,
      outletRadiusMeters: 0.061,
      wallThicknessMeters: 0.0005,
      surface: {
        ...baseSegment.surface,
        interpolation: "catmull-rom",
        // Authored Bessel-horn flare r(x) = A/(x1 - x)^0.58 (A and x1 solved
        // for the 5.9 mm throat and 61 mm rim). The real bell's hyperbolic
        // flare — slow growth then a rapid final horn — is what aligns the
        // upper resonances toward the harmonic ladder; the generic power-law
        // "bell" profile bunches the middle modes (measured +81/-102 cents
        // against the tagged note series before this change).
        controlPoints: [
          { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.0059 },
          { xMeters: 0.1, yMeters: 0, zMeters: 0, radiusMeters: 0.0067 },
          { xMeters: 0.2, yMeters: 0, zMeters: 0, radiusMeters: 0.0079 },
          { xMeters: 0.3, yMeters: 0, zMeters: 0, radiusMeters: 0.0099 },
          { xMeters: 0.4, yMeters: 0, zMeters: 0, radiusMeters: 0.0144 },
          { xMeters: 0.45, yMeters: 0, zMeters: 0, radiusMeters: 0.0205 },
          { xMeters: 0.48, yMeters: 0, zMeters: 0, radiusMeters: 0.0311 },
          { xMeters: 0.495, yMeters: 0, zMeters: 0, radiusMeters: 0.0473 },
          { xMeters: 0.5, yMeters: 0, zMeters: 0, radiusMeters: 0.061 }
        ]
      }
    }
  ];

  const pistonLayers = (index: number) => [
    { id: `valve-trumpet-${index}-body`, role: "body" as const, materialId: "monel-piston", thicknessMeters: 0.006 },
    { id: `valve-trumpet-${index}-seal`, role: "seal" as const, materialId: "valve-oil-film", thicknessMeters: 0.0001 },
    { id: `valve-trumpet-${index}-cap`, role: "cap" as const, materialId: "brass", thicknessMeters: 0.0015 }
  ];
  const pistonValve = (index: number, positionMeters: number, loopLengthMeters: number, loopRadiusMeters: number): Valve => ({
    id: `valve-trumpet-${index}`,
    label: `Valve ${index}`,
    segmentId: "seg-trumpet-valve-block",
    openFraction: 0,
    travelMeters: 0.015,
    transitionMs: 30,
    keyBinding: String(index),
    areaCurve: "linear",
    pressed: false,
    kind: "piston-bypass",
    pressTravelFraction: 1,
    bypass: {
      positionMeters,
      loopLengthMeters,
      loopRadiusMeters,
      portRadiusMeters: 0.0056,
      casingRadiusMeters: 0.0084,
      loopMaterialId: "brass"
    },
    components: pistonLayers(index),
    // Lapped-in pistons: the oil film seals nearly perfectly.
    sealFit: 0.95,
    grime: { amount: 0, character: "oily" }
  });
  design.valves = [
    // Loop length AND bore grid-calibrated in the solver so each valve's note
    // lands in BOTH registers (2nd and 3rd mode) within a few cents — the
    // slightly oversized loop bores compensate the modes' different
    // sensitivity to added cylindrical tubing, the same compromise real
    // valve-slide design makes (see spectrumComparison.test.ts chromatic table).
    pistonValve(1, 0.06, 0.196, 0.0062), // whole tone (-2 semitones)
    pistonValve(2, 0.14, 0.088, 0.0068), // semitone (-1)
    pistonValve(3, 0.22, 0.276, 0.005) // minor third (-3, sized for combos)
  ];

  design.emitters[0] = {
    ...design.emitters[0],
    label: "Lips (buzz drive)",
    pressurePa: 300,
    flowRateM3S: 0.0008,
    frequencyHz: 233,
    // Tongued articulation: the note speaks in ~35 ms and stops cleanly.
    accelerationMs: 35,
    stopMs: 140,
    attackEnvelope: [{ timeMs: 0, value: 0 }, { timeMs: 35, value: 1 }],
    releaseEnvelope: [{ timeMs: 0, value: 1 }, { timeMs: 140, value: 0 }]
  };
  // Playable out of the box: lips locked on the 2nd resonance (written middle
  // C sounding Bb3); , and . move down/up the partial ladder.
  design.embouchure = { enabled: true, partialIndex: 1 };

  design.presetMetadata = {
    category: "wind-instrument",
    manufacturer: "Generic (Bach 180-37 class)",
    model: "Bb trumpet, ML bore",
    sourceConfidence: "engineering-estimate",
    sourceUrls: [
      "https://en.wikipedia.org/wiki/Trumpet",
      "https://www.bachbrass.com/",
      "https://newt.phys.unsw.edu.au/jw/brassacoustics.html"
    ],
    vectorSilhouettePath: createTrumpetSilhouettePath(),
    materialComposition: "Yellow-brass bore and bell, monel pistons sealed by an oil film, brass valve caps and slides.",
    wallThicknessMeters: 0.0005,
    dimensions: {
      overallLengthMeters: 1.48,
      bellDiameterMeters: 0.122
    },
    airflow: { pressurePa: 300, flowRateM3S: 0.0008 },
    // The played pitch depends on valve combination and embouchure, so no
    // fixed chord is documented — the solver's modes are the voice.
    frequencyEstimates: [],
    calibrationNotes: [
      "Open ladder verified against the tagged five-note recording series (Bb3/F4/Bb4/D5/F5, Wikimedia CC0): every note lands within about 25 cents (see spectrumComparison.test.ts).",
      "Spectral envelope calibrated against the same series: register-mean harmonic error under 5 dB.",
      "Valve 2 lowers each resonance ~1 semitone, valve 1 ~2, valve 3 ~3; combinations stack."
    ]
  };
  return design;
}

// Side-view trumpet in the preset card's 170x230 viewBox: leadpipe, three
// piston casings with finger buttons, and the bell flare.
function createTrumpetSilhouettePath(): string {
  return [
    "M6 100 h8 v16 h-8 Z", // mouthpiece
    "M14 104 h96 v8 H14 Z", // leadpipe / top tube
    "M110 104 C128 100 144 86 162 70 L162 150 C144 134 128 120 110 116 Z", // bell flare
    "M46 112 h9 v40 h-9 Z M64 112 h9 v40 h-9 Z M82 112 h9 v40 h-9 Z", // piston casings
    "M47 94 h7 v10 h-7 Z M65 94 h7 v10 h-7 Z M83 94 h7 v10 h-7 Z", // finger buttons
    "M40 152 h57 v8 H40 Z" // third-slide / bottom bow hint
  ].join(" ");
}
