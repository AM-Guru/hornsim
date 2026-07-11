import type { AcousticDesign, PresetCategory } from "../model/types";

export interface ReferenceSample {
  id: string;
  file: string;
  displayName: string;
  attribution: string;
  license: string;
  sourceUrl: string;
  category: PresetCategory;
  keywords: string[];
}

// Curated subset of public/calibration-samples that line up with the built-in
// presets, so the user can A/B the HornSim output against a real recording.
// Files are served from public/ at /calibration-samples/... Attribution and
// license are shown in the UI as the CC/PD terms require.
export const referenceSamples: ReferenceSample[] = [
  { id: "k5la", file: "train-horn/train-horn-nathan-k5la-commons.ogg", displayName: "Nathan AirChime K5LA (Wikimedia)", attribution: "HarveyHenkelmann via Wikimedia Commons", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:AirChime_K5LA.ogg", category: "train-horn", keywords: ["k5la"] },
  { id: "p5", file: "train-horn/train-horn-nathan-p5-commons.ogg", displayName: "Nathan AirChime P5 (Wikimedia)", attribution: "HarveyHenkelmann via Wikimedia Commons", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Nathan_P5.ogg", category: "train-horn", keywords: ["p5", "p-12345"] },
  { id: "m5", file: "train-horn/train-horn-nathan-m5-commons.ogg", displayName: "Nathan AirChime M5 (Wikimedia)", attribution: "HarveyHenkelmann via Wikimedia Commons", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Nathan_M5.ogg", category: "train-horn", keywords: ["m5"] },
  { id: "s5t", file: "train-horn/train-horn-leslie-s5t-commons.ogg", displayName: "Leslie S-5T (Wikimedia)", attribution: "HarveyHenkelmann via Wikimedia Commons", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Leslie_S-5T.ogg", category: "train-horn", keywords: ["s5t", "s-5t", "rs5t"] },
  { id: "s3l", file: "train-horn/train-horn-leslie-s3l-commons.ogg", displayName: "Leslie S-3L (Wikimedia)", attribution: "HarveyHenkelmann via Wikimedia Commons", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Leslie_S-3L.ogg", category: "train-horn", keywords: ["s3l", "s-3l", "rs3l"] },
  { id: "a200", file: "train-horn/train-horn-leslie-a200-156-commons.ogg", displayName: "Leslie Tyfon A200-156 (Wikimedia)", attribution: "HarveyHenkelmann via Wikimedia Commons", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Leslie_A200-156.ogg", category: "train-horn", keywords: ["a-200", "a200"] },
  { id: "wabco-e2", file: "train-horn/train-horn-wabco-e2-commons.ogg", displayName: "WABCO E2 (Wikimedia)", attribution: "HarveyHenkelmann via Wikimedia Commons", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:WABCO_E2.ogg", category: "train-horn", keywords: ["wabco", "e2", "westinghouse"] },
  { id: "thunderbolt", file: "tornado-siren/tornado-siren-thunderbolt-1003-commons.ogg", displayName: "Federal Signal Thunderbolt 1003 (Wikimedia)", attribution: "Ben Franske via Wikimedia Commons", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Federal_Signal_Thunderbolt_1003_video.ogv", category: "siren", keywords: ["thunderbolt"] },
  { id: "aca", file: "tornado-siren/tornado-siren-aca-allertor-125-commons.ogg", displayName: "ACA Allertor 125 tornado siren (Wikimedia)", attribution: "Ben Franske via Wikimedia Commons", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:ACA_Allertor_125_video.ogv", category: "siren", keywords: ["tornado", "allertor", "aca"] },
  { id: "sd10", file: "tornado-siren/tornado-siren-aca-allertor-125-commons.ogg", displayName: "Dual-tone tornado siren reference (Wikimedia)", attribution: "Ben Franske via Wikimedia Commons", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:ACA_Allertor_125_video.ogv", category: "siren", keywords: ["sd-10", "sd10"] },
  { id: "luftschutz", file: "air-raid-siren/air-raid-siren-luftschutzsirene-commons.ogg", displayName: "Luftschutzsirene air-raid siren (Wikimedia)", attribution: "Jeuwre via Wikimedia Commons", license: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:De-Luftschutzsirene.ogg", category: "siren", keywords: ["air raid", "air-raid", "wwii", "wartime"] },
  { id: "steam", file: "steam-whistle/steam-whistle-red-library-boat-steam-whistle.mp3", displayName: "Steamboat whistle (Red Library, Archive.org)", attribution: "Red Library: Bells, Horns, Whistles via Internet Archive", license: "CC0 1.0", sourceUrl: "https://archive.org/details/Red_Library_Bells_Horns_Whistles", category: "steam-horn", keywords: ["steam", "whistle"] },
  { id: "vuvuzela", file: "vuvuzela/vuvuzela-single-note-commons.ogg", displayName: "Vuvuzela single note (Wikimedia)", attribution: "DisillusionedBitterAndKnackered via Wikimedia Commons", license: "CC BY-SA 3.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Vuvuzela_single_note.ogg", category: "wind-instrument", keywords: ["vuvuzela"] },
  { id: "trumpet", file: "wind-instrument/wind-instrument-trumpet-f5-commons.ogg", displayName: "Trumpet F5 (Wikimedia)", attribution: "ПростоУчастник via Wikimedia Commons", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/File:06._F5-trumpet.ogg", category: "wind-instrument", keywords: ["trumpet"] },
  { id: "trombone", file: "wind-instrument/wind-instrument-trombone-blowing-archive.ogg", displayName: "Trombone (Archive.org)", attribution: "Shayne Ragg via Internet Archive", license: "Public Domain Mark 1.0", sourceUrl: "https://archive.org/details/Trombone_201711", category: "wind-instrument", keywords: ["trombone"] },
  { id: "rocket", file: "rocket-nozzle/rocket-nozzle-delta-2-launch-nasa.ogg", displayName: "NASA Delta II launch (Archive.org)", attribution: "NASA Audio Highlight Reels via Internet Archive", license: "NASA media usage terms", sourceUrl: "https://archive.org/details/NasaAudioHighlightReels", category: "nozzle", keywords: ["rocket", "nozzle"] }
];

export function findReferenceForDesign(design: AcousticDesign): ReferenceSample | null {
  const haystack = `${design.name} ${design.presetMetadata?.model ?? ""} ${design.presetMetadata?.manufacturer ?? ""}`.toLowerCase();
  const keywordMatch = referenceSamples.find((sample) => sample.keywords.some((keyword) => haystack.includes(keyword)));
  if (keywordMatch) return keywordMatch;
  const category = design.presetMetadata?.category;
  if (category) return referenceSamples.find((sample) => sample.category === category) ?? null;
  return null;
}

export function referenceSampleUrl(sample: ReferenceSample): string {
  return `/calibration-samples/${sample.file}`;
}
