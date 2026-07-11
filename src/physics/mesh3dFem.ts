import type { AcousticDesign, AcousticSegment, VectorControlPoint } from "../model/types";
import type { GasProperties } from "./gases";
import { getMaterialById } from "./materials";
import type { ResolvedSolverProfile } from "./solverProfiles";

export interface Mesh3DFemNode {
  id: number;
  segmentId: string;
  xMeters: number;
  yMeters: number;
  zMeters: number;
  radiusMeters: number;
}

export interface Mesh3DFemElement {
  id: number;
  segmentId: string;
  nodeIds: number[];
  volumeMeters3: number;
  materialDensityKgM3: number;
  stiffnessPa: number;
}

export interface Mesh3DFemModel {
  nodes: Mesh3DFemNode[];
  elements: Mesh3DFemElement[];
  activeSegmentIds: string[];
  nodeCount: number;
  elementCount: number;
  totalLengthMeters: number;
  volumeMeters3: number;
  averageRadiusMeters: number;
  minRadiusMeters: number;
  maxRadiusMeters: number;
  averageWallThicknessMeters: number;
  averageMaterialDensityKgM3: number;
  averageStiffnessPa: number;
  averageMaterialLoss: number;
  acousticFirstModeHz: number;
  materialWaveSpeedMS: number;
  gasSpeedOfSoundMS: number;
  meshResolution: {
    axialCells: number;
    radialCells: number;
    angularCells: number;
    extrusionCells: number;
  };
}

export interface Mesh3DFemCorrection {
  modalFrequencyScale: number;
  responseGainDb: number;
  structuralDamping: number;
  materialFrequencyHz: number;
  meshCoupling: number;
  nodeCount: number;
  elementCount: number;
  volumeMeters3: number;
}

export interface Mesh3DFemModeEstimate {
  index: number;
  frequencyHz: number;
  structuralShare: number;
}

export function buildMesh3DFemModel(
  design: AcousticDesign,
  profile: ResolvedSolverProfile,
  gas: GasProperties
): Mesh3DFemModel {
  const activeSegments = design.segments.filter((segment) => segment.surface.dimensionality === "three-d");
  const nodes: Mesh3DFemNode[] = [];
  const elements: Mesh3DFemElement[] = [];
  let totalLengthMeters = 0;
  let totalVolumeMeters3 = 0;
  let radiusMoment = 0;
  let radiusWeight = 0;
  let minRadiusMeters = Number.POSITIVE_INFINITY;
  let maxRadiusMeters = 0;
  let materialDensityMoment = 0;
  let stiffnessMoment = 0;
  let materialLossMoment = 0;
  let thicknessMoment = 0;
  let axialCellsTotal = 0;
  let radialCellsMax = 0;
  let angularCellsMax = 0;
  let extrusionCellsMax = 0;

  for (const segment of activeSegments) {
    const material = design.materials.find((candidate) => candidate.id === segment.materialId) ?? getMaterialById(segment.materialId);
    const axialCells = Math.max(
      1,
      Math.round(Math.max(segment.surface.axialSegments, segment.lengthMeters * profile.sliceCountPerMeter))
    );
    const radialCells = Math.max(1, Math.round(segment.surface.radialSegments));
    const sweepFraction = clamp(Math.abs(segment.surface.sweepAngleDegrees) / 360, 0.05, 1);
    const angularCells = Math.max(1, Math.round(radialCells * sweepFraction));
    const maxSegmentRadius = Math.max(segment.inletRadiusMeters, segment.outletRadiusMeters, ...segment.surface.controlPoints.map((point) => point.radiusMeters));
    const extrusionCells = Math.max(1, Math.round(Math.max(segment.surface.extrusionDepthMeters, maxSegmentRadius * 0.2) / Math.max(maxSegmentRadius, 0.001) * 2));
    const segmentNodeIds = new Map<string, number>();
    const lengthStep = Math.max(segment.lengthMeters, 0.001) / axialCells;

    for (let axialIndex = 0; axialIndex <= axialCells; axialIndex += 1) {
      const progress = axialIndex / axialCells;
      const radiusMeters = sampleSegmentRadius(segment, progress);
      const center = sampleSegmentCenter(segment, progress);
      minRadiusMeters = Math.min(minRadiusMeters, radiusMeters);
      maxRadiusMeters = Math.max(maxRadiusMeters, radiusMeters);

      for (let radialIndex = 0; radialIndex <= radialCells; radialIndex += 1) {
        const radialFraction = radialIndex / radialCells;
        const shellRadius = Math.max(0.0001, radiusMeters * radialFraction);
        for (let angularIndex = 0; angularIndex <= angularCells; angularIndex += 1) {
          const angle = (angularIndex / angularCells) * Math.PI * 2 * sweepFraction;
          for (let extrusionIndex = 0; extrusionIndex <= extrusionCells; extrusionIndex += 1) {
            const extrusionOffset = segment.surface.extrusionDepthMeters * (extrusionIndex / extrusionCells - 0.5);
            const bevelOffset = segment.surface.bevelRadiusMeters * Math.sin(Math.PI * progress);
            const id = nodes.length;
            segmentNodeIds.set(keyFor(axialIndex, radialIndex, angularIndex, extrusionIndex), id);
            nodes.push({
              id,
              segmentId: segment.id,
              xMeters: center.xMeters,
              yMeters: center.yMeters + Math.cos(angle) * Math.max(0.0001, shellRadius - bevelOffset),
              zMeters: center.zMeters + Math.sin(angle) * Math.max(0.0001, shellRadius - bevelOffset) + extrusionOffset,
              radiusMeters: shellRadius
            });
          }
        }
      }
    }

    for (let axialIndex = 0; axialIndex < axialCells; axialIndex += 1) {
      const progress = (axialIndex + 0.5) / axialCells;
      const radiusMeters = sampleSegmentRadius(segment, progress);
      const sweepAreaScale = sweepFraction;
      const extrusionScale = 1 + segment.surface.extrusionDepthMeters / Math.max(radiusMeters * 3, 0.001);
      for (let radialIndex = 0; radialIndex < radialCells; radialIndex += 1) {
        const innerRadius = radiusMeters * radialIndex / radialCells;
        const outerRadius = radiusMeters * (radialIndex + 1) / radialCells;
        const radialShellArea = Math.PI * (outerRadius ** 2 - innerRadius ** 2) * sweepAreaScale / angularCells;
        for (let angularIndex = 0; angularIndex < angularCells; angularIndex += 1) {
          for (let extrusionIndex = 0; extrusionIndex < extrusionCells; extrusionIndex += 1) {
            const nodeIds = [
              getNodeId(segmentNodeIds, axialIndex, radialIndex, angularIndex, extrusionIndex),
              getNodeId(segmentNodeIds, axialIndex + 1, radialIndex, angularIndex, extrusionIndex),
              getNodeId(segmentNodeIds, axialIndex + 1, radialIndex + 1, angularIndex, extrusionIndex),
              getNodeId(segmentNodeIds, axialIndex, radialIndex + 1, angularIndex, extrusionIndex),
              getNodeId(segmentNodeIds, axialIndex, radialIndex, angularIndex + 1, extrusionIndex + 1),
              getNodeId(segmentNodeIds, axialIndex + 1, radialIndex, angularIndex + 1, extrusionIndex + 1),
              getNodeId(segmentNodeIds, axialIndex + 1, radialIndex + 1, angularIndex + 1, extrusionIndex + 1),
              getNodeId(segmentNodeIds, axialIndex, radialIndex + 1, angularIndex + 1, extrusionIndex + 1)
            ];
            const volumeMeters3 = Math.max(1e-10, radialShellArea * lengthStep * extrusionScale / extrusionCells);
            elements.push({
              id: elements.length,
              segmentId: segment.id,
              nodeIds,
              volumeMeters3,
              materialDensityKgM3: material.densityKgM3,
              stiffnessPa: material.youngsModulusPa
            });
            totalVolumeMeters3 += volumeMeters3;
            radiusMoment += radiusMeters * volumeMeters3;
            radiusWeight += volumeMeters3;
            materialDensityMoment += material.densityKgM3 * volumeMeters3;
            stiffnessMoment += material.youngsModulusPa * volumeMeters3;
            materialLossMoment += material.dampingLossFactor * volumeMeters3;
            thicknessMoment += segment.wallThicknessMeters * volumeMeters3;
          }
        }
      }
    }

    totalLengthMeters += Math.max(segment.lengthMeters, 0.001);
    axialCellsTotal += axialCells;
    radialCellsMax = Math.max(radialCellsMax, radialCells);
    angularCellsMax = Math.max(angularCellsMax, angularCells);
    extrusionCellsMax = Math.max(extrusionCellsMax, extrusionCells);
  }

  const volumeDenominator = Math.max(totalVolumeMeters3, 1e-10);
  const averageRadiusMeters = radiusWeight > 0 ? radiusMoment / radiusWeight : 0.001;
  const averageMaterialDensityKgM3 = materialDensityMoment / volumeDenominator;
  const averageStiffnessPa = stiffnessMoment / volumeDenominator;
  const materialWaveSpeedMS = Math.sqrt(Math.max(averageStiffnessPa, 1) / Math.max(averageMaterialDensityKgM3, 0.001));

  return {
    nodes,
    elements,
    activeSegmentIds: activeSegments.map((segment) => segment.id),
    nodeCount: nodes.length,
    elementCount: elements.length,
    totalLengthMeters,
    volumeMeters3: totalVolumeMeters3,
    averageRadiusMeters,
    minRadiusMeters: Number.isFinite(minRadiusMeters) ? minRadiusMeters : 0,
    maxRadiusMeters,
    averageWallThicknessMeters: thicknessMoment / volumeDenominator,
    averageMaterialDensityKgM3,
    averageStiffnessPa,
    averageMaterialLoss: materialLossMoment / volumeDenominator,
    acousticFirstModeHz: gas.speedOfSoundMS / (4 * Math.max(totalLengthMeters, 0.001)),
    materialWaveSpeedMS,
    gasSpeedOfSoundMS: gas.speedOfSoundMS,
    meshResolution: {
      axialCells: axialCellsTotal,
      radialCells: radialCellsMax,
      angularCells: angularCellsMax,
      extrusionCells: extrusionCellsMax
    }
  };
}

export function computeMesh3DFemCorrection(model: Mesh3DFemModel): Mesh3DFemCorrection {
  if (model.elementCount === 0 || model.nodeCount === 0) {
    return {
      modalFrequencyScale: 1,
      responseGainDb: 0,
      structuralDamping: 0,
      materialFrequencyHz: 0,
      meshCoupling: 0,
      nodeCount: 0,
      elementCount: 0,
      volumeMeters3: 0
    };
  }

  const radiusSpan = Math.max(0, model.maxRadiusMeters - model.minRadiusMeters);
  const flareRatio = radiusSpan / Math.max(model.totalLengthMeters, 0.001);
  const thicknessRatio = model.averageWallThicknessMeters / Math.max(model.averageRadiusMeters, 0.001);
  const materialFrequencyHz = clamp(
    (model.materialWaveSpeedMS / (2 * Math.PI * Math.max(model.averageRadiusMeters, 0.001))) * Math.sqrt(Math.max(thicknessRatio, 0.0001)) * 0.12,
    20,
    24000
  );
  const acousticReferenceHz = Math.max(model.acousticFirstModeHz, 1);
  const stiffnessCoupling = clamp(Math.log2(materialFrequencyHz / acousticReferenceHz) * 0.018, -0.08, 0.08);
  const shapeCoupling = clamp(flareRatio * 0.045, 0, 0.14);
  const meshCoupling = clamp((model.meshResolution.radialCells + model.meshResolution.angularCells + model.meshResolution.extrusionCells) / 128, 0.02, 0.18);
  const modalFrequencyScale = clamp(1 - shapeCoupling + stiffnessCoupling + meshCoupling * 0.08, 0.76, 1.24);
  const responseGainDb = 20 * Math.log10(1 + Math.min(2.5, flareRatio * 0.35 + meshCoupling));
  const structuralDamping = clamp(model.averageMaterialLoss + meshCoupling * 0.02 + thicknessRatio * 0.01, 0.0001, 0.35);

  return {
    modalFrequencyScale,
    responseGainDb,
    structuralDamping,
    materialFrequencyHz,
    meshCoupling,
    nodeCount: model.nodeCount,
    elementCount: model.elementCount,
    volumeMeters3: model.volumeMeters3
  };
}

export function estimateMesh3DFemModes(model: Mesh3DFemModel, count: number): Mesh3DFemModeEstimate[] {
  const correction = computeMesh3DFemCorrection(model);
  const base = Math.max(model.acousticFirstModeHz, 1) * Math.max(correction.modalFrequencyScale, 0.001);
  const structuralBase = Math.max(correction.materialFrequencyHz, base * 2);
  return Array.from({ length: Math.max(0, count) }, (_, index) => {
    const acousticMode = base * (index * 2 + 1);
    const structuralMode = structuralBase * Math.sqrt(index + 1) * 0.08;
    const structuralShare = clamp(correction.meshCoupling + index * 0.025, 0, 0.5);
    return {
      index: index + 1,
      frequencyHz: acousticMode * (1 - structuralShare) + structuralMode * structuralShare,
      structuralShare
    };
  });
}

function sampleSegmentRadius(segment: AcousticSegment, progress: number): number {
  const points = getSortedPoints(segment);
  const xMeters = progress * segment.lengthMeters;
  const first = points[0];
  const last = points[points.length - 1];
  if (xMeters <= first.xMeters) return Math.max(0.0001, first.radiusMeters);
  if (xMeters >= last.xMeters) return Math.max(0.0001, last.radiusMeters);
  const rightIndex = points.findIndex((point) => point.xMeters >= xMeters);
  const left = points[Math.max(0, rightIndex - 1)];
  const right = points[rightIndex];
  const span = Math.max(0.000001, right.xMeters - left.xMeters);
  const localProgress = clamp((xMeters - left.xMeters) / span, 0, 1);
  return Math.max(0.0001, left.radiusMeters + (right.radiusMeters - left.radiusMeters) * localProgress);
}

function sampleSegmentCenter(segment: AcousticSegment, progress: number): VectorControlPoint {
  const points = getSortedPoints(segment);
  const xMeters = progress * segment.lengthMeters;
  const first = points[0];
  const last = points[points.length - 1];
  if (xMeters <= first.xMeters) return first;
  if (xMeters >= last.xMeters) return last;
  const rightIndex = points.findIndex((point) => point.xMeters >= xMeters);
  const left = points[Math.max(0, rightIndex - 1)];
  const right = points[rightIndex];
  const span = Math.max(0.000001, right.xMeters - left.xMeters);
  const localProgress = clamp((xMeters - left.xMeters) / span, 0, 1);
  return {
    xMeters,
    yMeters: left.yMeters + (right.yMeters - left.yMeters) * localProgress,
    zMeters: left.zMeters + (right.zMeters - left.zMeters) * localProgress,
    radiusMeters: left.radiusMeters + (right.radiusMeters - left.radiusMeters) * localProgress
  };
}

function getSortedPoints(segment: AcousticSegment): VectorControlPoint[] {
  return segment.surface.controlPoints.length >= 2
    ? [...segment.surface.controlPoints].sort((left, right) => left.xMeters - right.xMeters)
    : [
        { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: segment.inletRadiusMeters },
        { xMeters: segment.lengthMeters, yMeters: 0, zMeters: 0, radiusMeters: segment.outletRadiusMeters }
      ];
}

function getNodeId(
  ids: Map<string, number>,
  axialIndex: number,
  radialIndex: number,
  angularIndex: number,
  extrusionIndex: number
): number {
  return ids.get(keyFor(axialIndex, radialIndex, angularIndex, extrusionIndex)) ?? 0;
}

function keyFor(axialIndex: number, radialIndex: number, angularIndex: number, extrusionIndex: number): string {
  return `${axialIndex}:${radialIndex}:${angularIndex}:${extrusionIndex}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
