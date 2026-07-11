import type { AcousticDesign, AcousticSegment, VectorControlPoint } from "../model/types";
import type { GasProperties } from "./gases";
import type { ResolvedSolverProfile } from "./solverProfiles";

export interface FDTDHybridCell {
  segmentId: string;
  axialIndex: number;
  radialIndex: number;
  xMeters: number;
  radiusMeters: number;
  areaMeters2: number;
  wallLoss: number;
}

export interface FDTDHybridGrid {
  cells: FDTDHybridCell[];
  axialCellCount: number;
  radialCellCount: number;
  cellSizeMeters: number;
  timeStepSeconds: number;
  courantNumber: number;
  simulatedDurationSeconds: number;
  activeSegmentIds: string[];
}

export interface FDTDPressureStepResult {
  outletPressureSamples: number[];
  pressureEnergy: number;
  maxAbsPressure: number;
}

export interface FDTDHybridCorrection {
  modalFrequencyScale: number;
  responseGainDb: number;
  effectiveRadiusGradient: number;
  gridCellCount: number;
}

const targetCourantNumber = 0.45;

export function buildFDTDHybridGrid(
  design: AcousticDesign,
  profile: ResolvedSolverProfile,
  gas: GasProperties
): FDTDHybridGrid {
  const activeSegments = design.segments.filter((segment) => segment.surface.dimensionality === "two-d-axisymmetric");
  const radialCellCount = Math.max(1, ...activeSegments.map((segment) => Math.round(segment.surface.radialSegments)));
  const totalLengthMeters = activeSegments.reduce((sum, segment) => sum + Math.max(segment.lengthMeters, 0.001), 0);
  const axialCellCount = Math.max(
    2,
    activeSegments.reduce((sum, segment) => {
      const axialFromSurface = Math.max(1, Math.round(segment.surface.axialSegments));
      const axialFromProfile = Math.max(1, Math.round(segment.lengthMeters * profile.sliceCountPerMeter));
      return sum + Math.max(axialFromSurface, axialFromProfile);
    }, 0)
  );
  const maxRadiusMeters = Math.max(0.001, ...activeSegments.map((segment) => Math.max(segment.inletRadiusMeters, segment.outletRadiusMeters)));
  const axialCellSizeMeters = totalLengthMeters > 0 ? totalLengthMeters / axialCellCount : 0.001;
  const radialCellSizeMeters = maxRadiusMeters / radialCellCount;
  const cellSizeMeters = Math.max(0.0001, Math.min(axialCellSizeMeters, radialCellSizeMeters));
  const timeStepSeconds = targetCourantNumber * cellSizeMeters / Math.max(gas.speedOfSoundMS, 1);

  const cells: FDTDHybridCell[] = [];
  let axialOffset = 0;
  for (const segment of activeSegments) {
    const segmentAxialCells = Math.max(
      1,
      Math.round(axialCellCount * Math.max(segment.lengthMeters, 0.001) / Math.max(totalLengthMeters, 0.001))
    );
    for (let axialIndex = 0; axialIndex < segmentAxialCells; axialIndex += 1) {
      const segmentProgress = (axialIndex + 0.5) / segmentAxialCells;
      const radiusMeters = sampleSegmentRadius(segment, segmentProgress);
      for (let radialIndex = 0; radialIndex < radialCellCount; radialIndex += 1) {
        const innerRadius = radiusMeters * radialIndex / radialCellCount;
        const outerRadius = radiusMeters * (radialIndex + 1) / radialCellCount;
        cells.push({
          segmentId: segment.id,
          axialIndex: axialOffset + axialIndex,
          radialIndex,
          xMeters: segmentProgress * segment.lengthMeters,
          radiusMeters: (innerRadius + outerRadius) / 2,
          areaMeters2: Math.PI * (outerRadius ** 2 - innerRadius ** 2),
          wallLoss: radialIndex === radialCellCount - 1 ? estimateBoundaryLoss(segment) : estimateBoundaryLoss(segment) * 0.2
        });
      }
    }
    axialOffset += segmentAxialCells;
  }

  return {
    cells,
    axialCellCount: Math.max(2, axialOffset),
    radialCellCount,
    cellSizeMeters,
    timeStepSeconds,
    courantNumber: targetCourantNumber,
    simulatedDurationSeconds: timeStepSeconds * Math.max(2, axialOffset) * 2,
    activeSegmentIds: activeSegments.map((segment) => segment.id)
  };
}

export function stepFDTDPressureField(grid: FDTDHybridGrid, steps: number): FDTDPressureStepResult {
  const cellCount = grid.axialCellCount * grid.radialCellCount;
  const current = new Float64Array(cellCount);
  const previous = new Float64Array(cellCount);
  const next = new Float64Array(cellCount);
  const outletPressureSamples: number[] = [];
  const impulseRadialIndex = Math.floor(grid.radialCellCount / 2);
  current[indexFor(0, impulseRadialIndex, grid.radialCellCount)] = 1;
  let maxAbsPressure = 1;

  for (let step = 0; step < steps; step += 1) {
    for (let axialIndex = 0; axialIndex < grid.axialCellCount; axialIndex += 1) {
      for (let radialIndex = 0; radialIndex < grid.radialCellCount; radialIndex += 1) {
        const index = indexFor(axialIndex, radialIndex, grid.radialCellCount);
        const center = current[index];
        const left = current[indexFor(Math.max(0, axialIndex - 1), radialIndex, grid.radialCellCount)];
        const right = current[indexFor(Math.min(grid.axialCellCount - 1, axialIndex + 1), radialIndex, grid.radialCellCount)];
        const inward = current[indexFor(axialIndex, Math.max(0, radialIndex - 1), grid.radialCellCount)];
        const outward = current[indexFor(axialIndex, Math.min(grid.radialCellCount - 1, radialIndex + 1), grid.radialCellCount)];
        const laplacian = left + right + inward + outward - 4 * center;
        const wallLoss = grid.cells[index]?.wallLoss ?? 0.002;
        const damping = Math.max(0.9, 0.998 - wallLoss);
        next[index] = clampPressure((2 * center - previous[index] + grid.courantNumber ** 2 * laplacian) * damping);
        maxAbsPressure = Math.max(maxAbsPressure, Math.abs(next[index]));
      }
    }
    outletPressureSamples.push(sampleOutletPressure(current, grid));
    previous.set(current);
    current.set(next);
    next.fill(0);
  }

  const pressureEnergy = current.reduce((sum, pressure) => sum + pressure * pressure, 0) / Math.max(current.length, 1);
  return {
    outletPressureSamples,
    pressureEnergy,
    maxAbsPressure
  };
}

export function computeFDTDHybridCorrection(grid: FDTDHybridGrid): FDTDHybridCorrection {
  const radiiByAxialIndex = Array.from({ length: grid.axialCellCount }, (_, axialIndex) => {
    const axialCells = grid.cells.filter((cell) => cell.axialIndex === axialIndex);
    const area = axialCells.reduce((sum, cell) => sum + cell.areaMeters2, 0);
    return Math.sqrt(Math.max(area, 0) / Math.PI);
  });
  const minRadius = Math.max(0.0001, Math.min(...radiiByAxialIndex));
  const maxRadius = Math.max(minRadius, Math.max(...radiiByAxialIndex));
  const effectiveRadiusGradient = (maxRadius - minRadius) / Math.max(grid.axialCellCount * grid.cellSizeMeters, 0.0001);
  const modalFrequencyScale = clamp(1 - Math.min(0.18, effectiveRadiusGradient * 0.045), 0.82, 1.08);
  const responseGainDb = 20 * Math.log10(1 + Math.min(2, effectiveRadiusGradient * 0.35));
  return {
    modalFrequencyScale,
    responseGainDb,
    effectiveRadiusGradient,
    gridCellCount: grid.cells.length
  };
}

function sampleSegmentRadius(segment: AcousticSegment, progress: number): number {
  const points = segment.surface.controlPoints.length >= 2
    ? [...segment.surface.controlPoints].sort((left, right) => left.xMeters - right.xMeters)
    : [
        { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: segment.inletRadiusMeters },
        { xMeters: segment.lengthMeters, yMeters: 0, zMeters: 0, radiusMeters: segment.outletRadiusMeters }
      ];
  const xMeters = progress * segment.lengthMeters;
  const first = points[0];
  const last = points[points.length - 1];
  if (xMeters <= first.xMeters) return Math.max(0.0001, first.radiusMeters);
  if (xMeters >= last.xMeters) return Math.max(0.0001, last.radiusMeters);
  const rightIndex = points.findIndex((point) => point.xMeters >= xMeters);
  const left = points[Math.max(0, rightIndex - 1)];
  const right = points[rightIndex];
  return interpolateRadius(left, right, xMeters);
}

function interpolateRadius(left: VectorControlPoint, right: VectorControlPoint, xMeters: number): number {
  const span = Math.max(0.000001, right.xMeters - left.xMeters);
  const progress = clamp((xMeters - left.xMeters) / span, 0, 1);
  return Math.max(0.0001, left.radiusMeters + (right.radiusMeters - left.radiusMeters) * progress);
}

function estimateBoundaryLoss(segment: AcousticSegment): number {
  const roughnessScale = Math.sqrt(Math.max(segment.roughnessMeters, 0) / 0.0000015);
  const thicknessScale = 0.0006 / Math.max(segment.wallThicknessMeters, 0.0001);
  return clamp(0.0015 * roughnessScale * thicknessScale, 0.0002, 0.04);
}

function sampleOutletPressure(pressure: Float64Array, grid: FDTDHybridGrid): number {
  const axialIndex = grid.axialCellCount - 1;
  let sum = 0;
  for (let radialIndex = 0; radialIndex < grid.radialCellCount; radialIndex += 1) {
    sum += pressure[indexFor(axialIndex, radialIndex, grid.radialCellCount)];
  }
  return sum / grid.radialCellCount;
}

function indexFor(axialIndex: number, radialIndex: number, radialCellCount: number): number {
  return axialIndex * radialCellCount + radialIndex;
}

function clampPressure(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return clamp(value, -8, 8);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
