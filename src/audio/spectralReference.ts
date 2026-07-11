import type { AcousticDesign, SourceConfidence } from "../model/types";

// Tagged control spectra measured from real-instrument recordings: the ground
// truth our synthesis is compared against. Each entry says exactly what was
// played (instrument, valve combination, note, dynamics) and how the numbers
// were measured, so a synthesized note can be judged number-to-number instead
// of by ear.
export interface SpectrumReference {
  id: string;
  label: string;
  instrument: string;
  // Pressed valve numbers; [] = open horn.
  valveCombination: number[];
  noteName: string;
  concertFundamentalHz: number;
  dynamics: string;
  // dB relative to the strongest harmonic (h1 first).
  harmonicLevelsDb: number[];
  spectralCentroidHz: number;
  recording: {
    file: string;
    attribution: string;
    license: string;
    sourceUrl: string;
  };
  measurement: string;
  sourceConfidence: SourceConfidence;
}

// All five notes below are one player and one instrument (the same Wikimedia
// Commons series, CC0), sounding harmonics 2-6 of the open Bb trumpet ladder:
// Bb3, F4, Bb4, D5, F5 — a register-spanning control set for both the
// spectral envelope and the bore's intonation ladder. Measurement for every
// entry: 8192-pt Hann FFT averaged over the loudest sustained third of the
// note (steady state, attack/release excluded), harmonic peak within ±3% of
// k·f0, f0 refined by parabolic interpolation.
const seriesRecording = (file: string, sourceFile: string) => ({
  file: `wind-instrument/${file}`,
  attribution: "ПростоУчастник via Wikimedia Commons",
  license: "CC0",
  sourceUrl: `https://commons.wikimedia.org/wiki/File:${sourceFile}`
});

export const spectrumReferences: SpectrumReference[] = [
  {
    id: "trumpet-bb3-open",
    label: "Bb trumpet · Bb3 · open horn",
    instrument: "trumpet",
    valveCombination: [],
    noteName: "Bb3 (concert)",
    concertFundamentalHz: 233.1,
    dynamics: "mf",
    harmonicLevelsDb: [-2.2, -4.2, -0.8, -3.2, -3.5, -2.2, 0, -6.5, -9.2, -9.9],
    spectralCentroidHz: 1475,
    recording: seriesRecording("wind-instrument-trumpet-bb3-commons.ogg", "02._B3-flat-trumpet.ogg"),
    measurement: "8192-pt Hann FFT, steady-state average, f0 = 233.1 Hz",
    sourceConfidence: "sourced"
  },
  {
    id: "trumpet-f4-open",
    label: "Bb trumpet · F4 · open horn",
    instrument: "trumpet",
    valveCombination: [],
    noteName: "F4 (concert)",
    concertFundamentalHz: 349.1,
    dynamics: "mf",
    harmonicLevelsDb: [-0.9, -3.2, 0, -5.8, -6.4, -1.3, -5.7, -8.0, -12.8, -16.5],
    spectralCentroidHz: 1923,
    recording: seriesRecording("wind-instrument-trumpet-f4-commons.ogg", "03._F4-trumpet.ogg"),
    measurement: "8192-pt Hann FFT, steady-state average, f0 = 349.1 Hz",
    sourceConfidence: "sourced"
  },
  {
    id: "trumpet-bb4-open",
    label: "Bb trumpet · Bb4 · open horn",
    instrument: "trumpet",
    valveCombination: [],
    noteName: "Bb4 (concert)",
    concertFundamentalHz: 466.4,
    dynamics: "mf",
    harmonicLevelsDb: [0, -1.9, -6.2, -0.8, -1.5, -10.1, -15.6, -19.7, -20.8, -26.8],
    spectralCentroidHz: 1944,
    recording: seriesRecording("wind-instrument-trumpet-bb4-commons.ogg", "04._B4-flat-trumpet.ogg"),
    measurement: "8192-pt Hann FFT, steady-state average, f0 = 466.4 Hz",
    sourceConfidence: "sourced"
  },
  {
    id: "trumpet-d5-open",
    label: "Bb trumpet · D5 · open horn",
    instrument: "trumpet",
    valveCombination: [],
    noteName: "D5 (concert)",
    concertFundamentalHz: 587.5,
    dynamics: "mf",
    harmonicLevelsDb: [-2.7, 0, -4.3, -11.4, -13.5, -18.4, -25.9, -33.5, -40.8, -47.8],
    spectralCentroidHz: 1963,
    recording: seriesRecording("wind-instrument-trumpet-d5-commons.ogg", "05._D5-trumpet.ogg"),
    measurement: "8192-pt Hann FFT, steady-state average, f0 = 587.5 Hz",
    sourceConfidence: "sourced"
  },
  {
    id: "trumpet-f5-open",
    label: "Bb trumpet · F5 · open horn",
    instrument: "trumpet",
    valveCombination: [],
    noteName: "F5 (concert)",
    concertFundamentalHz: 697.4,
    dynamics: "mf",
    harmonicLevelsDb: [-4.1, 0, -12.4, -13.5, -21.3, -33.1, -39.1, -49.0, -44.2, -54.3],
    spectralCentroidHz: 1899,
    recording: seriesRecording("wind-instrument-trumpet-f5-commons.ogg", "06._F5-trumpet.ogg"),
    measurement: "8192-pt Hann FFT, steady-state average, f0 = 697.4 Hz",
    sourceConfidence: "sourced"
  }
];

// Pick the control spectrum that matches the design's instrument. When more
// tagged recordings exist (other notes, valve combinations, dynamics), the
// nearest fundamental to the played note wins.
export function findSpectrumReference(design: AcousticDesign, playedFundamentalHz?: number): SpectrumReference | null {
  const haystack = `${design.name} ${design.description}`.toLowerCase();
  const candidates = spectrumReferences.filter((reference) => haystack.includes(reference.instrument));
  if (candidates.length === 0) return null;
  if (!playedFundamentalHz || candidates.length === 1) return candidates[0];
  return candidates.reduce((best, candidate) =>
    Math.abs(Math.log(candidate.concertFundamentalHz / playedFundamentalHz)) <
    Math.abs(Math.log(best.concertFundamentalHz / playedFundamentalHz))
      ? candidate
      : best
  );
}
