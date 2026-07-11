import { presetDesigns } from "../presets/presets";
import { findReferenceForDesign, referenceSampleUrl } from "./referenceSamples";

describe("reference samples", () => {
  it("matches the K5LA preset to the K5LA recording", () => {
    const design = presetDesigns.find((preset) => preset.id === "preset-nathan-k5la")!;
    const sample = findReferenceForDesign(design);
    expect(sample?.id).toBe("k5la");
    expect(referenceSampleUrl(sample!)).toBe("/calibration-samples/train-horn/train-horn-nathan-k5la-commons.ogg");
  });

  it("matches the Thunderbolt siren to a tornado-siren recording", () => {
    const design = presetDesigns.find((preset) => preset.id === "preset-federal-thunderbolt")!;
    expect(findReferenceForDesign(design)?.id).toBe("thunderbolt");
  });

  it("falls back by category for the SD-10 siren", () => {
    const design = presetDesigns.find((preset) => preset.id === "preset-federal-sd10")!;
    expect(findReferenceForDesign(design)?.category).toBe("siren");
  });

  it("returns null for a hand-drawn design without preset metadata", () => {
    const design = presetDesigns.find((preset) => preset.id === "preset-cone")!;
    expect(findReferenceForDesign(design)).toBeNull();
  });
});
