import type { AcousticDesign } from "../../model/types";
import { resolveGenerators } from "../../model/generators";
import { centsBetween } from "./analysis";
import { BoreKernelCache, compileDesign } from "./compile";
import { analyzeInstrument } from "./render";

export interface TuningResult {
  design: AcousticDesign;
  segmentId: string;
  lengthMeters: number;
  achievedFrequencyHz: number;
  cents: number;
  iterations: number;
}

export interface TuningOptions {
  // Segment whose length is trimmed; defaults to the one the generator is on.
  segmentId?: string;
  toleranceCents?: number;
  maxIterations?: number;
}

// Cut a bell or pipe to length the way a horn maker does: re-solve the bore,
// compare the resonance the generator will lock to against the target note,
// and trim until it lands. The air column's pitch falls as it gets longer.
export function tuneGeneratorToFrequency(design: AcousticDesign, generatorId: string, targetHz: number, options: TuningOptions = {}): TuningResult | null {
  const generator = resolveGenerators(design).find((candidate) => candidate.id === generatorId);
  if (!generator || !(targetHz > 0)) return null;
  const segmentId = options.segmentId ?? generator.segmentId;
  if (!design.segments.some((segment) => segment.id === segmentId)) return null;
  const tolerance = options.toleranceCents ?? 2;
  const cache = new BoreKernelCache(4);
  const measure = (candidate: AcousticDesign): number => {
    // Only this voice's air column needs solving while trimming it.
    const compiled = compileDesign({ ...candidate, generators: [generator] }, { cache });
    return compiled.reports.find((report) => report.generatorId === generatorId)?.targetFrequencyHz ?? 0;
  };
  let current = design;
  let frequency = measure(current);
  let best = { design: current, frequency };
  let iterations = 0;
  // Step exponent: halved whenever the error changes sign, so a pitch that
  // jumps between two coupled resonances still settles on the closest cut.
  let step = 1;
  let lastSign = 0;
  const error = (value: number): number => (value > 0 ? Math.abs(centsBetween(value, targetHz)) : Number.POSITIVE_INFINITY);
  while (iterations < (options.maxIterations ?? 14) && frequency > 0 && error(frequency) > tolerance) {
    const sign = Math.sign(frequency - targetHz);
    if (lastSign !== 0 && sign !== lastSign) step *= 0.5;
    lastSign = sign;
    const ratio = Math.min(2, Math.max(0.5, (frequency / targetHz) ** step));
    current = {
      ...current,
      segments: current.segments.map((segment) =>
        segment.id === segmentId ? { ...segment, lengthMeters: Math.min(20, Math.max(0.01, segment.lengthMeters * ratio)) } : segment
      )
    };
    frequency = measure(current);
    if (error(frequency) < error(best.frequency)) best = { design: current, frequency };
    iterations += 1;
  }
  current = best.design;
  frequency = best.frequency;
  const lengthMeters = current.segments.find((segment) => segment.id === segmentId)!.lengthMeters;
  return { design: current, segmentId, lengthMeters, achievedFrequencyHz: frequency, cents: frequency > 0 ? centsBetween(frequency, targetHz) : 0, iterations };
}

// Finish the job by ear: blow the voice in simulation, listen to the pitch it
// actually settles on (a diaphragm or lip valve pulls a little off the bore
// resonance), and trim the same segment until the sounded note is right.
export function tuneGeneratorToSoundingFrequency(design: AcousticDesign, generatorId: string, targetHz: number, options: TuningOptions = {}): TuningResult | null {
  const coarse = tuneGeneratorToFrequency(design, generatorId, targetHz, options);
  if (!coarse) return null;
  const generator = resolveGenerators(coarse.design).find((candidate) => candidate.id === generatorId)!;
  const tolerance = options.toleranceCents ?? 6;
  const cache = new BoreKernelCache(4);
  const listen = (candidate: AcousticDesign): number => {
    const voice = analyzeInstrument(compileDesign({ ...candidate, generators: [generator] }, { cache }).instrument, { seconds: 0.5 }).voices[0];
    return voice && voice.clarity > 0.8 ? voice.soundingFrequencyHz : 0;
  };
  let best = { design: coarse.design, frequency: listen(coarse.design) };
  // A voice that will not hold a clear note is left on its resonance.
  if (!(best.frequency > 0) || Math.abs(centsBetween(best.frequency, targetHz)) > 150) return coarse;
  let current = best;
  let iterations = coarse.iterations;
  for (let pass = 0; pass < 3 && Math.abs(centsBetween(best.frequency, targetHz)) > tolerance; pass += 1) {
    const ratio = current.frequency / targetHz;
    const trimmed: AcousticDesign = {
      ...current.design,
      segments: current.design.segments.map((segment) =>
        segment.id === coarse.segmentId ? { ...segment, lengthMeters: Math.min(20, Math.max(0.01, segment.lengthMeters * ratio)) } : segment
      )
    };
    const frequency = listen(trimmed);
    iterations += 1;
    if (!(frequency > 0)) break;
    current = { design: trimmed, frequency };
    if (Math.abs(centsBetween(frequency, targetHz)) < Math.abs(centsBetween(best.frequency, targetHz))) best = current;
  }
  const lengthMeters = best.design.segments.find((segment) => segment.id === coarse.segmentId)!.lengthMeters;
  return { design: best.design, segmentId: coarse.segmentId, lengthMeters, achievedFrequencyHz: best.frequency, cents: centsBetween(best.frequency, targetHz), iterations };
}
