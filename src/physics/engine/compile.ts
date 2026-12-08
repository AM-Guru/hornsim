import type { AcousticDesign, AcousticSegment, Material, SoundGenerator } from "../../model/types";
import { resolveGenerators, withKindDefaults } from "../../model/generators";
import { aggregateGrime } from "../../model/grime";
import { resolveMechanicalParts } from "../../model/mechanicalParts";
import { computePropagation, resolveScene } from "../../model/scene";
import { computeValveAreaScale, isBypassValve } from "../../model/valves";
import { deriveGasProperties, type GasProperties } from "../gases";
import { resolveMaterial } from "../materials";
import { computeMechanicalContributions } from "../mechanics";
import { buildBoreTree, type BoreResonance, type BoreTree } from "./boreNetwork";
import { compileBoreKernel, type BoreKernel } from "./impulse";
import type { CompiledInstrument, CompiledVoice, ExciterSpec, SupplyModulationSpec, WallModeSpec } from "./runtime";

export interface VoiceReport {
  generatorId: string;
  label: string;
  kind: SoundGenerator["kind"];
  segmentId: string;
  // Resonances of the bore as this generator sees it.
  resonances: BoreResonance[];
  // What the generator is expected to lock onto (before running it).
  targetFrequencyHz: number;
  generatorFrequencyHz: number;
  boreLengthMeters: number;
  wallModesHz: number[];
  reflectionTaps: number;
  radiationTaps: number;
  // Impedance magnitude curve for display (Pa s / m^3).
  curveFrequenciesHz: Float32Array;
  curveMagnitude: Float32Array;
}

export interface CompileOptions {
  sampleRate?: number;
  // Listener gain that maps far-field pascals at 1 m to full scale; found by
  // calibrateInstrument. Defaults to a conservative fixed value.
  levelGain?: number;
  // Reuse bore solutions from a previous compile of the same geometry.
  cache?: BoreKernelCache;
}

export interface CompiledDesign {
  instrument: CompiledInstrument;
  reports: VoiceReport[];
  gas: GasProperties;
  warnings: string[];
}

// Bore kernels are the expensive part of a compile; cache them by geometry.
export class BoreKernelCache {
  private readonly entries = new Map<string, BoreKernel>();
  constructor(private readonly limit = 48) {}
  get(key: string): BoreKernel | undefined {
    const value = this.entries.get(key);
    if (value) {
      this.entries.delete(key);
      this.entries.set(key, value);
    }
    return value;
  }
  set(key: string, value: BoreKernel): void {
    this.entries.set(key, value);
    while (this.entries.size > this.limit) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}

const AMBIENT = 101325;

export function compileDesign(design: AcousticDesign, options: CompileOptions = {}): CompiledDesign {
  const sampleRate = options.sampleRate ?? 44100;
  const gas = deriveGasProperties(design.gas);
  const scene = resolveScene(design.scene);
  const propagation = computePropagation(scene, gas.speedOfSoundMS, design.gas?.relativeHumidity ?? 0.4);
  // A source moving toward the listener compresses time by the Doppler ratio:
  // run the whole simulation on a clock slowed by that ratio and every
  // frequency and transient it produces arrives shifted, exactly as heard.
  const simulationRate = sampleRate / propagation.dopplerRatio;
  const offAxis = (Math.abs(scene.listenerAzimuthDeg) * Math.PI) / 180;
  const warnings: string[] = [];
  const voices: CompiledVoice[] = [];
  const reports: VoiceReport[] = [];
  const mechanical = computeMechanicalContributions(design, gas.speedOfSoundMS);
  const generators = resolveGenerators(design).filter((generator) => generator.enabled);
  if (generators.length === 0) warnings.push("No sound generator is enabled, so the physical engine is silent.");

  for (const rawGenerator of generators) {
    const generator = withKindDefaults(rawGenerator);
    const tree = buildBoreTree(design, generator.segmentId);
    if (!tree) {
      warnings.push(`Generator ${generator.label} is mounted on a missing segment.`);
      continue;
    }
    const jet = generator.kind === "air-jet" ? generator.jet : undefined;
    // The mouth cannot be larger than the pipe it is cut into.
    const pipeArea = Math.PI * tree.throatRadiusMeters ** 2;
    const mouthArea = jet ? Math.min(0.6 * pipeArea, Math.max(jet.mouthWidthMeters * (jet.autoVoice ? jet.mouthWidthMeters * 0.28 : jet.cutUpMeters), 1e-7)) : 0;
    const seriesMouth = jet ? { radiusMeters: Math.sqrt(mouthArea / Math.PI), lengthMeters: 0.0005 } : undefined;
    const key = boreKey(design, tree, gas, simulationRate, offAxis, seriesMouth ? mouthArea : 0);
    let kernel = options.cache?.get(key);
    if (!kernel) {
      kernel = compileBoreKernel(tree, gas, { sampleRate: simulationRate, offAxisRadians: offAxis, seriesMouth, portRadiates: Boolean(jet) });
      options.cache?.set(key, kernel);
    }

    const emitter = design.emitters.find((candidate) => candidate.id === generator.emitterId)
      ?? design.emitters.find((candidate) => candidate.enabled)
      ?? design.emitters[0];
    const segments = tree.segmentIds.map((id) => design.segments.find((segment) => segment.id === id)).filter((segment): segment is AcousticSegment => Boolean(segment));
    const grime = aggregateGrime([
      ...segments.map((segment) => ({ grime: segment.grime, weight: Math.max(segment.lengthMeters, 0.0001) })),
      ...design.valves.filter((valve) => tree.segmentIds.includes(valve.segmentId)).map((valve) => ({ grime: valve.grime, weight: 0.05 })),
      ...resolveMechanicalParts(design).filter((part) => tree.segmentIds.includes(part.segmentId)).map((part) => ({ grime: part.grime, weight: 0.05 }))
    ]);

    // Throttle valves upstream of the generator starve its supply.
    let supplyScale = 1;
    for (const valve of design.valves) {
      if (isBypassValve(valve) || tree.segmentIds.includes(valve.segmentId)) continue;
      const area = Math.max(0, Math.min(1, computeValveAreaScale(valve)));
      supplyScale *= (area * area) / (area * area + 0.04) * 1.04;
    }

    // Moving parts pump or chop the supply; bluff parts shed vortices.
    const supplyModulation: SupplyModulationSpec[] = [];
    let partNoise = 0;
    let sheddingFrequencyHz = 0;
    let sheddingLevel = 0;
    for (const contribution of mechanical) {
      if (!contribution.active) continue;
      partNoise += contribution.broadbandLevel;
      if (contribution.modulationDepth > 0 && contribution.modulationRateHz > 0) {
        supplyModulation.push({ rateHz: contribution.modulationRateHz, depth: Math.min(0.9, contribution.modulationDepth) });
      }
      if (contribution.passToneHz > 0) supplyModulation.push({ rateHz: contribution.passToneHz, depth: 0.3 });
      if (contribution.kind === "deflector" && contribution.areaScale < 1) {
        const host = design.segments.find((segment) => segment.id === contribution.segmentId);
        const diameter = Math.max(0.002, 2 * (host?.inletRadiusMeters ?? 0.01) * Math.sqrt(1 - contribution.areaScale));
        const speed = Math.min(120, 0.25 * Math.sqrt((2 * Math.max(generator.supplyPressurePa, 0)) / gas.densityKgM3));
        sheddingFrequencyHz = (0.2 * speed) / diameter;
        sheddingLevel = 0.25 * (1 - contribution.areaScale);
      }
    }

    const { exciter, targetFrequencyHz, generatorFrequencyHz } = buildExciter(design, generator, kernel, gas, mouthArea);
    const wallModes = buildWallModes(design.materials, segments, gas);
    const beta = (gas.gamma + 1) / 2;
    // Weak-shock theory under-predicts the harmonic growth measured in horn
    // recordings (throat levels approach half an atmosphere), so the
    // steepening rate carries an empirical factor fitted to those spectra.
    const steepening = (STEEPENING_CALIBRATION * beta * tree.steepeningLengthMeters) / (gas.densityKgM3 * gas.speedOfSoundMS ** 3);

    voices.push({
      id: generator.id,
      label: generator.label,
      gateGroup: emitter?.id ?? "default",
      bore: kernel.compiled,
      exciter,
      supplyPressurePa: Math.max(0, generator.supplyPressurePa) * supplyScale,
      attackSeconds: Math.max(0.004, envelopeSeconds(emitter?.attackEnvelope, 0.12)),
      releaseSeconds: Math.max(0.004, envelopeSeconds(emitter?.releaseEnvelope, 0.16)),
      noiseIntensity: Math.max(0, generator.flowNoise) * 0.035 + grime.noiseLevel * 0.6 + partNoise * 0.4,
      steepeningSecondsPerPa: steepening,
      gasDensityKgM3: gas.densityKgM3,
      speedOfSoundMS: gas.speedOfSoundMS,
      wallModes,
      supplyModulation,
      sheddingFrequencyHz,
      sheddingLevel
    });

    const curve = impedanceCurve(kernel, 20, 5000, 360);
    reports.push({
      generatorId: generator.id,
      label: generator.label,
      kind: generator.kind,
      segmentId: generator.segmentId,
      resonances: generator.kind === "air-jet" ? kernel.dips : kernel.peaks,
      targetFrequencyHz,
      generatorFrequencyHz,
      boreLengthMeters: tree.mainPathLengthMeters,
      wallModesHz: wallModes.map((mode) => mode.frequencyHz),
      reflectionTaps: kernel.compiled.reflection.length,
      radiationTaps: kernel.compiled.radiation.length,
      curveFrequenciesHz: curve.frequencies,
      curveMagnitude: curve.magnitude
    });
  }

  // Ground reflection: source ~3 m and microphone ~1.5 m above the ground.
  const distance = Math.min(500, Math.max(1, scene.listenerDistanceMeters));
  const pathDifference = scene.groundReflection ? Math.hypot(distance, 4.5) - distance : 0;
  const levelGain = options.levelGain ?? 0.02;
  return {
    instrument: {
      sampleRate,
      simulationRate,
      voices,
      scene: {
        outputGain: levelGain * propagation.distanceGain,
        airCutoffHz: propagation.airCutoffHz,
        groundDelaySeconds: pathDifference / gas.speedOfSoundMS,
        groundGain: pathDifference > 0.02 ? 0.5 : 0,
        reverbAmount: propagation.reverbAmount,
        pan: propagation.pan,
        windLevel: propagation.windLevel,
        windGustHz: propagation.windGustHz
      }
    },
    reports,
    gas,
    warnings
  };
}

function envelopeSeconds(points: Array<{ timeMs: number }> | undefined, fallback: number): number {
  if (!points || points.length === 0) return fallback;
  return points.reduce((max, point) => Math.max(max, point.timeMs), 0) / 1000;
}

function boreKey(design: AcousticDesign, tree: BoreTree, gas: GasProperties, rate: number, offAxis: number, mouthArea: number): string {
  const ids = new Set(tree.segmentIds);
  const segments = design.segments.filter((segment) => ids.has(segment.id));
  const materials = new Set(segments.map((segment) => segment.materialId));
  return JSON.stringify([
    rate.toFixed(3),
    offAxis.toFixed(3),
    mouthArea,
    gas.speedOfSoundMS.toFixed(4),
    gas.densityKgM3.toFixed(5),
    segments,
    design.nodes.filter((node) => segments.some((segment) => segment.toNodeId === node.id)).map((node) => [node.id, node.role]),
    design.valves.filter((valve) => ids.has(valve.segmentId)).map((valve) => [valve.id, valve.openFraction, valve.kind, valve.bypass, valve.areaCurve, valve.grime]),
    resolveMechanicalParts(design).filter((part) => ids.has(part.segmentId)).map((part) => [part.kind, part.enabled, part.pressed, part.keyBinding, part.blockedFraction, part.cavityVolumeM3, part.neckRadiusMeters, part.neckLengthMeters]),
    design.materials.filter((material) => materials.has(material.id))
  ]);
}

function impedanceCurve(kernel: BoreKernel, minHz: number, maxHz: number, points: number): { frequencies: Float32Array; magnitude: Float32Array } {
  const source = kernel.response;
  const frequencies = new Float32Array(points);
  const magnitude = new Float32Array(points);
  const step = source.frequenciesHz[1] - source.frequenciesHz[0];
  for (let i = 0; i < points; i += 1) {
    const f = minHz * Math.pow(maxHz / minHz, i / (points - 1));
    const position = Math.min(source.frequenciesHz.length - 2, f / step);
    const index = Math.floor(position);
    const t = position - index;
    const a = Math.hypot(source.zRe[index], source.zIm[index]);
    const b = Math.hypot(source.zRe[index + 1], source.zIm[index + 1]);
    frequencies[i] = f;
    magnitude[i] = a + (b - a) * t;
  }
  return { frequencies, magnitude };
}

// Mode a jet favours: frequency x cut-up / jet speed (quarter-period transit).
export const JET_STROUHAL = 0.09;
export const STEEPENING_CALIBRATION = 3;

// Fundamental of a clamped circular plate.
export function clampedPlateFrequencyHz(material: Material, radiusMeters: number, thicknessMeters: number): number {
  const rigidity = (material.youngsModulusPa * thicknessMeters ** 3) / (12 * (1 - material.poissonRatio ** 2));
  return (10.22 / (2 * Math.PI * radiusMeters ** 2)) * Math.sqrt(rigidity / (material.densityKgM3 * thicknessMeters));
}

function buildExciter(
  design: AcousticDesign,
  generator: SoundGenerator,
  kernel: BoreKernel,
  gas: GasProperties,
  mouthArea: number
): { exciter: ExciterSpec; targetFrequencyHz: number; generatorFrequencyHz: number } {
  const peaks = kernel.peaks;
  const firstPeak = peaks[0]?.frequencyHz ?? 220;
  switch (generator.kind) {
    case "diaphragm": {
      const params = generator.diaphragm!;
      const material = resolveMaterial(design.materials, params.materialId);
      const radius = Math.max(params.radiusMeters, 0.005);
      const thickness = Math.max(params.thicknessMeters, 0.00005);
      const plateHz = clampedPlateFrequencyHz(material, radius, thickness);
      // Heavy low-note diaphragms lag further behind the air column, so they
      // are tensioned proportionally lower to stay entrained.
      const lowBellTrim = Math.min(1, (firstPeak / 250) ** 0.25);
      const frequency = params.autoTune ? firstPeak * Math.max(params.tuneRatio, 0.2) * lowBellTrim : plateHz;
      const omega = 2 * Math.PI * frequency;
      // Fundamental-mode equivalents of a clamped plate: ~1/5 of the mass
      // moves, sweeping ~1/3 of the area per unit of center deflection.
      const plateMass = 0.2 * material.densityKgM3 * thickness * Math.PI * radius * radius;
      // Auto-tuned diaphragms are sized to the bell: big, low bells carry a
      // proportionally heavier disc so the air column can still entrain it.
      const mass = params.autoTune ? plateMass * Math.max(0.3, (500 / Math.max(firstPeak, 40)) ** 3) : plateMass;
      const nozzleRadius = Math.min(Math.max(params.nozzleRadiusMeters, 0.002), radius * 0.8);
      const nozzleArea = Math.PI * nozzleRadius * nozzleRadius;
      const effectiveArea = 0.31 * Math.PI * radius * radius;
      const loss = Math.max(material.dampingLossFactor, 0.002);
      return {
        targetFrequencyHz: firstPeak,
        generatorFrequencyHz: frequency,
        exciter: {
          type: "valve",
          massKg: mass,
          stiffnessNPerM: mass * omega * omega,
          // Material loss plus the air squeezed in the thin seat gap.
          dampingNsPerM: mass * omega * (loss + 0.4),
          restOpeningMeters: -Math.max(params.preloadMeters, 0),
          maxOpeningMeters: Math.max(0.0008, radius * 0.03),
          areaUpM2: Math.max(effectiveArea - nozzleArea, nozzleArea * 0.5),
          // The horn's returning pressure works on the same face once unseated.
          areaDownM2: Math.max(effectiveArea - nozzleArea, nozzleArea * 0.5),
          flowWidthMeters: 2 * Math.PI * nozzleRadius,
          dischargeCoefficient: 0.7,
          // Feed sized so a five-chime reaches the ~110 dB at 100 ft of real horns.
          feedOrificeAreaM2: 1.7 * Math.PI * (nozzleRadius * 0.13) ** 2,
          chamberVolumeM3: Math.PI * radius * radius * 0.004
        }
      };
    }
    case "lip-reed": {
      const params = generator.lips!;
      const locked = design.embouchure?.enabled && peaks.length > 0;
      const target = locked ? peaks[Math.min(peaks.length - 1, Math.max(0, Math.round(design.embouchure!.partialIndex)))].frequencyHz : firstPeak;
      const frequency = Math.max(20, locked ? target * params.tensionRatio : params.frequencyHz);
      const omega = 2 * Math.PI * frequency;
      const width = Math.max(params.widthMeters, 0.002);
      const area = width * 0.007;
      // A player thins and tightens the lips as pitch rises: less moving mass.
      const massPerArea = Math.min(40, 600 / frequency);
      const mass = massPerArea * area;
      return {
        targetFrequencyHz: locked ? target : nearestPeak(peaks, frequency),
        generatorFrequencyHz: frequency,
        exciter: {
          type: "valve",
          massKg: mass,
          stiffnessNPerM: mass * omega * omega,
          dampingNsPerM: (mass * omega) / Math.max(params.quality, 0.5),
          restOpeningMeters: Math.max(params.restOpeningMeters, 0),
          maxOpeningMeters: 0.004,
          // Lips roll outward and are also pushed apart from inside the cup
          // (a "sliding door" valve): both pressures open, the mouth more so.
          areaUpM2: area,
          areaDownM2: 0.5 * area,
          flowWidthMeters: width,
          dischargeCoefficient: 1,
          feedOrificeAreaM2: 0,
          chamberVolumeM3: 0
        }
      };
    }
    case "cane-reed": {
      const params = generator.reed!;
      const omega = 2 * Math.PI * Math.max(params.resonanceHz, 100);
      const width = Math.max(params.widthMeters, 0.002);
      const area = width * 0.01;
      const opening = Math.max(params.restOpeningMeters, 0.00005);
      const stiffness = (Math.max(params.closingPressurePa, 100) * area) / opening;
      const mass = stiffness / (omega * omega);
      return {
        targetFrequencyHz: firstPeak,
        generatorFrequencyHz: params.resonanceHz,
        exciter: {
          type: "valve",
          massKg: mass,
          stiffnessNPerM: stiffness,
          dampingNsPerM: (mass * omega) / Math.max(params.quality, 0.3),
          restOpeningMeters: opening,
          maxOpeningMeters: opening * 3,
          // Inward-striking: mouth pressure closes, bore pressure opens.
          areaUpM2: -area,
          areaDownM2: area,
          flowWidthMeters: width,
          dischargeCoefficient: 1,
          feedOrificeAreaM2: 0,
          chamberVolumeM3: 0
        }
      };
    }
    case "air-jet": {
      const params = generator.jet!;
      const jetSpeed = Math.min(Math.sqrt((2 * Math.max(generator.supplyPressurePa, 0)) / gas.densityKgM3), gas.speedOfSoundMS);
      // The jet favours the mode whose half period matches its transit time.
      // Auto-voicing cuts the mouth so the jet transit suits the lowest pipe mode.
      const lowest = kernel.dips[0]?.frequencyHz ?? firstPeak;
      const cutUp = params.autoVoice ? Math.min(0.08, Math.max(0.001, (JET_STROUHAL * 1.15 * jetSpeed) / lowest)) : Math.max(params.cutUpMeters, 0.0005);
      const preferred = (JET_STROUHAL * jetSpeed) / cutUp;
      return {
        targetFrequencyHz: nearestPeak(kernel.dips, preferred),
        generatorFrequencyHz: preferred,
        exciter: { type: "jet", flueHeightMeters: Math.max(params.flueHeightMeters, 0.0001), cutUpMeters: cutUp, mouthAreaM2: mouthArea }
      };
    }
    case "siren-chopper": {
      const params = generator.chopper!;
      const rotors = (design.timeline?.sirenRotors ?? []).filter((rotor) => rotor.enabled && rotor.rpm > 0);
      const rows = rotors.length > 0
        ? rotors.map((rotor) => ({ ports: Math.max(rotor.ports, rotor.blades, 1), targetRpm: rotor.rpm, portAreaM2: params.portAreaM2 / rotors.length, rotorDuty: params.rotorDuty, statorDuty: params.statorDuty }))
        : [{ ports: 10, targetRpm: 3000, portAreaM2: params.portAreaM2, rotorDuty: params.rotorDuty, statorDuty: params.statorDuty }];
      const spinUp = (rotors[0]?.accelerationMs ?? 3000) / 3000;
      const spinDown = (rotors[0]?.stopMs ?? 3600) / 3000;
      const tone = (rows[0].targetRpm / 60) * rows[0].ports;
      return {
        targetFrequencyHz: tone,
        generatorFrequencyHz: tone,
        exciter: {
          type: "chopper",
          rows,
          rotorRadiusMeters: params.rotorRadiusMeters,
          selfBlowing: params.selfBlowing,
          leakFraction: Math.min(0.5, Math.max(0, params.leakFraction)),
          spinUpSeconds: spinUp,
          spinDownSeconds: spinDown
        }
      };
    }
    case "electro-driver": {
      const params = generator.driver!;
      const omega = 2 * Math.PI * Math.max(params.resonanceHz, 20);
      return {
        targetFrequencyHz: params.lowFrequencyHz,
        generatorFrequencyHz: params.lowFrequencyHz,
        exciter: {
          type: "driver",
          program: params.program,
          lowFrequencyHz: params.lowFrequencyHz,
          highFrequencyHz: params.highFrequencyHz,
          cycleRateHz: params.cycleRateHz,
          waveform: params.waveform,
          amplifierVolts: params.amplifierVolts,
          movingMassKg: params.movingMassKg,
          stiffnessNPerM: params.movingMassKg * omega * omega,
          dampingNsPerM: (params.movingMassKg * omega) / 4,
          forceFactorTm: params.forceFactorTm,
          coilResistanceOhms: Math.max(params.coilResistanceOhms, 0.5),
          diaphragmAreaM2: Math.PI * params.diaphragmRadiusMeters ** 2
        }
      };
    }
    case "klaxon": {
      const params = generator.klaxon!;
      const material = resolveMaterial(design.materials, params.materialId);
      const radius = Math.max(params.diaphragmRadiusMeters, 0.005);
      const thickness = Math.max(params.diaphragmThicknessMeters, 0.00005);
      const omega = 2 * Math.PI * clampedPlateFrequencyHz(material, radius, thickness);
      const mass = 0.2 * material.densityKgM3 * thickness * Math.PI * radius * radius + 0.004;
      const tone = (params.rpm / 60) * params.teeth;
      return {
        targetFrequencyHz: tone,
        generatorFrequencyHz: omega / (2 * Math.PI),
        exciter: {
          type: "klaxon",
          teeth: Math.max(1, params.teeth),
          targetRpm: params.rpm,
          toothHeightMeters: params.toothHeightMeters,
          massKg: mass,
          stiffnessNPerM: mass * omega * omega,
          dampingNsPerM: mass * omega * (Math.max(material.dampingLossFactor, 0.002) + 0.03),
          diaphragmAreaM2: 0.31 * Math.PI * radius * radius,
          spinUpSeconds: params.spinUpMs / 3000,
          spinDownSeconds: params.spinDownMs / 3000
        }
      };
    }
    case "turbulent-jet":
    default: {
      const radius = Math.max(generator.turbulentJet?.orificeRadiusMeters ?? 0.006, 0.0005);
      return {
        targetFrequencyHz: firstPeak,
        generatorFrequencyHz: 0,
        exciter: { type: "turbulent-jet", orificeAreaM2: Math.PI * radius * radius, orificeDiameterMeters: radius * 2 }
      };
    }
  }
}

function nearestPeak(peaks: BoreResonance[], frequencyHz: number): number {
  if (peaks.length === 0) return frequencyHz;
  return peaks.reduce((best, peak) => (Math.abs(Math.log(peak.frequencyHz / frequencyHz)) < Math.abs(Math.log(best / frequencyHz)) ? peak.frequencyHz : best), peaks[0].frequencyHz);
}

// Structural (shell) resonances of the walls. A tube or bell rings in
// "ovalling" modes with n >= 2 lobes around its circumference; their pitch
// depends on the wall material's stiffness and density, the wall thickness,
// and the radius. Internal pressure excites them through small asymmetries
// (seams, bends, braces), and they radiate a metallic colour and ring-on that
// is the audible signature of the wall material.
function buildWallModes(materials: Material[], segments: AcousticSegment[], gas: GasProperties): WallModeSpec[] {
  const modes: WallModeSpec[] = [];
  // The largest sections radiate most: take the widest few.
  const ranked = [...segments].sort((left, right) => right.outletRadiusMeters * right.lengthMeters - left.outletRadiusMeters * left.lengthMeters).slice(0, 3);
  for (const segment of ranked) {
    const material = resolveMaterial(materials, segment.materialId);
    const thickness = Math.max(segment.wallThicknessMeters, 0.00005);
    const radius = Math.max((segment.inletRadiusMeters + 2 * segment.outletRadiusMeters) / 3, 0.002);
    const flare = Math.abs(segment.outletRadiusMeters - segment.inletRadiusMeters) / Math.max(segment.outletRadiusMeters, segment.inletRadiusMeters, 1e-4);
    const stiffening = 1 + 1.5 * flare;
    const plateSpeed = Math.sqrt(material.youngsModulusPa / (12 * material.densityKgM3 * (1 - material.poissonRatio ** 2)));
    const loss = Math.max(material.dampingLossFactor, 0.0005);
    for (let lobes = 2; lobes <= 4; lobes += 1) {
      const frequencyHz = (stiffening * plateSpeed * thickness * lobes * (lobes * lobes - 1)) / (2 * Math.PI * radius * radius * Math.sqrt(lobes * lobes + 1));
      if (frequencyHz < 30 || frequencyHz > 9000) continue;
      // Wall velocity at resonance ~ p * asymmetry / (loss * w * rho_w * h),
      // radiating weakly from the wetted surface.
      const surface = 2 * Math.PI * radius * segment.lengthMeters;
      const gain = (gas.densityKgM3 * surface * 0.0012) / (4 * Math.PI * loss * material.densityKgM3 * thickness * lobes);
      modes.push({ frequencyHz, qualityFactor: Math.min(400, 1 / loss), gain: Math.min(gain, 0.02) });
    }
  }
  return modes.slice(0, 9);
}

export { AMBIENT as AMBIENT_PRESSURE_PA };
