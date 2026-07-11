import type { AcousticSegment } from "../model/types";
import { estimateSegmentWallResonance, estimateStructuralLoss } from "./materialResonance";
import { getMaterialById } from "./materials";
import { createDefaultVectorSurface } from "./surfaceGeometry";

const segment: AcousticSegment = {
  id: "seg",
  label: "Segment",
  fromNodeId: "a",
  toNodeId: "b",
  profile: "cylinder",
  lengthMeters: 1,
  inletRadiusMeters: 0.02,
  outletRadiusMeters: 0.02,
  wallThicknessMeters: 0.001,
  materialId: "brass",
  roughnessMeters: 0.000001,
  surfaceFinish: "smooth",
  surface: createDefaultVectorSurface()
};

describe("material resonance", () => {
  it("estimates higher wall resonance for stiffer low-density materials", () => {
    const plastic = estimateSegmentWallResonance(segment, getMaterialById("polycarbonate"));
    const nanotube = estimateSegmentWallResonance(segment, getMaterialById("carbon-nanotube"));

    expect(nanotube.ringFrequencyHz).toBeGreaterThan(plastic.ringFrequencyHz);
  });

  it("increases structural loss near material resonance", () => {
    const material = getMaterialById("brass");
    const resonance = estimateSegmentWallResonance(segment, material);

    expect(estimateStructuralLoss(material, resonance.ringFrequencyHz, resonance.ringFrequencyHz)).toBeGreaterThan(
      estimateStructuralLoss(material, 100, resonance.ringFrequencyHz)
    );
  });
});
