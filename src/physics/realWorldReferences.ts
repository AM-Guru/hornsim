import { resolveGenerators } from "../model/generators";
import type { AcousticDesign } from "../model/types";
import { centsBetween } from "./engine/analysis";
import type { CalibratedDesign } from "./engine/render";

// What is known about the real horn behind a preset: the notes its maker or
// the literature publishes, and what the bundled recording actually measures.
// Recording figures come from scripts/analyze-recordings.py (long-term
// spectrum of the loudest 40% of frames, parabolic peak interpolation).

export interface ReferenceToneSet {
  frequenciesHz: number[];
  source: string;
  sourceUrl?: string;
}

export interface RecordingToneSet {
  // Path under public/calibration-samples.
  file: string;
  frequenciesHz: number[];
  // Levels of harmonics 1..n of a single-note horn, dB relative to the strongest.
  harmonicLevelsDb?: number[];
  note?: string;
}

export interface RealWorldReference {
  presetId: string;
  // "voices": each tone is one bell, rotor or oscillator sounding at once.
  // "resonances": the tones are a ladder of notes played one at a time on one
  // air column (a brass instrument's open partials).
  compare: "voices" | "resonances";
  published?: ReferenceToneSet;
  recording?: RecordingToneSet;
}

const IRVINE = { source: "T. Irvine, Train Horn Acoustics (Vibrationdata, June 2003)", sourceUrl: "https://www.vibrationdata.com/Newsletters/June2003_NL.pdf" };

export const realWorldReferences: RealWorldReference[] = [
  {
    presetId: "preset-nathan-k5la",
    compare: "voices",
    published: { frequenciesHz: [311.13, 369.99, 415.3, 493.88, 622.25], ...IRVINE },
    recording: { file: "train-horn/train-horn-nathan-k5la-commons.ogg", frequenciesHz: [321, 388, 434, 518, 642], note: "Every bell 3-4% sharp of the factory notes." }
  },
  {
    presetId: "preset-nathan-k3la",
    compare: "voices",
    published: { frequenciesHz: [311.13, 369.99, 493.88], ...IRVINE }
  },
  {
    presetId: "preset-nathan-k3h",
    compare: "voices",
    published: { frequenciesHz: [311.13, 369.99, 466.16], ...IRVINE }
  },
  {
    presetId: "preset-nathan-k5h",
    compare: "voices",
    published: { frequenciesHz: [311.13, 369.99, 466.16, 523.25, 622.25], ...IRVINE }
  },
  {
    presetId: "preset-nathan-p5",
    compare: "voices",
    published: { frequenciesHz: [277.18, 329.63, 392, 440, 554.37], ...IRVINE },
    recording: { file: "train-horn/train-horn-nathan-p5-commons.ogg", frequenciesHz: [270, 315, 371, 430, 522], note: "This horn sounds 40-100 cents flat of the original factory tuning." }
  },
  {
    presetId: "preset-nathan-p5a",
    compare: "voices",
    published: { frequenciesHz: [277.18, 329.63, 392, 466.16, 554.37], ...IRVINE }
  },
  {
    presetId: "preset-nathan-p3",
    compare: "voices",
    published: { frequenciesHz: [277.18, 329.63, 440], ...IRVINE }
  },
  {
    presetId: "preset-nathan-m5",
    compare: "voices",
    published: { frequenciesHz: [277.18, 329.63, 392, 440, 554.37], ...IRVINE },
    recording: { file: "train-horn/train-horn-nathan-m5-commons.ogg", frequenciesHz: [286, 334, 389, 464, 569] }
  },
  {
    presetId: "preset-leslie-s3l",
    compare: "voices",
    published: { frequenciesHz: [255, 311, 440], ...IRVINE },
    recording: { file: "train-horn/train-horn-leslie-s3l-commons.ogg", frequenciesHz: [263, 321, 455], note: "About 3% sharp of the published RS-3L pitches." }
  },
  {
    presetId: "preset-leslie-s5t",
    compare: "voices",
    recording: { file: "train-horn/train-horn-leslie-s5t-commons.ogg", frequenciesHz: [263, 320, 371, 445, 559], note: "The preset uses the published RS-3L pitches for its three shared bells, so it sits about 3% under this recording." }
  },
  {
    presetId: "preset-leslie-a200",
    compare: "voices",
    recording: { file: "train-horn/train-horn-leslie-a200-156-commons.ogg", frequenciesHz: [154], harmonicLevelsDb: [0, -8, -9, -12], note: "Harmonics 8-15 are still within 8-12 dB of the fundamental." }
  },
  {
    presetId: "preset-wabco-e2",
    compare: "voices",
    recording: { file: "train-horn/train-horn-wabco-e2-commons.ogg", frequenciesHz: [151], note: "Harmonics 1-14 all lie within 7-17 dB of the strongest: a very bright honk." }
  },
  {
    presetId: "preset-federal-thunderbolt",
    compare: "voices",
    published: { frequenciesHz: [540, 648], source: "Dual-tone 1000T/1003 chopper: 5 and 6 ports, a 6:5 minor third", sourceUrl: "https://en.wikipedia.org/wiki/Thunderbolt_(siren)" },
    recording: { file: "tornado-siren/tornado-siren-thunderbolt-1003-commons.ogg", frequenciesHz: [540, 648], note: "A sum tone near 1187 Hz is also present at about -6 dB." }
  },
  {
    presetId: "preset-tornado-dual",
    compare: "voices",
    recording: { file: "tornado-siren/tornado-siren-aca-allertor-125-commons.ogg", frequenciesHz: [498, 663], note: "9 and 12 ports: a 4:3 perfect fourth." }
  },
  {
    presetId: "preset-air-raid-siren",
    compare: "voices",
    recording: { file: "air-raid-siren/air-raid-siren-ukraine-commons.ogg", frequenciesHz: [389], note: "Steady top note of the wail; a second recording (China) measures 388 Hz." }
  },
  {
    presetId: "preset-wwii-air-raid",
    compare: "voices",
    recording: { file: "air-raid-siren/air-raid-siren-luftschutzsirene-commons.ogg", frequenciesHz: [398], note: "A 2.2 s clip; European motor sirens are specified near 400 Hz." }
  },
  {
    presetId: "preset-steam-single",
    compare: "voices",
    recording: { file: "steam-whistle/steam-whistle-red-library-boat-steam-whistle.mp3", frequenciesHz: [159], harmonicLevelsDb: [0, -8, -21] }
  },
  {
    presetId: "preset-vuvuzela",
    compare: "voices",
    published: { frequenciesHz: [235], source: "Vuvuzela (Wikipedia): about 235 Hz, B flat below middle C", sourceUrl: "https://en.wikipedia.org/wiki/Vuvuzela" },
    recording: { file: "vuvuzela/vuvuzela-single-note-commons.ogg", frequenciesHz: [236], harmonicLevelsDb: [0, 0, -8, -4] }
  },
  {
    presetId: "preset-trumpet",
    compare: "resonances",
    published: { frequenciesHz: [233.08, 349.23, 466.16, 587.33, 698.46], source: "Open notes of a B flat trumpet: partials 2-6 of its 1.48 m air column", sourceUrl: "https://en.wikipedia.org/wiki/Trumpet" },
    recording: { file: "wind-instrument/wind-instrument-trumpet-bb3-commons.ogg", frequenciesHz: [233, 349, 466, 588, 698], note: "Five tagged recordings, B flat 3 to F5." }
  },
  {
    presetId: "preset-trombone",
    compare: "resonances",
    published: { frequenciesHz: [116.54, 174.61], source: "Tenor trombone, slide closed: partials 2-3 (B flat 2, F3)", sourceUrl: "https://en.wikipedia.org/wiki/Trombone" }
  },
  {
    presetId: "preset-bugle",
    compare: "resonances",
    published: { frequenciesHz: [233.08, 349.23, 466.16], source: "B flat bugle open notes (partials 2-4)" }
  },
  {
    presetId: "preset-eas-attention",
    compare: "voices",
    published: { frequenciesHz: [853, 960], source: "Emergency Alert System attention signal: 853 and 960 Hz together for 8-25 s", sourceUrl: "https://en.wikipedia.org/wiki/Emergency_Alert_System" }
  },
  {
    presetId: "preset-noaa-weather-alert",
    compare: "voices",
    published: { frequenciesHz: [1050], source: "NOAA Weather Radio 1050 Hz warning alarm tone", sourceUrl: "https://en.wikipedia.org/wiki/NOAA_Weather_Radio" }
  },
  {
    presetId: "preset-ship-horn",
    compare: "voices",
    recording: { file: "generic-horn/generic-horn-ship-horns-sound-effects-2.ogg", frequenciesHz: [142], note: "A generic ship-horn effect, not this exact whistle." }
  }
];

export function findRealWorldReference(design: Pick<AcousticDesign, "id">): RealWorldReference | null {
  return realWorldReferences.find((reference) => reference.presetId === design.id) ?? null;
}

// The tones the physical model produces, in the same sense as the reference:
// one per sounding voice, or the playable resonance ladder of the air column.
export function modelTonesHz(design: AcousticDesign, result: Pick<CalibratedDesign, "reports" | "analysis">, compare: RealWorldReference["compare"] = "voices"): number[] {
  const tones: number[] = [];
  for (const generator of resolveGenerators(design)) {
    if (!generator.enabled) continue;
    const report = result.reports.find((candidate) => candidate.generatorId === generator.id);
    const voice = result.analysis.voices.find((candidate) => candidate.generatorId === generator.id);
    if (compare === "resonances") {
      tones.push(...(report?.resonances ?? []).map((resonance) => resonance.frequencyHz));
    } else if (generator.kind === "siren-chopper") {
      // Each rotor row chops the air at ports x rev/s once it is up to speed.
      for (const rotor of design.timeline?.sirenRotors ?? []) {
        if (rotor.enabled) tones.push((rotor.rpm / 60) * Math.max(rotor.ports, rotor.blades, 1));
      }
    } else if (generator.kind === "electro-driver" && generator.driver) {
      tones.push(generator.driver.lowFrequencyHz);
      if (generator.driver.program !== "steady") tones.push(generator.driver.highFrequencyHz);
    } else if (voice && voice.clarity > 0.5 && voice.soundingFrequencyHz > 0) {
      tones.push(voice.soundingFrequencyHz);
    } else if (report && report.targetFrequencyHz > 0) {
      tones.push(report.targetFrequencyHz);
    }
  }
  return tones.filter((tone) => tone > 0).sort((a, b) => a - b);
}

export interface ReferenceToneMatch {
  publishedHz: number | null;
  recordedHz: number | null;
  modelHz: number | null;
  // Model minus reference, in cents; null when that reference is missing.
  centsVsPublished: number | null;
  centsVsRecording: number | null;
}

function nearest(tones: number[], targetHz: number): number | null {
  let best: number | null = null;
  for (const tone of tones) {
    if (best === null || Math.abs(centsBetween(tone, targetHz)) < Math.abs(centsBetween(best, targetHz))) best = tone;
  }
  return best;
}

// One row per documented tone: what is published, what the recording
// measures, and the closest tone the model sounds.
export function matchReference(reference: RealWorldReference, modelHz: number[]): ReferenceToneMatch[] {
  const published = reference.published?.frequenciesHz ?? [];
  const recorded = reference.recording?.frequenciesHz ?? [];
  const count = Math.max(published.length, recorded.length);
  const rows: ReferenceToneMatch[] = [];
  for (let index = 0; index < count; index += 1) {
    const publishedHz = published[index] ?? null;
    const recordedHz = recorded[index] ?? null;
    const anchor = publishedHz ?? recordedHz!;
    const model = nearest(modelHz, anchor);
    rows.push({
      publishedHz,
      recordedHz,
      modelHz: model,
      centsVsPublished: model !== null && publishedHz !== null ? centsBetween(model, publishedHz) : null,
      centsVsRecording: model !== null && recordedHz !== null ? centsBetween(model, recordedHz) : null
    });
  }
  return rows;
}

export function worstCents(rows: ReferenceToneMatch[]): number {
  return rows.reduce((worst, row) => Math.max(worst, Math.abs(row.centsVsPublished ?? row.centsVsRecording ?? 0)), 0);
}
