import type { AcousticSegment, Material } from "../model/types";

export interface SegmentWallResonance {
  ringFrequencyHz: number;
  couplingCoefficient: number;
}

export function estimateSegmentWallResonance(segment: AcousticSegment, material: Material): SegmentWallResonance {
  const meanRadius = Math.max((segment.inletRadiusMeters + segment.outletRadiusMeters) / 2, 0.0001);
  const thickness = Math.max(segment.wallThicknessMeters, 0.000001);
  const stiffnessDensityRatio = material.youngsModulusPa / Math.max(material.densityKgM3 * (1 - material.poissonRatio ** 2), 1);
  const shellWaveSpeed = Math.sqrt(stiffnessDensityRatio);
  const ringFrequencyHz = (shellWaveSpeed * thickness) / (2 * Math.PI * meanRadius ** 2);
  const couplingCoefficient = Math.min(1, Math.max(0.02, (meanRadius / thickness) * material.dampingLossFactor * 0.5));

  return {
    ringFrequencyHz,
    couplingCoefficient
  };
}

export function estimateStructuralLoss(material: Material, frequencyHz: number, resonanceHz: number): number {
  const bandwidthHz = Math.max(resonanceHz * 0.2, 1);
  const normalizedDetune = (frequencyHz - resonanceHz) / bandwidthHz;
  const resonanceGain = 1 / (1 + normalizedDetune * normalizedDetune);
  return material.dampingLossFactor * (1 + resonanceGain * 8);
}
