import { evaluateTimeline } from "../../model/timeline";
import type { AcousticDesign, TimelineEvaluation } from "../../model/types";
import { analyzeSpectrum, estimatePitch, pressureToSplDb, rms, type SpectrumPeak } from "./analysis";
import { BoreKernelCache, compileDesign, type CompileOptions, type CompiledDesign, type VoiceReport } from "./compile";
import { InstrumentRuntime, PhysicalVoice, type CompiledInstrument } from "./runtime";

export interface VoiceAnalysis {
  generatorId: string;
  label: string;
  // Pitch the generator actually settles on when simulated.
  soundingFrequencyHz: number;
  clarity: number;
  // Level 1 m from the mouth.
  splDb: number;
  rmsPascals: number;
  meanFlowM3S: number;
  peakThroatPressurePa: number;
}

export interface SteadyStateAnalysis {
  voices: VoiceAnalysis[];
  // All voices together, 1 m from the mouth.
  splDb: number;
  rmsPascals: number;
  spectrumPeaks: SpectrumPeak[];
  centroidHz: number;
  spectrumFrequenciesHz: Float32Array;
  spectrumLevelsDb: Float32Array;
}

export interface AnalysisOptions {
  seconds?: number;
  // Jump straight to steady blowing instead of simulating the run-up.
  warmStart?: boolean;
}

// Blow every voice for a moment and measure what comes out: the simulated
// pitch, level, and spectrum. This is the physical answer to "what does this
// design sound like", as opposed to the linear resonance list.
export function analyzeInstrument(instrument: CompiledInstrument, options: AnalysisOptions = {}): SteadyStateAnalysis {
  const rate = instrument.simulationRate;
  const seconds = options.seconds ?? 0.6;
  const total = Math.max(2048, Math.round(seconds * rate));
  const tail = Math.min(total, Math.max(2048, Math.round(Math.min(0.3, seconds * 0.5) * rate)));
  const sum = new Float32Array(total);
  const voices: VoiceAnalysis[] = [];
  for (const spec of instrument.voices) {
    const voice = new PhysicalVoice(spec, rate);
    if (options.warmStart ?? true) voice.warmStart();
    else voice.setGate(true);
    const output = new Float32Array(total);
    let flow = 0;
    let peak = 0;
    for (let i = 0; i < total; i += 1) {
      output[i] = voice.process();
      sum[i] += output[i];
      if (i >= total - tail) {
        flow += voice.lastFlow;
        peak = Math.max(peak, Math.abs(voice.lastPressure));
      }
    }
    const segment = output.subarray(total - tail);
    const pitch = estimatePitch(segment, rate, 25, 5000);
    const level = rms(segment);
    voices.push({
      generatorId: spec.id,
      label: spec.label,
      // The listener hears the simulation clock scaled to the output rate.
      soundingFrequencyHz: (pitch.frequencyHz * instrument.sampleRate) / rate,
      clarity: pitch.clarity,
      splDb: pressureToSplDb(level),
      rmsPascals: level,
      meanFlowM3S: flow / tail,
      peakThroatPressurePa: peak
    });
  }
  const segment = sum.subarray(total - tail);
  const level = rms(segment);
  const spectrum = analyzeSpectrum(segment, instrument.sampleRate, 8192, 24);
  return {
    voices,
    splDb: pressureToSplDb(level),
    rmsPascals: level,
    spectrumPeaks: spectrum.peaks,
    centroidHz: spectrum.centroidHz,
    spectrumFrequenciesHz: spectrum.frequenciesHz,
    spectrumLevelsDb: spectrum.levelsDb
  };
}

export interface CalibratedDesign extends CompiledDesign {
  analysis: SteadyStateAnalysis;
  levelGain: number;
  reports: VoiceReport[];
}

const TARGET_RMS = 0.16;

// Compile, measure, and set the listener gain so the steady sound sits at a
// comfortable level whatever its true SPL (a flute and a train horn differ by
// 60 dB; the true level is reported alongside).
export function compileCalibrated(design: AcousticDesign, options: CompileOptions & AnalysisOptions = {}): CalibratedDesign {
  const first = compileDesign(design, options);
  const analysis = analyzeInstrument(first.instrument, options);
  const levelGain = options.levelGain ?? (analysis.rmsPascals > 1e-9 ? TARGET_RMS / analysis.rmsPascals : 0.02);
  const scaled = { ...first.instrument, scene: { ...first.instrument.scene, outputGain: (first.instrument.scene.outputGain / (options.levelGain ?? 0.02)) * levelGain } };
  return { ...first, instrument: scaled, analysis, levelGain };
}

export interface RenderOptions {
  seconds: number;
  // Time the supply is released; the remainder is the ring-out.
  releaseAtSeconds?: number;
}

// Offline render of a held blast through the full listener chain.
export function renderBlast(instrument: CompiledInstrument, options: RenderOptions): Float32Array {
  const runtime = new InstrumentRuntime(instrument);
  const total = Math.max(1, Math.round(options.seconds * instrument.sampleRate));
  const release = Math.round((options.releaseAtSeconds ?? options.seconds) * instrument.sampleRate);
  const out = new Float32Array(total);
  runtime.setGate("*", true);
  const split = Math.min(total, Math.max(0, release));
  runtime.processMono(out, 0, split);
  if (split < total) {
    runtime.setGate("*", false);
    runtime.processMono(out, split, total);
  }
  return out;
}

export interface DesignRenderOptions {
  sampleRate?: number;
  // Total length when the design has no timeline automation.
  seconds?: number;
  // Ring-out kept after the supply is released.
  tailSeconds?: number;
  cache?: BoreKernelCache;
}

export interface DesignRender {
  pcm: Float32Array;
  sampleRate: number;
  calibrated: CalibratedDesign;
  followedTimeline: boolean;
}

function timelineIsActive(design: AcousticDesign): boolean {
  return Boolean(design.timeline?.tracks.some((track) => track.enabled && track.keyframes.length > 0));
}

// The design as it stands at one instant of its timeline: valve positions and
// rotor speeds are written back so the engine re-solves the bore they imply.
function applyTimelineState(design: AcousticDesign, evaluation: TimelineEvaluation): { design: AcousticDesign; signature: string } {
  const valves = design.valves.map((valve) => {
    const fraction = evaluation.valveOpenFractions[valve.id];
    return fraction === undefined ? valve : { ...valve, openFraction: Math.round(fraction * 50) / 50 };
  });
  const sirenRotors = design.timeline.sirenRotors.map((rotor) => {
    const interrupts = Math.max(rotor.ports, rotor.blades, 1);
    const frequency = evaluation.sirenRotorFrequenciesHz[rotor.id];
    return frequency === undefined ? rotor : { ...rotor, rpm: Math.round((frequency * 60) / interrupts) };
  });
  const signature = `${valves.map((valve) => valve.openFraction).join(",")}|${sirenRotors.map((rotor) => rotor.rpm).join(",")}`;
  return { design: { ...design, valves, timeline: { ...design.timeline, sirenRotors } }, signature };
}

// Offline render of the design as heard at the listener. With timeline
// automation the supply pressure, valves and rotor speeds follow their tracks
// for the timeline's duration; otherwise it is a held blast with a ring-out.
export function renderDesign(design: AcousticDesign, options: DesignRenderOptions = {}): DesignRender {
  const sampleRate = options.sampleRate ?? 44100;
  const cache = options.cache ?? new BoreKernelCache();
  const calibrated = compileCalibrated(design, { sampleRate, cache });
  const follow = timelineIsActive(design);
  const tail = Math.max(0.05, options.tailSeconds ?? 0.6);
  const seconds = follow ? Math.max(0.2, design.timeline.durationSeconds) + tail : Math.max(0.2, options.seconds ?? 3);
  const total = Math.round(seconds * sampleRate);
  const releaseAt = Math.max(1, total - Math.round(tail * sampleRate));
  const pcm = new Float32Array(total);
  const runtime = new InstrumentRuntime(calibrated.instrument);
  runtime.setGate("*", true);
  if (!follow) {
    runtime.processMono(pcm, 0, releaseAt);
  } else {
    const block = 512;
    let signature = "";
    for (let start = 0; start < releaseAt; start += block) {
      const evaluation = evaluateTimeline(design, start / sampleRate);
      const state = applyTimelineState(design, evaluation);
      if (state.signature !== signature) {
        if (signature !== "") runtime.update(compileDesign(state.design, { sampleRate, cache, levelGain: calibrated.levelGain }).instrument);
        signature = state.signature;
      }
      for (const emitter of design.emitters) {
        const scale = evaluation.emitterPressureScales[emitter.id];
        if (scale !== undefined) runtime.setSupplyScale(emitter.id, scale);
      }
      runtime.processMono(pcm, start, Math.min(releaseAt, start + block));
    }
  }
  runtime.setGate("*", false);
  runtime.processMono(pcm, releaseAt, total);
  return { pcm, sampleRate, calibrated, followedTimeline: follow };
}
