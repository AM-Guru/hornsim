import { createSoundGenerator, resolveGenerators } from "../model/generators";
import type { AcousticDesign } from "../model/types";
import { tuneGeneratorToSoundingFrequency } from "../physics/engine/tuning";

const voiced = new Map<string, AcousticDesign>();

// Lip-blown presets: the resonance the player's lips sit on, the note it must
// sound, and how hard the instrument is blown.
const brassVoicing: Record<string, { partialIndex: number; frequencyHz: number; supplyPressurePa: number; lipWidthMeters: number }> = {
  // Recorded vuvuzelas sound Bb3 (~235 Hz); stadium players blow them hard.
  "preset-vuvuzela": { partialIndex: 0, frequencyHz: 235, supplyPressurePa: 6_000, lipWidthMeters: 0.014 },
  // Tenor trombone, slide closed: second resonance is Bb2.
  "preset-trombone": { partialIndex: 1, frequencyHz: 116.54, supplyPressurePa: 3_500, lipWidthMeters: 0.012 }
};

// Prepare a preset for the physical engine: give it explicit sound generators
// and, for multi-note horns and whistles, cut each bell or pipe to length so
// the simulated air column sounds the documented note. (The original preset
// lengths were quarter-wave estimates that a flared bell does not obey.)
export function voicePresetPhysically(preset: AcousticDesign): AcousticDesign {
  const cached = voiced.get(preset.id);
  if (cached) return cached;
  let design: AcousticDesign = structuredClone(preset);
  const category = design.presetMetadata?.category;
  const estimates = design.presetMetadata?.frequencyEstimates ?? [];

  if (category === "steam-horn" && !design.generators) {
    // A steam whistle bell is a stopped pipe blown across its lip by an annular jet.
    const chimes = design.segments.filter((segment) => segment.id.startsWith("seg-chime"));
    const chimeEnds = new Set(chimes.map((segment) => segment.toNodeId));
    design.nodes = design.nodes.map((node) => (chimeEnds.has(node.id) ? { ...node, role: "cap" } : node));
    design.generators = chimes.map((segment, index) => {
      const generator = createSoundGenerator("air-jet", segment.id, index + 1, design.emitters[0]?.id);
      return {
        ...generator,
        label: `Steam slot · ${segment.label}`,
        // Effective stagnation pressure of the expanded jet at the bell lip.
        supplyPressurePa: 2_500,
        jet: { flueHeightMeters: 0.0015, mouthWidthMeters: 2 * Math.PI * segment.inletRadiusMeters * 0.9, cutUpMeters: 0.03, autoVoice: true }
      };
    });
  } else {
    const brass = brassVoicing[design.id];
    if (brass && !design.generators) design.embouchure = { enabled: true, partialIndex: brass.partialIndex };
    const generators = resolveGenerators(design);
    design.generators = generators;
    const lips = generators[0];
    if (brass && lips?.kind === "lip-reed" && lips.lips) {
      design.generators = [{ ...lips, supplyPressurePa: brass.supplyPressurePa, lips: { ...lips.lips, widthMeters: brass.lipWidthMeters } }, ...generators.slice(1)];
      const tuned = tuneGeneratorToSoundingFrequency(design, lips.id, brass.frequencyHz);
      if (tuned && Math.abs(tuned.cents) < 60) design = tuned.design;
    }
  }

  const tunable = category === "train-horn" || category === "steam-horn";
  const voices = design.generators ?? [];
  if (tunable && estimates.length === voices.length) {
    voices.forEach((generator, index) => {
      const tuned = tuneGeneratorToSoundingFrequency(design, generator.id, estimates[index].frequencyHz);
      if (tuned && Math.abs(tuned.cents) < 60) design = tuned.design;
    });
    const metadata = design.presetMetadata!;
    design.presetMetadata = {
      ...metadata,
      dimensions: { ...metadata.dimensions, bellLengthsMeters: voices.map((generator) => design.segments.find((segment) => segment.id === generator.segmentId)?.lengthMeters ?? 0) }
    };
  }
  voiced.set(preset.id, design);
  return design;
}
