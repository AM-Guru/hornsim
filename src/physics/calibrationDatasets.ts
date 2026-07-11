import type { PresetCategory, SolverCalibration, SourceConfidence } from "../model/types";

export interface CalibrationResponsePoint {
  label: string;
  note?: string;
  frequencyHz: number;
  magnitudeDb?: number;
}

export interface MeasuredCalibrationDataset {
  id: string;
  label: string;
  category: PresetCategory;
  sourceLabel: string;
  sourceUrls: string[];
  sourceConfidence: SourceConfidence;
  referenceAtmosphere: string;
  referenceMaterial: string;
  firstModeHz: number;
  responsePoints: CalibrationResponsePoint[];
  notes: string[];
}

export interface DatasetCalibrationFit {
  factor: number;
  targetHz: number;
  datasetId?: string;
  datasetLabel?: string;
  datasetErrorCents: number;
}

const sourceUrls = {
  nathanOfficial: "https://nathanairchime.com/",
  hornblastersNathan: "https://hornblasters.com/pages/nathan-airchime-train-horns",
  kTuningReference: "https://www.hornwhistleforum.com/viewtopic.php?t=7",
  vibrationDataTrainHorn: "https://www.vibrationdata.com/Newsletters/June2003_NL.pdf",
  leslieReference: "https://locomotivehorns.info/leslie/supertyfon.shtml",
  pSeriesReference: "https://trainweb.us/mdamtrak199/horns/phorn.html",
  yamahaTrumpet: "https://www.yamaha.com/en/musical_instrument_guide/trumpet/",
  yamahaTrombone: "https://www.yamaha.com/en/musical_instrument_guide/trombone/",
  vuvuzelaReference: "https://www.britannica.com/art/vuvuzela",
  sirenReference: "https://www.fema.gov/pdf/plan/prevent/rms/155/e155_unit_iv.pdf",
  thunderboltWiki: "https://en.wikipedia.org/wiki/Thunderbolt_(siren)",
  civilDefenseChopper: "https://www.civildefensemuseum.com/sirens/chop.html",
  steamWhistleReference: "https://en.wikipedia.org/wiki/Steam_whistle"
};

export const calibrationDatasets: MeasuredCalibrationDataset[] = [
  trainHornDataset({
    id: "cal-nathan-k5la",
    label: "Nathan AirChime K5LA reference",
    sourceLabel: "Nathan product-family pages plus Wave 9 K-series tuning references",
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.hornblastersNathan, sourceUrls.kTuningReference],
    responsePoints: notes(["D#4", "F#4", "G#4", "B4", "D#5"])
  }),
  trainHornDataset({
    id: "cal-nathan-p5",
    label: "Nathan AirChime P5 / P-12345 reference",
    sourceLabel: "Nathan product-family pages, P-series reference notes, and Wave 9 research",
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.hornblastersNathan, sourceUrls.pSeriesReference, sourceUrls.vibrationDataTrainHorn],
    responsePoints: notes(["C#4", "E4", "G4", "C5", "D#5"])
  }),
  trainHornDataset({
    id: "cal-nathan-k3la",
    label: "Nathan AirChime K3LA reference",
    sourceLabel: "Nathan product-family pages plus Wave 9 K-series tuning references",
    sourceUrls: [sourceUrls.nathanOfficial, sourceUrls.hornblastersNathan, sourceUrls.kTuningReference],
    responsePoints: notes(["D#4", "F#4", "B4"])
  }),
  trainHornDataset({
    id: "cal-leslie-s5t",
    label: "Leslie SuperTyfon S5T / RS5T reference",
    sourceLabel: "Leslie SuperTyfon reference pages and vibration-data train horn frequency list",
    sourceUrls: [sourceUrls.leslieReference, sourceUrls.vibrationDataTrainHorn],
    responsePoints: notes(["D#4", "F#4", "A4", "C#5", "D#5"])
  }),
  trainHornDataset({
    id: "cal-wabco-e2",
    label: "Wabco / Westinghouse E2 reference",
    sourceLabel: "Wabco E2 recording (measured ~153 Hz D#3 fundamental with a strong octave)",
    sourceUrls: [sourceUrls.vibrationDataTrainHorn, sourceUrls.leslieReference],
    responsePoints: notes(["D#3", "A#3"])
  }),
  {
    id: "cal-trumpet-bb",
    label: "Bb trumpet harmonic reference",
    category: "wind-instrument",
    sourceLabel: "Yamaha trumpet guide and equal-temperament Bb harmonic reference",
    sourceUrls: [sourceUrls.yamahaTrumpet],
    sourceConfidence: "engineering-estimate",
    referenceAtmosphere: "Dry air near 20 C at 101.325 kPa",
    referenceMaterial: "Brass body, valves, and bell; lacquer/silver finish ignored",
    firstModeHz: noteFrequencyHz("A#3"),
    responsePoints: notes(["A#3", "D4", "F4", "A#4", "D5"]),
    notes: [
      "Reference frequencies describe the open-tube harmonic family for a Bb trumpet approximation.",
      "Valve combinations, mouthpiece nonlinearity, lip coupling, and player embouchure remain outside this dataset."
    ]
  },
  {
    id: "cal-trombone-bb",
    label: "Bb tenor trombone harmonic reference",
    category: "wind-instrument",
    sourceLabel: "Yamaha trombone guide and equal-temperament Bb harmonic reference",
    sourceUrls: [sourceUrls.yamahaTrombone],
    sourceConfidence: "engineering-estimate",
    referenceAtmosphere: "Dry air near 20 C at 101.325 kPa",
    referenceMaterial: "Brass slide and bell, slide position 1",
    firstModeHz: noteFrequencyHz("A#2"),
    responsePoints: notes(["A#2", "A#3", "D4", "F4", "A#4"]),
    notes: [
      "Reference frequencies describe first-position Bb-family trombone resonances.",
      "Slide extension, bell flare details, mouthpiece, and player coupling are editable simulation variables."
    ]
  },
  {
    id: "cal-vuvuzela",
    label: "Vuvuzela reference",
    category: "wind-instrument",
    sourceLabel: "Public vuvuzela instrument descriptions plus engineering bore approximation",
    sourceUrls: [sourceUrls.vuvuzelaReference],
    sourceConfidence: "engineering-estimate",
    referenceAtmosphere: "Outdoor air near 20 C",
    referenceMaterial: "Molded plastic horn body",
    firstModeHz: 235,
    responsePoints: [
      { label: "Main drone", note: "A#3", frequencyHz: 235, magnitudeDb: 0 },
      { label: "Second strong band", frequencyHz: 470, magnitudeDb: -8 },
      { label: "Third strong band", frequencyHz: 705, magnitudeDb: -14 }
    ],
    notes: [
      "Vuvuzela pitch varies strongly by lip drive, mouthpiece fit, and manufacturing tolerances.",
      "This dataset anchors the common low drone region rather than a certified instrument sample."
    ]
  },
  {
    id: "cal-air-raid-siren",
    label: "Air-raid/tornado siren rotor reference",
    category: "siren",
    sourceLabel: "Civil-defense siren training reference plus HornSim rotor pass-frequency model",
    sourceUrls: [sourceUrls.sirenReference],
    sourceConfidence: "engineering-estimate",
    referenceAtmosphere: "Outdoor air near 20 C",
    referenceMaterial: "Cast metal stator/rotor housing with electric or engine drive",
    firstModeHz: 500,
    responsePoints: [
      { label: "10-port rotor at 3000 rpm", frequencyHz: 500, magnitudeDb: 0 },
      { label: "First upper pass harmonic", frequencyHz: 1000, magnitudeDb: -6 },
      { label: "Second upper pass harmonic", frequencyHz: 1500, magnitudeDb: -11 }
    ],
    notes: [
      "Pass frequency is computed as ports times revolutions per second.",
      "Real sirens include nonlinear chopper flow, motor ramp, buildings, and terrain reflections."
    ]
  },
  {
    id: "cal-federal-sd10",
    label: "Federal Signal SD-10 dual-tone reference",
    category: "siren",
    sourceLabel: "Civil-defense siren chopper documentation (Federal SD-10 published hi/lo tones)",
    sourceUrls: [sourceUrls.civilDefenseChopper, sourceUrls.sirenReference],
    sourceConfidence: "engineering-estimate",
    referenceAtmosphere: "Outdoor air near 20 C",
    referenceMaterial: "Cast aluminum chopper/stator with steel projector, blower-fed",
    firstModeHz: 521,
    responsePoints: [
      { label: "Low tone", frequencyHz: 521, magnitudeDb: 0 },
      { label: "High tone", frequencyHz: 694, magnitudeDb: -2 },
      { label: "Low second harmonic", frequencyHz: 1042, magnitudeDb: -8 }
    ],
    notes: [
      "Federal manual documents an SD-10 high tone of 694 Hz and low tone of 521 Hz (a perfect fourth).",
      "Dual-tone units place two port rows on one shaft; exact tuning varies with blower speed."
    ]
  },
  {
    id: "cal-thunderbolt",
    label: "Federal Signal Thunderbolt reference",
    category: "siren",
    sourceLabel: "Thunderbolt siren references and civil-defense chopper documentation",
    sourceUrls: [sourceUrls.thunderboltWiki, sourceUrls.civilDefenseChopper],
    sourceConfidence: "engineering-estimate",
    referenceAtmosphere: "Outdoor air near 20 C",
    referenceMaterial: "Cast siren head, roots-blower air supply, large steel projector",
    firstModeHz: 539,
    responsePoints: [
      { label: "Low tone (measured)", frequencyHz: 539, magnitudeDb: 0 },
      { label: "High tone (measured)", frequencyHz: 647, magnitudeDb: -1 },
      { label: "Low second harmonic", frequencyHz: 1078, magnitudeDb: -7 }
    ],
    notes: [
      "Measured from a Thunderbolt 1003 recording: a dual tone near 539/647 Hz (a minor third, 5- and 6-port rows).",
      "Exact fundamental depends on the blower-driven chopper speed for a given install."
    ]
  },
  {
    id: "cal-steam-whistle",
    label: "Steam whistle chord reference",
    category: "steam-horn",
    sourceLabel: "Steam whistle acoustics reference plus closed-open pipe estimate",
    sourceUrls: [sourceUrls.steamWhistleReference],
    sourceConfidence: "engineering-estimate",
    referenceAtmosphere: "Hot steam raises the speed of sound above the 20 C air baseline",
    referenceMaterial: "Turned brass/bronze chime pipes over an annular jet",
    firstModeHz: noteFrequencyHz("A3"),
    responsePoints: notes(["A3", "C4", "E4"]),
    notes: [
      "Chime pipe pitches are closed-open quarter-wave estimates; steam temperature shifts them upward.",
      "Real whistles depend strongly on boiler pressure, bell geometry, and the annular jet."
    ]
  }
];

export function getCalibrationDataset(datasetId: string | undefined): MeasuredCalibrationDataset | undefined {
  if (!datasetId) return undefined;
  return calibrationDatasets.find((dataset) => dataset.id === datasetId);
}

export function hasCalibrationDataset(datasetId: string | undefined): boolean {
  return !datasetId || calibrationDatasets.some((dataset) => dataset.id === datasetId);
}

export function resolveCalibrationTargetHz(calibration: SolverCalibration): number {
  if (!calibration.enabled) return 0;
  const manualTargetHz = calibration.measuredFirstModeHz > 0 ? calibration.measuredFirstModeHz : 0;
  const dataset = getCalibrationDataset(calibration.datasetId);
  const datasetTargetHz = dataset?.firstModeHz ?? 0;
  if (datasetTargetHz <= 0) return manualTargetHz;
  if (manualTargetHz <= 0) return datasetTargetHz;
  const blend = clamp(calibration.datasetBlend ?? 1, 0, 1);
  return manualTargetHz * (1 - blend) + datasetTargetHz * blend;
}

export function computeDatasetCalibrationFactor(modeledFirstModeHz: number, calibration: SolverCalibration): DatasetCalibrationFit {
  const targetHz = resolveCalibrationTargetHz(calibration);
  const dataset = getCalibrationDataset(calibration.datasetId);
  const factor = calibration.enabled && targetHz > 0 && modeledFirstModeHz > 0 ? targetHz / modeledFirstModeHz : 1;
  const datasetErrorCents = targetHz > 0 && modeledFirstModeHz > 0 ? 1200 * Math.log2(targetHz / modeledFirstModeHz) : 0;
  return {
    factor,
    targetHz,
    datasetId: dataset?.id,
    datasetLabel: dataset?.label,
    datasetErrorCents
  };
}

function trainHornDataset(config: {
  id: string;
  label: string;
  sourceLabel: string;
  sourceUrls: string[];
  responsePoints: CalibrationResponsePoint[];
}): MeasuredCalibrationDataset {
  return {
    id: config.id,
    label: config.label,
    category: "train-horn",
    sourceLabel: config.sourceLabel,
    sourceUrls: config.sourceUrls,
    sourceConfidence: "engineering-estimate",
    referenceAtmosphere: "Dry air near 20 C, locomotive supply pressure treated as an editable emitter setting",
    referenceMaterial: "Cast aluminum or cast metal train-horn bells and manifold; exact alloy varies by production date",
    firstModeHz: Math.min(...config.responsePoints.map((point) => point.frequencyHz)),
    responsePoints: config.responsePoints,
    notes: [
      "Frequency points follow the same source-labeled note sets used by the real-world preset library.",
      "Use this as a measured/reference fitting aid; public primary drawings and certified frequency sweeps are incomplete."
    ]
  };
}

function notes(values: string[]): CalibrationResponsePoint[] {
  return values.map((note, index) => ({
    label: `Reference ${note}`,
    note,
    frequencyHz: noteFrequencyHz(note),
    magnitudeDb: -index * 3
  }));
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
  return 440 * 2 ** ((semitonesByNote[letter] + accidentalOffset + (octave - 4) * 12) / 12);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
