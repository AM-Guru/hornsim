import type { AcousticDesign, GrimeSettings } from "./types";
import { enumerateEmitterOutletPaths } from "./topology";
import { isMovingPartKind, isReciprocatingPartKind, isRotaryPartKind, resolveMechanicalParts } from "./mechanicalParts";
import { hasCalibrationDataset } from "../physics/calibrationDatasets";
import { SOUND_GENERATOR_KINDS } from "./generators";

export function validateDesign(design: AcousticDesign): string[] {
  const warnings: string[] = [];
  const nodeIds = new Set(design.nodes.map((node) => node.id));
  const segmentIds = new Set(design.segments.map((segment) => segment.id));
  const materialIds = new Set(design.materials.map((material) => material.id));

  for (const segment of design.segments) {
    if (segment.lengthMeters <= 0) warnings.push(`Segment ${segment.id} length must be greater than 0 m.`);
    if (segment.inletRadiusMeters <= 0) warnings.push(`Segment ${segment.id} inlet radius must be greater than 0 m.`);
    if (segment.outletRadiusMeters <= 0) warnings.push(`Segment ${segment.id} outlet radius must be greater than 0 m.`);
    if (segment.roughnessMeters < 0) warnings.push(`Segment ${segment.id} roughness must not be negative.`);
    if (segment.surface.controlPoints.length < 2) warnings.push(`Segment ${segment.id} vector surface needs at least two control points.`);
    if (segment.surface.radialSegments <= 0) warnings.push(`Segment ${segment.id} radial surface segments must be greater than 0.`);
    if (segment.surface.axialSegments <= 0) warnings.push(`Segment ${segment.id} axial surface segments must be greater than 0.`);
    if (segment.surface.bevelRadiusMeters < 0) warnings.push(`Segment ${segment.id} bevel radius must not be negative.`);
    if (segment.surface.curveTension < 0 || segment.surface.curveTension > 1) warnings.push(`Segment ${segment.id} curve tension must be between 0 and 1.`);
    if (!nodeIds.has(segment.fromNodeId)) warnings.push(`Segment ${segment.id} references missing from-node ${segment.fromNodeId}.`);
    if (!nodeIds.has(segment.toNodeId)) warnings.push(`Segment ${segment.id} references missing to-node ${segment.toNodeId}.`);
    if (!materialIds.has(segment.materialId)) warnings.push(`Segment ${segment.id} references missing material ${segment.materialId}.`);
    validateGrime(segment.grime, `Segment ${segment.id}`, warnings);
  }

  for (const emitter of design.emitters) {
    if (!nodeIds.has(emitter.nodeId)) warnings.push(`Emitter ${emitter.id} references missing node ${emitter.nodeId}.`);
    if (emitter.pressurePa < 0) warnings.push(`Emitter ${emitter.id} pressure must not be negative.`);
    if (!emitter.airflowKeyBinding) warnings.push(`Emitter ${emitter.id} airflow key binding is required.`);
    if (emitter.accelerationMs < 0) warnings.push(`Emitter ${emitter.id} acceleration time must not be negative.`);
    if (emitter.stopMs < 0) warnings.push(`Emitter ${emitter.id} stop time must not be negative.`);
    if (emitter.attackEnvelope.some((point) => !isValidEnvelopePoint(point))) {
      warnings.push(`Emitter ${emitter.id} attack envelope points must use non-negative time and values between 0 and 1.`);
    }
    if (emitter.releaseEnvelope.some((point) => !isValidEnvelopePoint(point))) {
      warnings.push(`Emitter ${emitter.id} release envelope points must use non-negative time and values between 0 and 1.`);
    }
  }

  for (const valve of design.valves) {
    if (!segmentIds.has(valve.segmentId)) warnings.push(`Valve ${valve.id} references missing segment ${valve.segmentId}.`);
    if (valve.openFraction < 0 || valve.openFraction > 1) warnings.push(`Valve ${valve.id} open fraction must be between 0 and 1.`);
    if (valve.travelMeters < 0) warnings.push(`Valve ${valve.id} travel must not be negative.`);
    if (valve.transitionMs < 0) warnings.push(`Valve ${valve.id} transition time must not be negative.`);
    if (!valve.keyBinding.trim()) warnings.push(`Valve ${valve.id} key binding is required.`);
    if (valve.pressTravelFraction !== undefined && (valve.pressTravelFraction < 0 || valve.pressTravelFraction > 1)) {
      warnings.push(`Valve ${valve.id} press travel fraction must be between 0 and 1.`);
    }
    for (const layer of valve.components ?? []) {
      if (!materialIds.has(layer.materialId)) warnings.push(`Valve ${valve.id} layer ${layer.role} references missing material ${layer.materialId}.`);
      if (layer.thicknessMeters <= 0) warnings.push(`Valve ${valve.id} layer ${layer.role} thickness must be greater than 0 m.`);
    }
    validateGrime(valve.grime, `Valve ${valve.id}`, warnings);
  }

  for (const part of resolveMechanicalParts(design)) {
    if (!segmentIds.has(part.segmentId)) warnings.push(`Part ${part.id} references missing segment ${part.segmentId}.`);
    if (!materialIds.has(part.materialId)) warnings.push(`Part ${part.id} references missing material ${part.materialId}.`);
    if (isRotaryPartKind(part.kind)) {
      if (part.bladeCount <= 0) warnings.push(`Part ${part.id} blade count must be greater than 0.`);
      if (part.rpm < 0) warnings.push(`Part ${part.id} rpm must not be negative.`);
    }
    if (isReciprocatingPartKind(part.kind)) {
      if (part.strokeMeters <= 0) warnings.push(`Part ${part.id} stroke must be greater than 0 m.`);
      if (part.cycleRateHz < 0) warnings.push(`Part ${part.id} cycle rate must not be negative.`);
    }
    if (part.kind === "ball-whistle") {
      if (part.ballDiameterMeters <= 0) warnings.push(`Part ${part.id} ball diameter must be greater than 0 m.`);
      if (part.chamberDiameterMeters <= part.ballDiameterMeters) {
        warnings.push(`Part ${part.id} chamber diameter must be greater than its ball diameter.`);
      }
    }
    if (part.kind === "deflector" && (part.blockedFraction < 0 || part.blockedFraction >= 1)) {
      warnings.push(`Part ${part.id} blocked fraction must be between 0 and just under 1.`);
    }
    if (part.kind === "cavity") {
      if (part.cavityVolumeM3 <= 0) warnings.push(`Part ${part.id} cavity volume must be greater than 0 m³.`);
      if (part.neckRadiusMeters <= 0) warnings.push(`Part ${part.id} neck radius must be greater than 0 m.`);
      if (part.neckLengthMeters <= 0) warnings.push(`Part ${part.id} neck length must be greater than 0 m.`);
    }
    if (isMovingPartKind(part.kind)) {
      if (part.accelerationMs < 0) warnings.push(`Part ${part.id} acceleration time must not be negative.`);
      if (part.stopMs < 0) warnings.push(`Part ${part.id} stop time must not be negative.`);
    }
    validateGrime(part.grime, `Part ${part.id}`, warnings);
  }

  const timeline = design.timeline;
  if (!timeline) {
    warnings.push("Design timeline is required.");
  } else {
    const emitterIds = new Set(design.emitters.map((emitter) => emitter.id));
    const valveIds = new Set(design.valves.map((valve) => valve.id));
    const rotorIds = new Set(timeline.sirenRotors.map((rotor) => rotor.id));
    const partIds = new Set(resolveMechanicalParts(design).map((part) => part.id));

    if (timeline.durationSeconds <= 0) warnings.push("Timeline duration must be greater than 0 seconds.");
    if (timeline.currentTimeSeconds < 0) warnings.push("Timeline current time must not be negative.");

    for (const track of timeline.tracks) {
      if (!hasTimelineTarget(track.targetType, track.targetId, emitterIds, valveIds, rotorIds, partIds)) {
        warnings.push(`Timeline track ${track.id} references missing target ${track.targetId}.`);
      }
      if (track.keyframes.some((point) => !isValidTimelineKeyframe(point))) {
        warnings.push(`Timeline track ${track.id} keyframes must use non-negative time and finite values.`);
      }
    }

    for (const rotor of timeline.sirenRotors) {
      if (!segmentIds.has(rotor.segmentId)) warnings.push(`Siren rotor ${rotor.id} references missing segment ${rotor.segmentId}.`);
      if (rotor.ports <= 0) warnings.push(`Siren rotor ${rotor.id} ports must be greater than 0.`);
      if (rotor.blades <= 0) warnings.push(`Siren rotor ${rotor.id} blades must be greater than 0.`);
      if (rotor.rpm < 0) warnings.push(`Siren rotor ${rotor.id} rpm must not be negative.`);
      if (!rotor.keyBinding.trim()) warnings.push(`Siren rotor ${rotor.id} key binding is required.`);
      if (rotor.accelerationMs < 0) warnings.push(`Siren rotor ${rotor.id} acceleration time must not be negative.`);
      if (rotor.stopMs < 0) warnings.push(`Siren rotor ${rotor.id} stop time must not be negative.`);
    }

    if (timeline.doppler.referenceFrequencyHz <= 0) {
      warnings.push("Doppler reference frequency must be greater than 0 Hz.");
    }
  }

  if (design.gas.components.reduce((sum, component) => sum + component.fraction, 0) <= 0) {
    warnings.push("Gas mixture must include at least one component with a positive fraction.");
  }
  if (design.gas.relativeHumidity < 0 || design.gas.relativeHumidity > 1) {
    warnings.push("Gas relative humidity must be between 0 and 1.");
  }
  if (design.gas.staticPressurePa <= 0) {
    warnings.push("Gas static pressure must be greater than 0 Pa.");
  }
  if (design.gas.temperatureCelsius <= -273.15) {
    warnings.push("Gas temperature must be above absolute zero.");
  }

  const solverBackend = design.solverSettings.backend ?? "webster-1d";
  if (solverBackend !== "webster-1d" && solverBackend !== "fdtd-2d-hybrid" && solverBackend !== "mesh-3d-fem") {
    warnings.push("Solver backend must be Webster 1D, 2D FDTD hybrid, or 3D mesh FEM.");
  }
  if (solverBackend === "fdtd-2d-hybrid" && !design.segments.some((segment) => segment.surface.dimensionality === "two-d-axisymmetric")) {
    warnings.push("2D FDTD hybrid backend requires at least one 2D axisymmetric segment surface.");
  }
  if (solverBackend === "mesh-3d-fem" && !design.segments.some((segment) => segment.surface.dimensionality === "three-d")) {
    warnings.push("3D mesh FEM backend requires at least one 3D segment surface.");
  }
  if (design.solverSettings.minFrequencyHz <= 0) warnings.push("Solver minimum frequency must be greater than 0 Hz.");
  if (design.solverSettings.maxFrequencyHz <= design.solverSettings.minFrequencyHz) {
    warnings.push("Solver maximum frequency must be greater than minimum frequency.");
  }
  if (design.solverSettings.sampleCount < 16) warnings.push("Solver sample count must be at least 16.");
  if (design.solverSettings.sliceCountPerMeter <= 0) warnings.push("Solver slice count per meter must be greater than 0.");
  if (
    design.solverSettings.calibration.enabled &&
    design.solverSettings.calibration.measuredFirstModeHz <= 0 &&
    !design.solverSettings.calibration.datasetId
  ) {
    warnings.push("Calibration measured first mode must be greater than 0 Hz when calibration is enabled.");
  }
  const calibrationDatasetId = design.solverSettings.calibration.datasetId;
  if (calibrationDatasetId && !hasCalibrationDataset(calibrationDatasetId)) {
    warnings.push(`Calibration dataset ${calibrationDatasetId} is not available.`);
  }
  const datasetBlend = design.solverSettings.calibration.datasetBlend;
  if (datasetBlend !== undefined && (datasetBlend < 0 || datasetBlend > 1)) {
    warnings.push("Calibration dataset blend must be between 0 and 1.");
  }

  for (const segment of design.segments) {
    for (const hole of segment.toneHoles ?? []) {
      if (!(hole.radiusMeters > 0)) warnings.push(`Tone hole ${hole.id} on segment ${segment.id} must have a radius greater than 0 m.`);
      if (!(hole.positionMeters >= 0 && hole.positionMeters <= segment.lengthMeters)) {
        warnings.push(`Tone hole ${hole.id} must lie within segment ${segment.id}.`);
      }
    }
  }
  for (const generator of design.generators ?? []) {
    if (!SOUND_GENERATOR_KINDS.includes(generator.kind)) warnings.push(`Sound generator ${generator.id} has an unknown mechanism ${String(generator.kind)}.`);
    if (!(Number.isFinite(generator.supplyPressurePa) && generator.supplyPressurePa >= 0)) {
      warnings.push(`Sound generator ${generator.id} supply pressure must be 0 Pa or greater.`);
    }
  }

  if (design.presetMetadata) validatePresetMetadata(design.presetMetadata, warnings);

  if (enumerateEmitterOutletPaths(design).length === 0) {
    warnings.push("Design must include at least one emitter-to-outlet acoustic path.");
  }

  return warnings;
}

function isValidEnvelopePoint(point: { timeMs: number; value: number }): boolean {
  return Number.isFinite(point.timeMs) && Number.isFinite(point.value) && point.timeMs >= 0 && point.value >= 0 && point.value <= 1;
}

function isValidTimelineKeyframe(point: { timeSeconds: number; value: number }): boolean {
  return Number.isFinite(point.timeSeconds) && Number.isFinite(point.value) && point.timeSeconds >= 0;
}

function hasTimelineTarget(
  targetType: string,
  targetId: string,
  emitterIds: Set<string>,
  valveIds: Set<string>,
  rotorIds: Set<string>,
  partIds: Set<string>
): boolean {
  if (targetType === "emitter-pressure" || targetType === "emitter-flow") return emitterIds.has(targetId);
  if (targetType === "valve-open") return valveIds.has(targetId);
  if (targetType === "siren-rpm") return rotorIds.has(targetId);
  if (targetType === "part-rate") return partIds.has(targetId);
  if (targetType === "doppler-source-velocity" || targetType === "doppler-observer-velocity") return targetId === "doppler";
  return false;
}

function validateGrime(grime: GrimeSettings | undefined, subject: string, warnings: string[]) {
  if (!grime) return;
  if (grime.amount < 0 || grime.amount > 1) warnings.push(`${subject} grime amount must be between 0 and 1.`);
}

function validatePresetMetadata(metadata: NonNullable<AcousticDesign["presetMetadata"]>, warnings: string[]) {
  for (const sourceUrl of metadata.sourceUrls) {
    if (!isValidUrl(sourceUrl)) warnings.push(`Preset metadata source URL ${sourceUrl} must be a valid URL.`);
  }
  if (!metadata.vectorSilhouettePath.trim()) warnings.push("Preset metadata vector silhouette path is required.");
  if (!metadata.materialComposition.trim()) warnings.push("Preset metadata material composition is required.");
  if (metadata.wallThicknessMeters < 0) warnings.push("Preset metadata wall thickness must not be negative.");
  if (metadata.dimensions.overallLengthMeters !== undefined && metadata.dimensions.overallLengthMeters <= 0) {
    warnings.push("Preset metadata overall length must be greater than 0 m.");
  }
  if (metadata.dimensions.bellDiameterMeters !== undefined && metadata.dimensions.bellDiameterMeters <= 0) {
    warnings.push("Preset metadata bell diameter must be greater than 0 m.");
  }
  if (metadata.dimensions.bellLengthsMeters?.some((length) => length <= 0)) {
    warnings.push("Preset metadata bell lengths must be greater than 0 m.");
  }
  if (metadata.dimensions.manifoldLengthMeters !== undefined && metadata.dimensions.manifoldLengthMeters <= 0) {
    warnings.push("Preset metadata manifold length must be greater than 0 m.");
  }
  if (metadata.airflow.pressurePa < 0) warnings.push("Preset metadata pressure must not be negative.");
  if (metadata.airflow.flowRateM3S < 0) warnings.push("Preset metadata airflow must not be negative.");
  for (const estimate of metadata.frequencyEstimates) {
    if (estimate.frequencyHz <= 0) warnings.push(`Preset metadata frequency ${estimate.label} must be greater than 0 Hz.`);
  }
}

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}
