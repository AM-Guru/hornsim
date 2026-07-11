import type { AcousticDesign, TimelineEvaluation, Valve } from "../model/types";
import { enumerateEmitterOutletPaths } from "../model/topology";
import { evaluateTimeline } from "../model/timeline";
import { validateDesign } from "../model/validation";
import { computeEngagedLoopLengthMeters, computeValveAreaScale } from "../model/valves";
import { aggregateGrime, type GrimeAggregate } from "../model/grime";
import { resolveMechanicalParts } from "../model/mechanicalParts";
import { computeMechanicalContributions, type MechanicalContribution } from "./mechanics";
import { deriveGasProperties, type GasProperties } from "./gases";
import { computeDatasetCalibrationFactor } from "./calibrationDatasets";
import { buildFDTDHybridGrid, computeFDTDHybridCorrection, stepFDTDPressureField } from "./fdtdHybrid";
import { estimateSegmentWallResonance, estimateStructuralLoss } from "./materialResonance";
import { resolveMaterial } from "./materials";
import { buildMesh3DFemModel, computeMesh3DFemCorrection } from "./mesh3dFem";
import { resolveSolverProfile } from "./solverProfiles";
import { computePathAcousticModes } from "./transferMatrix";

export interface ResonantMode {
  index: number;
  frequencyHz: number;
  relativeStrength: number;
  qualityFactor: number;
}

export interface ResponseSample {
  frequencyHz: number;
  magnitudeDb: number;
}

export interface PathSummary {
  index: number;
  segmentIds: string[];
  lengthMeters: number;
  // Slide-loop tubing spliced in by engaged bypass valves along this path.
  engagedLoopMeters: number;
  firstModeHz: number;
  valveAreaScale: number;
  partAreaScale: number;
  grimeAmount: number;
}

export interface MaterialSummary {
  segmentId: string;
  materialId: string;
  wallResonanceHz: number;
  structuralLoss: number;
}

export interface SimulationPerformance {
  backend: AcousticDesign["solverSettings"]["backend"];
  accuracyMode: AcousticDesign["solverSettings"]["accuracyMode"];
  executionMode: AcousticDesign["solverSettings"]["executionMode"];
  sampleCount: number;
  sliceCountPerMeter: number;
  pathCount: number;
  modeCount: number;
  elapsedMs: number;
  calibrationFactor: number;
  gridCellCount: number;
  courantNumber: number;
  timeStepSeconds: number;
  hybridFrequencyScale: number;
  hybridResponseGainDb: number;
  hybridPressureEnergy: number;
  meshNodeCount: number;
  meshElementCount: number;
  meshVolumeMeters3: number;
  femFrequencyScale: number;
  femResponseGainDb: number;
  femStructuralDamping: number;
  femMaterialFrequencyHz: number;
  calibrationTargetHz: number;
  calibrationDatasetId?: string;
  calibrationDatasetLabel?: string;
  calibrationErrorCents: number;
}

export interface SimulationResult {
  modes: ResonantMode[];
  pathSummaries: PathSummary[];
  materialSummaries: MaterialSummary[];
  mechanicalSummaries: MechanicalContribution[];
  gasProperties: GasProperties;
  frequencyResponse: ResponseSample[];
  impedancePaSM3: number;
  timelinePreview: TimelineEvaluation;
  performance: SimulationPerformance;
  warnings: string[];
  assumptions: string[];
}

export function runAcousticSimulation(design: AcousticDesign): SimulationResult {
  const startedAt = performance.now();
  const profile = resolveSolverProfile(design.solverSettings);
  const validationWarnings = validateDesign(design);
  const gas = deriveGasProperties(design.gas);
  const backend = design.solverSettings.backend ?? "webster-1d";
  const timelinePreview = evaluateTimeline(design, design.timeline.currentTimeSeconds);
  const valvesBySegmentId = new Map<string, typeof design.valves>();
  for (const valve of design.valves) {
    const valves = valvesBySegmentId.get(valve.segmentId) ?? [];
    valves.push(valve);
    valvesBySegmentId.set(valve.segmentId, valves);
  }
  const mechanicalSummaries = computeMechanicalContributions(design, gas.speedOfSoundMS, timelinePreview.mechanicalPartRatesHz);
  const contributionsBySegmentId = new Map<string, MechanicalContribution[]>();
  for (const contribution of mechanicalSummaries) {
    const list = contributionsBySegmentId.get(contribution.segmentId) ?? [];
    list.push(contribution);
    contributionsBySegmentId.set(contribution.segmentId, list);
  }
  const topologyPaths = enumerateEmitterOutletPaths(design);
  const paths = topologyPaths.length > 0
    ? topologyPaths
    : [{
        nodeIds: [],
        segmentIds: design.segments.map((segment) => segment.id),
        lengthMeters: design.segments.reduce((sum, segment) => sum + segment.lengthMeters, 0)
      }];
  const averageArea = design.segments.reduce((sum, segment) => {
    const inletArea = Math.PI * segment.inletRadiusMeters ** 2;
    const outletArea = Math.PI * segment.outletRadiusMeters ** 2;
    return sum + (inletArea + outletArea) / 2;
  }, 0) / Math.max(design.segments.length, 1);
  const impedancePaSM3 = (gas.densityKgM3 * gas.speedOfSoundMS) / Math.max(averageArea, 0.0000001);
  const materialSummaries: MaterialSummary[] = design.segments.map((segment) => {
    const material = resolveMaterial(design.materials, segment.materialId);
    const resonance = estimateSegmentWallResonance(segment, material);
    return {
      segmentId: segment.id,
      materialId: segment.materialId,
      wallResonanceHz: resonance.ringFrequencyHz,
      structuralLoss: estimateStructuralLoss(material, 1000, resonance.ringFrequencyHz)
    };
  });
  const branchStrengthScale = 1 / Math.sqrt(Math.max(paths.length, 1));
  const emitterDriveScale = getEmitterDriveScale(design);
  const hasProjectedVectorSurfaces = design.segments.some((segment) => segment.surface.dimensionality !== "one-d");
  const hasHybridSurface = design.segments.some((segment) => segment.surface.dimensionality === "two-d-axisymmetric");
  const hasMeshSurface = design.segments.some((segment) => segment.surface.dimensionality === "three-d");
  const hybridGrid = backend === "fdtd-2d-hybrid" && hasHybridSurface
    ? buildFDTDHybridGrid(design, profile, gas)
    : null;
  const hybridCorrection = hybridGrid
    ? computeFDTDHybridCorrection(hybridGrid)
    : {
        modalFrequencyScale: 1,
        responseGainDb: 0,
        effectiveRadiusGradient: 0,
        gridCellCount: 0
      };
  const hybridPressure = hybridGrid
    ? stepFDTDPressureField(hybridGrid, Math.min(96, Math.max(16, hybridGrid.axialCellCount * 2)))
    : { pressureEnergy: 0 };
  const meshModel = backend === "mesh-3d-fem" && hasMeshSurface
    ? buildMesh3DFemModel(design, profile, gas)
    : null;
  const femCorrection = meshModel
    ? computeMesh3DFemCorrection(meshModel)
    : {
        modalFrequencyScale: 1,
        responseGainDb: 0,
        structuralDamping: 0,
        materialFrequencyHz: 0,
        meshCoupling: 0,
        nodeCount: 0,
        elementCount: 0,
        volumeMeters3: 0
      };
  const backendModalScale = hybridCorrection.modalFrequencyScale * femCorrection.modalFrequencyScale;
  const backendResponseScale = Math.pow(10, (hybridCorrection.responseGainDb + femCorrection.responseGainDb) / 20);
  const pathSummaries: PathSummary[] = paths.map((path, index) => {
    const engagedLoopMeters = getPathEngagedLoopMeters(path.segmentIds, valvesBySegmentId);
    const lengthMeters = Math.max(path.lengthMeters + engagedLoopMeters, 0.001);
    return {
      index: index + 1,
      segmentIds: path.segmentIds,
      lengthMeters,
      engagedLoopMeters,
      firstModeHz: gas.speedOfSoundMS / (4 * lengthMeters),
      valveAreaScale: getPathValveScale(path.segmentIds, valvesBySegmentId),
      partAreaScale: getPathPartAreaScale(path.segmentIds, contributionsBySegmentId),
      grimeAmount: getPathGrime(design, path.segmentIds).amount
    };
  });
  let usedTransferMatrix = false;
  const uncalibratedModes = pathSummaries
    .flatMap((path) => {
      const driveStrength = path.valveAreaScale * path.partAreaScale * branchStrengthScale * emitterDriveScale;
      // Every backend solves the real bore area profile with the acoustic
      // transfer-matrix (Webster) impedance calculation: resonance frequencies,
      // strengths, and Q come from the actual geometry and the material's wall
      // losses. The FDTD (2D) and FEM (3D) backends then layer their own
      // geometry/structural corrections on top of these physical modes.
      const solved = computePathAcousticModes(design, path.segmentIds, gas, {
        maxFrequencyHz: design.solverSettings.maxFrequencyHz,
        frequencyStepHz: profile.accuracyMode === "high" ? 1 : 2,
        maxModes: Math.max(8, profile.harmonicCount * 2)
      });
      if (solved.length > 0) usedTransferMatrix = true;
      // Grime lining the path adds mass (flattens pitch slightly), spoils the
      // resonant Q, and absorbs drive — the sound of a fouled, real instrument
      // instead of an idealized one.
      const grime = getPathGrime(design, path.segmentIds);
      return solved.map((mode) => ({
        index: 0,
        frequencyHz: mode.frequencyHz * backendModalScale * grime.frequencyScale,
        relativeStrength: mode.relativeStrength * driveStrength * backendResponseScale * (1 - grime.amount * 0.3),
        qualityFactor: Math.max(2, mode.qualityFactor / ((1 + femCorrection.structuralDamping * 4) * (1 + grime.dampingAdd * 25)))
      }));
    })
    .filter((mode) => mode.frequencyHz <= design.solverSettings.maxFrequencyHz)
    .sort((left, right) => left.frequencyHz - right.frequencyHz);
  const calibrationFit = computeDatasetCalibrationFactor(uncalibratedModes[0]?.frequencyHz ?? 0, profile.calibration);
  const calibrationFactor = calibrationFit.factor;
  // Helmholtz cavities resonate at their own geometry-set frequency, so they
  // join after the measured-first-mode calibration is applied to the bore.
  const cavityModes = mechanicalSummaries
    .filter((contribution) => contribution.active && contribution.cavityModeHz > 0)
    .map((contribution) => ({
      index: 0,
      frequencyHz: contribution.cavityModeHz,
      relativeStrength: 0.55 * branchStrengthScale * emitterDriveScale,
      qualityFactor: contribution.cavityQ
    }));
  const modes = [...uncalibratedModes.map((mode) => ({ ...mode, frequencyHz: mode.frequencyHz * calibrationFactor })), ...cavityModes]
    .filter((mode) => mode.frequencyHz <= design.solverSettings.maxFrequencyHz && mode.frequencyHz >= 1)
    .sort((left, right) => left.frequencyHz - right.frequencyHz)
    .map((mode, index) => ({ ...mode, index: index + 1 }));

  const { minFrequencyHz, maxFrequencyHz } = design.solverSettings;
  const frequencyResponse = Array.from({ length: profile.sampleCount }, (_, index) => {
    const progress = index / Math.max(profile.sampleCount - 1, 1);
    const frequencyHz = minFrequencyHz * Math.pow(maxFrequencyHz / minFrequencyHz, progress);
    const linearMagnitude = modes.reduce((sum, mode) => {
      const normalized = (frequencyHz - mode.frequencyHz) / Math.max(mode.frequencyHz / mode.qualityFactor, 1);
      return sum + mode.relativeStrength / (1 + normalized * normalized);
    }, profile.responseFloor);
    return {
      frequencyHz,
      magnitudeDb: 20 * Math.log10(linearMagnitude)
    };
  });

  return {
    modes,
    pathSummaries,
    materialSummaries,
    mechanicalSummaries,
    gasProperties: gas,
    frequencyResponse,
    impedancePaSM3,
    timelinePreview,
    performance: {
      backend,
      accuracyMode: profile.accuracyMode,
      executionMode: design.solverSettings.executionMode,
      sampleCount: profile.sampleCount,
      sliceCountPerMeter: profile.sliceCountPerMeter,
      pathCount: pathSummaries.length,
      modeCount: modes.length,
      elapsedMs: Math.max(0, performance.now() - startedAt),
      calibrationFactor,
      gridCellCount: hybridCorrection.gridCellCount,
      courantNumber: hybridGrid?.courantNumber ?? 0,
      timeStepSeconds: hybridGrid?.timeStepSeconds ?? 0,
      hybridFrequencyScale: hybridCorrection.modalFrequencyScale,
      hybridResponseGainDb: hybridCorrection.responseGainDb,
      hybridPressureEnergy: hybridPressure.pressureEnergy,
      meshNodeCount: femCorrection.nodeCount,
      meshElementCount: femCorrection.elementCount,
      meshVolumeMeters3: femCorrection.volumeMeters3,
      femFrequencyScale: femCorrection.modalFrequencyScale,
      femResponseGainDb: femCorrection.responseGainDb,
      femStructuralDamping: femCorrection.structuralDamping,
      femMaterialFrequencyHz: femCorrection.materialFrequencyHz,
      calibrationTargetHz: calibrationFit.targetHz,
      calibrationDatasetId: calibrationFit.datasetId,
      calibrationDatasetLabel: calibrationFit.datasetLabel,
      calibrationErrorCents: calibrationFit.datasetErrorCents
    },
    warnings: [
      ...validationWarnings,
      ...(topologyPaths.length > 1 ? ["Branch junctions are approximated as pressure-continuous 1D acoustic splits."] : []),
      ...(backend === "fdtd-2d-hybrid"
        ? ["2D FDTD/Webster hybrid backend is experimental and still approximates turbulence and full 3D flow."]
        : backend === "mesh-3d-fem"
          ? ["3D mesh FEM backend is experimental and approximates structural-acoustic coupling with a coarse browser-safe mesh."]
        : ["Wave 1 uses a 1D acoustic approximation; complex 3D flow is not resolved."])
    ],
    assumptions: [
      "Segments are reduced to axisymmetric cross-sectional area profiles.",
      "Wall resonance is represented as damping rather than full structural coupling.",
      "Emitter behavior is linearized around the configured pressure and flow.",
      "Timeline automation, siren rotor pass tones, and Doppler shift are preview calculations layered onto the acoustic solve.",
      ...(mechanicalSummaries.length > 0
        ? ["Mechanical parts are modeled as lumped acoustic elements: rotary pass tones, reciprocating/ball amplitude modulation, deflector area blockage, and Helmholtz cavity modes."]
        : []),
      ...(pathSummaries.some((path) => path.grimeAmount > 0)
        ? ["Grime is modeled as added wall damping, mass-loading pitch drop, drive absorption, and broadband contamination noise."]
        : []),
      ...(backend === "fdtd-2d-hybrid" && hybridGrid ? ["2D FDTD/Webster hybrid backend resolves axisymmetric pressure-grid corrections."] : []),
      ...(backend === "mesh-3d-fem" && meshModel ? ["3D mesh FEM backend applies coarse structural-acoustic modal corrections from 3D vector surfaces."] : []),
      ...(backend !== "fdtd-2d-hybrid" && backend !== "mesh-3d-fem" && hasProjectedVectorSurfaces ? ["2D/3D vector surfaces are stored for mesh solvers and projected to equivalent 1D acoustic paths in this solver."] : []),
      ...(usedTransferMatrix
        ? ["Resonances are solved from the bore area profile with an acoustic transfer-matrix (Webster) impedance calculation, including frequency-, radius-, and material-dependent wall losses; 2D/3D backends layer geometry and structural corrections on top."]
        : []),
      ...(profile.calibration.enabled ? ["Measured/reference calibration scales modal frequencies after backend corrections."] : [])
    ]
  };
}

function getEmitterDriveScale(design: AcousticDesign): number {
  const activeEmitters = design.emitters.filter((emitter) => emitter.enabled && (emitter.continuous || emitter.airflowPressed));
  if (activeEmitters.length === 0) return 0.05;
  const averageDrive = activeEmitters.reduce((sum, emitter) => {
    const pressureScale = emitter.pressurePa / 120;
    const flowScale = emitter.flowRateM3S / 0.002;
    return sum + Math.max(0.05, (pressureScale + flowScale) / 2);
  }, 0) / activeEmitters.length;
  return Math.min(4, Math.max(0.05, averageDrive));
}

function getPathEngagedLoopMeters(segmentIds: string[], valvesBySegmentId: Map<string, Valve[]>): number {
  return segmentIds.reduce((total, segmentId) => {
    const segmentValves = valvesBySegmentId.get(segmentId) ?? [];
    return total + segmentValves.reduce((sum, valve) => sum + computeEngagedLoopLengthMeters(valve), 0);
  }, 0);
}

function getPathValveScale(segmentIds: string[], valvesBySegmentId: Map<string, Valve[]>): number {
  return segmentIds.reduce((scale, segmentId) => {
    const segmentValves = valvesBySegmentId.get(segmentId) ?? [];
    if (segmentValves.length === 0) return scale;
    return scale * segmentValves.reduce((segmentScale, valve) => segmentScale * computeValveAreaScale(valve), 1);
  }, 1);
}

function getPathPartAreaScale(segmentIds: string[], contributionsBySegmentId: Map<string, MechanicalContribution[]>): number {
  return segmentIds.reduce((scale, segmentId) => {
    const contributions = contributionsBySegmentId.get(segmentId) ?? [];
    return contributions.reduce((segmentScale, contribution) => segmentScale * (contribution.active ? contribution.areaScale : 1), scale);
  }, 1);
}

// Length-weighted grime along the path's bore, plus the valves and parts
// mounted on it (short but right in the airstream, so they get a fixed share).
function getPathGrime(design: AcousticDesign, segmentIds: string[]): GrimeAggregate {
  const segmentIdSet = new Set(segmentIds);
  const entries: Array<{ grime: AcousticDesign["segments"][number]["grime"]; weight: number }> = [];
  for (const segment of design.segments) {
    if (segmentIdSet.has(segment.id)) entries.push({ grime: segment.grime, weight: Math.max(segment.lengthMeters, 0.0001) });
  }
  const fixtureWeight = 0.05;
  for (const valve of design.valves) {
    if (segmentIdSet.has(valve.segmentId)) entries.push({ grime: valve.grime, weight: fixtureWeight });
  }
  for (const part of resolveMechanicalParts(design)) {
    if (segmentIdSet.has(part.segmentId)) entries.push({ grime: part.grime, weight: fixtureWeight });
  }
  return aggregateGrime(entries);
}
