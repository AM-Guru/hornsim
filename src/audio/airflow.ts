import type { AcousticDesign, Emitter, EnvelopePoint } from "../model/types";
import type { SimulationResult } from "../physics/solver";
import { deriveHornVoice } from "./brass";

export interface SustainedPartial {
  frequencyHz: number;
  gain: number;
}

export interface SustainedAirflowPlan {
  masterGain: number;
  brightness: number;
  cutoffHz: number;
  reverbAmount: number;
  pan: number;
  windLevel: number;
  windGustHz: number;
  combNotchHz: number;
  rumbleLevel: number;
  rumbleHz: number;
  modulationRateHz: number;
  modulationDepth: number;
  extraNoiseLevel: number;
  leakNoiseLevel: number;
  detuneSpreadCents: number;
  vibratoRateHz: number;
  vibratoDepthCents: number;
  // When set, the first `partialCount` partials are one phase-locked periodic
  // waveform (a lip-driven brass buzz) rendered as a single oscillator with a
  // custom PeriodicWave; remaining partials still voice individually.
  harmonic?: {
    fundamentalHz: number;
    amplitudes: number[];
    partialCount: number;
  };
  partials: SustainedPartial[];
  attackEnvelope: EnvelopePoint[];
  releaseEnvelope: EnvelopePoint[];
}

interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): void;
  linearRampToValueAtTime(value: number, endTime: number): void;
  exponentialRampToValueAtTime?(value: number, endTime: number): void;
  cancelScheduledValues?(startTime: number): void;
}

interface NodeLike {
  connect(destination: unknown): unknown;
}

interface GainNodeLike extends NodeLike {
  gain: AudioParamLike;
}

interface OscillatorNodeLike extends NodeLike {
  type: OscillatorType | string;
  frequency: AudioParamLike;
  detune?: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
  setPeriodicWave?(wave: unknown): void;
}

interface StoppableNodeLike extends NodeLike {
  start(when?: number): void;
  stop(when?: number): void;
}

interface DelayNodeLike extends NodeLike {
  delayTime: AudioParamLike;
}

interface AnalyserLike extends NodeLike {
  fftSize: number;
  frequencyBinCount: number;
  smoothingTimeConstant?: number;
  getByteFrequencyData(target: Uint8Array): void;
}

interface AudioContextLike {
  currentTime: number;
  destination: unknown;
  sampleRate?: number;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createPeriodicWave?(real: Float32Array, imag: Float32Array): unknown;
  createAnalyser?(): AnalyserLike;
  createMediaElementSource?(element: unknown): NodeLike;
  resume?(): unknown;
  createWaveShaper?(): { curve: Float32Array | null; oversample: string } & NodeLike;
  createBiquadFilter?(): { type: string; frequency: AudioParamLike; Q: AudioParamLike; gain?: AudioParamLike } & NodeLike;
  createConvolver?(): { buffer: unknown } & NodeLike;
  createBufferSource?(): StoppableNodeLike & { buffer: unknown; loop: boolean; playbackRate?: AudioParamLike };
  createBuffer?(channels: number, length: number, sampleRate: number): { getChannelData(channel: number): Float32Array };
  createDelay?(maxDelaySeconds?: number): DelayNodeLike;
  createStereoPanner?(): { pan: AudioParamLike } & NodeLike;
}

interface ActiveVoice {
  oscillators: OscillatorNodeLike[];
  gains: GainNodeLike[];
  extraSources: StoppableNodeLike[];
  extraGains: GainNodeLike[];
  plan: SustainedAirflowPlan;
  // Kept so update() can retune a playing voice without rebuilding the graph.
  master: GainNodeLike;
  sumBus: GainNodeLike;
  tone: { frequency: AudioParamLike } | null;
  // Player vibrato output node; new oscillators joining mid-note connect too.
  vibrato: NodeLike | null;
  // True when oscillators[0] is the phase-locked PeriodicWave note.
  harmonicEngaged: boolean;
}

export function createSustainedAirflowPlan(result: SimulationResult, design: AcousticDesign, emitterId: string): SustainedAirflowPlan {
  const emitter = design.emitters.find((candidate) => candidate.id === emitterId) ?? design.emitters[0];
  const driveScale = emitter ? getEmitterDriveScale(emitter) : 1;
  const voice = deriveHornVoice(result, design, driveScale);

  return {
    masterGain: voice.masterGain,
    brightness: voice.brightness,
    cutoffHz: voice.cutoffHz,
    reverbAmount: voice.reverbAmount,
    pan: voice.pan,
    windLevel: voice.windLevel,
    windGustHz: voice.windGustHz,
    combNotchHz: voice.combNotchHz,
    rumbleLevel: voice.rumbleLevel,
    rumbleHz: voice.rumbleHz,
    modulationRateHz: voice.modulationRateHz,
    modulationDepth: voice.modulationDepth,
    extraNoiseLevel: voice.extraNoiseLevel,
    leakNoiseLevel: voice.leakNoiseLevel,
    detuneSpreadCents: voice.detuneSpreadCents,
    vibratoRateHz: voice.vibratoRateHz,
    vibratoDepthCents: voice.vibratoDepthCents,
    harmonic: voice.harmonicVoice,
    partials: voice.partials.map((partial) => ({ frequencyHz: partial.frequencyHz, gain: partial.gain })),
    attackEnvelope: normalizeEnvelope(emitter?.attackEnvelope ?? [{ timeMs: 0, value: 0 }, { timeMs: 120, value: 1 }], 1),
    releaseEnvelope: normalizeEnvelope(emitter?.releaseEnvelope ?? [{ timeMs: 0, value: 1 }, { timeMs: 160, value: 0 }], 0)
  };
}

export class AirflowAudioEngine {
  private audioContext: AudioContextLike | null = null;
  private readonly activeVoices = new Map<string, ActiveVoice>();
  // Shared output bus: every voice (and any attached reference recording)
  // flows through it into the destination AND the spectrum analyser, so the
  // Spectrum view measures exactly what is heard.
  private masterOut: GainNodeLike | null = null;
  private analyser: AnalyserLike | null = null;
  private readonly attachedMediaElements = new Set<unknown>();

  constructor(private readonly createAudioContext: () => AudioContextLike = () => new AudioContext()) {}

  private getMasterOut(audioContext: AudioContextLike): GainNodeLike {
    if (!this.masterOut) {
      this.masterOut = audioContext.createGain();
      this.masterOut.gain.value = 1;
      this.masterOut.connect(audioContext.destination);
      const analyser = audioContext.createAnalyser?.();
      if (analyser) {
        analyser.fftSize = 4096;
        if (analyser.smoothingTimeConstant !== undefined) analyser.smoothingTimeConstant = 0.5;
        this.masterOut.connect(analyser);
        this.analyser = analyser;
      }
    }
    return this.masterOut;
  }

  // The context and output bus, for other sound sources (the physical-model
  // worklet) that should be heard and analysed alongside these voices.
  getOutputHost(): { context: AudioContextLike; output: GainNodeLike } {
    const audioContext = this.getAudioContext();
    return { context: audioContext, output: this.getMasterOut(audioContext) };
  }

  // Latest output spectrum (byte-scaled dB per bin). Returns null until audio
  // has started at least once.
  getSpectrumFrame(target: Uint8Array): { sampleRate: number; binCount: number } | null {
    if (!this.audioContext || !this.analyser) return null;
    this.analyser.getByteFrequencyData(target);
    return { sampleRate: this.audioContext.sampleRate ?? 44100, binCount: this.analyser.frequencyBinCount };
  }

  // Route a reference recording's <audio> element through the same output bus,
  // so the real instrument and the synthesis are seen by the same analyser.
  attachMediaElement(element: unknown): boolean {
    const audioContext = this.getAudioContext();
    audioContext.resume?.();
    if (this.attachedMediaElements.has(element)) return true;
    if (!audioContext.createMediaElementSource) return false;
    try {
      const source = audioContext.createMediaElementSource(element);
      source.connect(this.getMasterOut(audioContext));
      this.attachedMediaElements.add(element);
      return true;
    } catch {
      return false;
    }
  }

  start(voiceId: string, plan: SustainedAirflowPlan): void {
    this.release(voiceId);
    const audioContext = this.getAudioContext();
    const now = audioContext.currentTime;

    // Master feeds a soft limiter so loud stacked chords saturate gracefully
    // instead of clipping harshly. Every effect is feature-detected so a minimal
    // test context still renders exactly one oscillator per partial.
    const master = audioContext.createGain();
    master.gain.value = plan.masterGain;
    // master -> stereo pan (mic azimuth) -> soft limiter -> destination.
    const panner = audioContext.createStereoPanner?.();
    const limiter = createSoftLimiter(audioContext);
    let tail: NodeLike = master;
    if (panner) {
      panner.pan.value = Math.max(-1, Math.min(1, plan.pan));
      tail.connect(panner);
      tail = panner;
    }
    if (limiter) {
      tail.connect(limiter);
      tail = limiter;
    }
    tail.connect(this.getMasterOut(audioContext));

    // Dry chain: partials -> sum -> highpass (kill rumble) -> brass nonlinearity
    // -> voicing lowpass -> bus. Then the bus fans out to chorus (thickness and
    // beating) and reverb (space/reflections/ring-out), which are what made the
    // dry sines sound sterile before.
    const sumBus = audioContext.createGain();
    sumBus.gain.value = 1;
    let node: NodeLike = sumBus;
    const extraSources: StoppableNodeLike[] = [];
    const extraGains: GainNodeLike[] = [];

    const highpass = audioContext.createBiquadFilter?.();
    if (highpass) {
      highpass.type = "highpass";
      highpass.frequency.value = 70;
      node.connect(highpass);
      node = highpass;
    }
    const shaper = createBrassShaper(audioContext, plan.brightness);
    if (shaper) {
      node.connect(shaper);
      node = shaper;
    }
    const tone = audioContext.createBiquadFilter?.();
    if (tone) {
      tone.type = "lowpass";
      tone.frequency.value = plan.cutoffHz;
      tone.Q.value = 0.6;
      node.connect(tone);
      node = tone;
      // A brass note blooms: the spectrum opens with the air, so the voicing
      // filter sweeps up across the attack instead of being open from t=0.
      if (plan.harmonic) {
        const attackSeconds = getEnvelopeDurationSeconds(plan.attackEnvelope);
        tone.frequency.setValueAtTime(Math.max(600, plan.cutoffHz * 0.35), now);
        tone.frequency.linearRampToValueAtTime(plan.cutoffHz, now + attackSeconds + 0.08);
      }
    }
    // Moving parts (whistle ball, piston, worn fan) pump the airstream: an LFO
    // rocks the summed tone between full level and (1 - depth).
    if (plan.modulationDepth > 0 && plan.modulationRateHz > 0) {
      sumBus.gain.value = 1 - plan.modulationDepth * 0.5;
      const wobble = createLfoSource(audioContext, plan.modulationRateHz, plan.modulationDepth * 0.5);
      if (wobble) {
        wobble.source.connect(sumBus.gain as unknown as NodeLike);
        wobble.source.start(now);
        extraSources.push(wobble.source);
      }
    }
    // Ground-reflection comb notch: the direct + reflected paths interfere.
    if (plan.combNotchHz > 0) {
      const notch = audioContext.createBiquadFilter?.();
      if (notch) {
        notch.type = "notch";
        notch.frequency.value = plan.combNotchHz;
        notch.Q.value = 1.2;
        node.connect(notch);
        node = notch;
      }
    }
    const busOut = node;
    busOut.connect(master);

    // Chorus thickens multi-bell horns; a solo lip-driven note must NOT be
    // doubled — the ensemble shimmer is exactly what reads as synthetic.
    const chorus = plan.harmonic ? { sources: [] as StoppableNodeLike[] } : createChorus(audioContext, busOut, master);
    extraSources.push(...chorus.sources);

    const reverb = createReverb(audioContext, plan.reverbAmount);
    if (reverb) {
      busOut.connect(reverb.input);
      reverb.output.connect(master);
    }

    const transient = createTransient(audioContext, master, plan, now);
    extraSources.push(...transient.sources);
    extraGains.push(...transient.gains);

    // Player vibrato: one shared LFO (in cents) wobbles every oscillator's
    // detune together, so the whole note breathes as one. Real players start
    // a note straight and let vibrato in after a beat, so the LFO fades in
    // through a delayed gain.
    let vibrato: NodeLike | null = null;
    if (plan.vibratoDepthCents > 0 && plan.vibratoRateHz > 0) {
      const lfo = createLfoSource(audioContext, plan.vibratoRateHz, plan.vibratoDepthCents);
      if (lfo) {
        const onset = audioContext.createGain();
        onset.gain.setValueAtTime(0, now);
        onset.gain.setValueAtTime(0, now + 0.25);
        onset.gain.linearRampToValueAtTime(1, now + 0.7);
        lfo.source.connect(onset);
        lfo.source.start(now);
        extraSources.push(lfo.source);
        vibrato = onset;
      }
    }

    const oscillators: OscillatorNodeLike[] = [];
    const gains: GainNodeLike[] = [];
    const wave = plan.harmonic ? createHarmonicWave(audioContext, plan.harmonic.amplitudes) : null;
    let firstIndividualPartial = 0;
    if (plan.harmonic && wave) {
      // The locked note: one oscillator whose PeriodicWave IS the harmonic
      // series, phase-coherent like a real lip-driven pressure waveform.
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.setPeriodicWave?.(wave);
      // Lip transient: the pitch scoops in from slightly flat as the lips lock.
      const fundamental = Math.max(1, plan.harmonic.fundamentalHz);
      oscillator.frequency.setValueAtTime(fundamental * 0.975, now);
      if (oscillator.frequency.exponentialRampToValueAtTime) {
        oscillator.frequency.exponentialRampToValueAtTime(fundamental, now + 0.055);
      } else {
        oscillator.frequency.linearRampToValueAtTime(fundamental, now + 0.055);
      }
      if (oscillator.detune && vibrato) vibrato.connect(oscillator.detune as unknown as NodeLike);
      oscillator.connect(gain);
      gain.connect(sumBus);
      scheduleEnvelope(gain.gain, plan.attackEnvelope, now, harmonicLevel(plan.harmonic.amplitudes));
      oscillator.start(now);
      oscillators.push(oscillator);
      gains.push(gain);
      firstIndividualPartial = plan.harmonic.partialCount;
    }
    plan.partials.slice(firstIndividualPartial).forEach((partial, index) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "sine"; // the mode IS the partial; harmonics come from the brass nonlinearity
      oscillator.frequency.value = partial.frequencyHz;
      // A few cents of per-partial detune makes the chord beat and breathe like
      // real cast bells instead of a sterile additive tone; grime deposits widen
      // the spread as they unbalance each resonator.
      if (oscillator.detune) {
        oscillator.detune.value = detuneCents(firstIndividualPartial + index, plan.detuneSpreadCents);
        if (vibrato) vibrato.connect(oscillator.detune as unknown as NodeLike);
      }
      oscillator.connect(gain);
      gain.connect(sumBus);
      scheduleEnvelope(gain.gain, plan.attackEnvelope, now, partial.gain);
      oscillator.start(now);
      oscillators.push(oscillator);
      gains.push(gain);
    });

    const air = createAirNoise(audioContext, sumBus, plan, now);
    extraSources.push(...air.sources);
    extraGains.push(...air.gains);

    // Seal-leak hiss: air escaping past a badly-seated valve, brighter and
    // thinner than breath noise, straight to the master (it bypasses the bore).
    const leak = createLeakNoise(audioContext, master, plan, now);
    extraSources.push(...leak.sources);
    extraGains.push(...leak.gains);

    // Wind turbulence + gusting, and blower rumble for sirens — both go straight
    // to master so they are heard as ambience/rumble around the tone.
    const wind = createWind(audioContext, master, plan, now);
    extraSources.push(...wind.sources);
    const rumble = createRumble(audioContext, master, plan, now);
    extraSources.push(...rumble.sources);
    extraGains.push(...rumble.gains);

    this.activeVoices.set(voiceId, {
      oscillators,
      gains,
      extraSources,
      extraGains,
      plan,
      master,
      sumBus,
      tone: tone ?? null,
      vibrato,
      harmonicEngaged: Boolean(plan.harmonic && wave)
    });
  }

  // Retune a voice that is already sounding — new partial frequencies/gains,
  // master level, and cutoff ramp over a short glide instead of rebuilding the
  // graph, so valve keys and part throttles are audible mid-note.
  update(voiceId: string, plan: SustainedAirflowPlan): void {
    const voice = this.activeVoices.get(voiceId);
    if (!voice || !this.audioContext) return;
    const audioContext = this.audioContext;
    const now = audioContext.currentTime;
    const glideSeconds = 0.08;

    // Switching between locked-lips and multi-mode voicing mid-note changes the
    // graph shape; rebuild with a fast attack instead of mismatching oscillators.
    const wantsHarmonic = Boolean(plan.harmonic && plan.harmonic.amplitudes.length > 0 && audioContext.createPeriodicWave);
    if (voice.harmonicEngaged !== wantsHarmonic) {
      this.start(voiceId, { ...plan, attackEnvelope: [{ timeMs: 0, value: 0 }, { timeMs: 30, value: 1 }] });
      return;
    }

    rampParam(voice.master.gain, plan.masterGain, now, glideSeconds);
    if (voice.tone) rampParam(voice.tone.frequency, plan.cutoffHz, now, glideSeconds);

    let firstIndividualPartial = 0;
    if (voice.harmonicEngaged && plan.harmonic) {
      // Glide the locked note: one frequency ramp moves the whole harmonic
      // stack (a pressed valve reads as a clean gliss), and a changed spectrum
      // swaps the PeriodicWave in place.
      rampParam(voice.oscillators[0].frequency, plan.harmonic.fundamentalHz, now, glideSeconds);
      rampParam(voice.gains[0].gain, harmonicLevel(plan.harmonic.amplitudes), now, glideSeconds);
      if (amplitudesDiffer(voice.plan.harmonic?.amplitudes ?? [], plan.harmonic.amplitudes)) {
        const wave = createHarmonicWave(audioContext, plan.harmonic.amplitudes);
        if (wave) voice.oscillators[0].setPeriodicWave?.(wave);
      }
      firstIndividualPartial = plan.harmonic.partialCount;
    }

    // Individually-voiced partials (all of them, or the mechanical tones after
    // the harmonic block). Oscillator i+offset corresponds to partial i.
    const oscillatorOffset = voice.harmonicEngaged ? 1 : 0;
    const extraPartials = plan.partials.slice(firstIndividualPartial);
    const sharedCount = Math.min(voice.oscillators.length - oscillatorOffset, extraPartials.length);
    for (let index = 0; index < sharedCount; index += 1) {
      rampParam(voice.oscillators[index + oscillatorOffset].frequency, extraPartials[index].frequencyHz, now, glideSeconds);
      rampParam(voice.gains[index + oscillatorOffset].gain, extraPartials[index].gain, now, glideSeconds);
    }
    // Partials the new plan no longer voices fade out but keep running, ready
    // to fade back in on the next update.
    for (let index = extraPartials.length + oscillatorOffset; index < voice.oscillators.length; index += 1) {
      rampParam(voice.gains[index].gain, 0.0001, now, glideSeconds);
    }
    // Newly-voiced partials join the running sum bus.
    for (let index = voice.oscillators.length - oscillatorOffset; index < extraPartials.length; index += 1) {
      const partial = extraPartials[index];
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = partial.frequencyHz;
      if (oscillator.detune) {
        oscillator.detune.value = detuneCents(firstIndividualPartial + index, plan.detuneSpreadCents);
        if (voice.vibrato) voice.vibrato.connect(oscillator.detune as unknown as NodeLike);
      }
      oscillator.connect(gain);
      gain.connect(voice.sumBus);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(Math.max(0.0001, partial.gain), now + glideSeconds);
      oscillator.start(now);
      voice.oscillators.push(oscillator);
      voice.gains.push(gain);
    }
    voice.plan = { ...plan, attackEnvelope: voice.plan.attackEnvelope, releaseEnvelope: voice.plan.releaseEnvelope };
  }

  release(voiceId: string): void {
    const voice = this.activeVoices.get(voiceId);
    if (!voice || !this.audioContext) return;
    const now = this.audioContext.currentTime;
    const releaseSeconds = getEnvelopeDurationSeconds(voice.plan.releaseEnvelope);
    voice.gains.forEach((gain) => scheduleEnvelope(gain.gain, voice.plan.releaseEnvelope, now, gain.gain.value));
    voice.extraGains.forEach((gain) => scheduleEnvelope(gain.gain, voice.plan.releaseEnvelope, now, gain.gain.value));
    voice.oscillators.forEach((oscillator) => oscillator.stop(now + releaseSeconds + 0.4));
    voice.extraSources.forEach((source) => source.stop(now + releaseSeconds + 0.4));
    this.activeVoices.delete(voiceId);
  }

  releaseAll(): void {
    Array.from(this.activeVoices.keys()).forEach((voiceId) => this.release(voiceId));
  }

  isActive(voiceId: string): boolean {
    return this.activeVoices.has(voiceId);
  }

  private getAudioContext(): AudioContextLike {
    if (!this.audioContext) this.audioContext = this.createAudioContext();
    return this.audioContext;
  }
}

function createBrassShaper(context: AudioContextLike, brightness: number): ({ curve: Float32Array | null; oversample: string } & NodeLike) | null {
  const shaper = context.createWaveShaper?.();
  if (!shaper) return null;
  const samples = 2048;
  const drive = 1 + brightness * 5.5;
  const curve = new Float32Array(samples);
  for (let index = 0; index < samples; index += 1) {
    const x = (index / (samples - 1)) * 2 - 1;
    // Asymmetric steepening enriches even harmonics too, closer to a real horn's
    // buzzy spectrum than a symmetric tanh.
    curve[index] = Math.tanh(x * drive + 0.18 * x * x * drive) / Math.tanh(drive + 0.18 * drive);
  }
  shaper.curve = curve;
  shaper.oversample = "2x";
  return shaper;
}

function createSoftLimiter(context: AudioContextLike): NodeLike | null {
  const shaper = context.createWaveShaper?.();
  if (!shaper) return null;
  const samples = 1024;
  const curve = new Float32Array(samples);
  for (let index = 0; index < samples; index += 1) {
    const x = (index / (samples - 1)) * 2 - 1;
    // Gentle knee: near-unity for quiet signal, tanh-limited near the rails.
    curve[index] = Math.tanh(x * 1.25) / Math.tanh(1.25);
  }
  shaper.curve = curve;
  shaper.oversample = "2x";
  return shaper;
}

// A dark, natural space: a short pre-delay, a handful of discrete early
// reflections, and a smoothed (low-passed), stereo-decorrelated exponential
// tail. Far more convincing than raw white noise, which sounded metallic.
function createReverb(context: AudioContextLike, amount: number): { input: NodeLike; output: NodeLike } | null {
  if (amount <= 0 || !context.createConvolver || !context.createBuffer || !context.createGain) return null;
  const sampleRate = context.sampleRate ?? 44100;
  const length = Math.floor(sampleRate * 1.8);
  const preDelay = Math.floor(0.012 * sampleRate);
  const earlyReflections: Array<[number, number]> = [[0.011, 0.62], [0.019, 0.5], [0.03, 0.4], [0.043, 0.32], [0.061, 0.24], [0.083, 0.18]];
  const buffer = context.createBuffer(2, length, sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (const [timeSeconds, amplitude] of earlyReflections) {
      const index = Math.floor(timeSeconds * sampleRate);
      if (index < length) data[index] += (channel === 0 ? amplitude : -amplitude) * 0.8;
    }
    let lowpassed = 0;
    for (let i = preDelay; i < length; i += 1) {
      const progress = (i - preDelay) / (length - preDelay);
      const envelope = Math.pow(1 - progress, 2.3);
      const white = Math.random() * 2 - 1;
      lowpassed += 0.32 * (white - lowpassed); // one-pole lowpass darkens the tail
      data[i] += lowpassed * envelope * 0.55;
    }
  }
  const convolver = context.createConvolver();
  convolver.buffer = buffer;
  const wet = context.createGain();
  wet.gain.value = amount;
  convolver.connect(wet);
  return { input: convolver, output: wet };
}

// Chorus/ensemble: two lightly modulated delay lines panned left/right thicken
// the tone and add slow beating, so a static additive chord feels alive.
function createChorus(context: AudioContextLike, input: NodeLike, output: NodeLike): { sources: StoppableNodeLike[] } {
  if (!context.createDelay || !context.createGain || !context.createBufferSource || !context.createBuffer) return { sources: [] };
  const sources: StoppableNodeLike[] = [];
  const voices: Array<{ delaySeconds: number; rateHz: number; depthSeconds: number; pan: number }> = [
    { delaySeconds: 0.017, rateHz: 0.7, depthSeconds: 0.0022, pan: -0.5 },
    { delaySeconds: 0.024, rateHz: 0.53, depthSeconds: 0.0028, pan: 0.5 }
  ];
  for (const voice of voices) {
    const delay = context.createDelay(0.1);
    delay.delayTime.value = voice.delaySeconds;
    const wet = context.createGain();
    wet.gain.value = 0.28;
    input.connect(delay);
    const panner = context.createStereoPanner?.();
    if (panner) {
      panner.pan.value = voice.pan;
      delay.connect(panner);
      panner.connect(wet);
    } else {
      delay.connect(wet);
    }
    wet.connect(output);
    const lfo = createLfoSource(context, voice.rateHz, voice.depthSeconds);
    if (lfo) {
      lfo.source.connect(delay.delayTime as unknown as NodeLike);
      lfo.source.start(context.currentTime);
      sources.push(lfo.source);
    }
  }
  return { sources };
}

// A looping low-frequency sine as an AudioBufferSource (not a counted
// oscillator), scaled to a modulation depth.
function createLfoSource(context: AudioContextLike, rateHz: number, depthSeconds: number): { source: StoppableNodeLike } | null {
  if (!context.createBufferSource || !context.createBuffer) return null;
  const sampleRate = context.sampleRate ?? 44100;
  const length = Math.max(1, Math.floor(sampleRate / Math.max(rateHz, 0.05)));
  const buffer = context.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.sin((2 * Math.PI * i) / length) * depthSeconds;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  return { source };
}

// Wind: low-passed broadband turbulence whose level gusts up and down. Louder
// wind rides over the tone the way it does across an open field.
function createWind(context: AudioContextLike, output: NodeLike, plan: SustainedAirflowPlan, now: number): { sources: StoppableNodeLike[] } {
  if (plan.windLevel <= 0 || !context.createBufferSource || !context.createBuffer || !context.createGain) return { sources: [] };
  const sampleRate = context.sampleRate ?? 44100;
  const buffer = context.createBuffer(1, sampleRate, sampleRate);
  const data = buffer.getChannelData(0);
  let previous = 0;
  for (let i = 0; i < data.length; i += 1) {
    previous = previous * 0.86 + (Math.random() * 2 - 1) * 0.14;
    data[i] = previous;
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const tone = context.createBiquadFilter?.();
  const windGain = context.createGain();
  windGain.gain.value = plan.windLevel;
  if (tone) {
    tone.type = "lowpass";
    tone.frequency.value = 900;
    source.connect(tone);
    tone.connect(windGain);
  } else {
    source.connect(windGain);
  }
  windGain.connect(output);
  const sources: StoppableNodeLike[] = [source];
  const gust = createLfoSource(context, plan.windGustHz, plan.windLevel * 0.7);
  if (gust) {
    gust.source.connect(windGain.gain as unknown as NodeLike);
    gust.source.start(now);
    sources.push(gust.source);
  }
  source.start(now);
  return { sources };
}

// Blower/motor rumble for sirens: low-passed brown noise, the sub-bass bed that
// sits under the chopper tone (and pulls the spectral centroid down like the
// real recordings).
function createRumble(context: AudioContextLike, output: NodeLike, plan: SustainedAirflowPlan, now: number): { sources: StoppableNodeLike[]; gains: GainNodeLike[] } {
  if (plan.rumbleLevel <= 0 || !context.createBufferSource || !context.createBuffer || !context.createGain) return { sources: [], gains: [] };
  const sampleRate = context.sampleRate ?? 44100;
  const buffer = context.createBuffer(1, sampleRate, sampleRate);
  const data = buffer.getChannelData(0);
  let previous = 0;
  for (let i = 0; i < data.length; i += 1) {
    previous = previous * 0.98 + (Math.random() * 2 - 1) * 0.02;
    data[i] = previous * 6;
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const tone = context.createBiquadFilter?.();
  const gain = context.createGain();
  if (tone) {
    tone.type = "lowpass";
    tone.frequency.value = Math.max(60, plan.rumbleHz * 2.2);
    tone.Q.value = 0.7;
    source.connect(tone);
    tone.connect(gain);
  } else {
    source.connect(gain);
  }
  gain.connect(output);
  scheduleEnvelope(gain.gain, plan.attackEnvelope, now, plan.rumbleLevel);
  source.start(now);
  return { sources: [source], gains: [gain] };
}

// A short filtered noise burst at onset: the airy "chiff"/"blat" a real horn or
// siren makes as flow hits the resonator.
function createTransient(context: AudioContextLike, output: NodeLike, plan: SustainedAirflowPlan, now: number): { sources: StoppableNodeLike[]; gains: GainNodeLike[] } {
  if (!context.createBufferSource || !context.createBuffer || !context.createGain) return { sources: [], gains: [] };
  const sampleRate = context.sampleRate ?? 44100;
  const length = Math.floor(0.18 * sampleRate);
  const buffer = context.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  source.buffer = buffer;
  const band = context.createBiquadFilter?.();
  const gain = context.createGain();
  const peak = Math.min(0.12, 0.05 + plan.brightness * 0.08);
  if (band) {
    band.type = "bandpass";
    band.frequency.value = 1600;
    band.Q.value = 0.9;
    source.connect(band);
    band.connect(gain);
  } else {
    source.connect(gain);
  }
  gain.connect(output);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.01);
  gain.gain.exponentialRampToValueAtTime?.(0.0001, now + 0.16);
  source.start(now);
  return { sources: [source], gains: [gain] };
}

// Sine-phased Fourier coefficients for the locked note's harmonic amplitudes.
// Web Audio normalizes the wave, so overall loudness comes from harmonicLevel.
function createHarmonicWave(context: AudioContextLike, amplitudes: number[]): unknown | null {
  if (!context.createPeriodicWave || amplitudes.length === 0) return null;
  const real = new Float32Array(amplitudes.length + 1);
  const imag = new Float32Array(amplitudes.length + 1);
  amplitudes.forEach((amplitude, index) => {
    imag[index + 1] = Math.max(0, amplitude);
  });
  return context.createPeriodicWave(real, imag);
}

// The normalized PeriodicWave peaks near 1 regardless of harmonic content, so
// scale the note from its strongest partial to sit at the same loudness the
// per-partial oscillator stack produced.
function harmonicLevel(amplitudes: number[]): number {
  return Math.min(0.55, Math.max(0.05, Math.max(...amplitudes, 0) * 1.5));
}

function amplitudesDiffer(previous: number[], next: number[]): boolean {
  if (previous.length !== next.length) return true;
  // Relative to the spectrum's own scale, so quiet voices still swap waves.
  const scale = Math.max(...previous, ...next, 1e-6);
  return next.some((value, index) => Math.abs(value - previous[index]) > 0.02 * scale);
}

function detuneCents(index: number, spreadCents = 4): number {
  const s = Math.sin(index * 12.9898) * 43758.5453;
  return ((s - Math.floor(s)) * 2 - 1) * spreadCents;
}

function rampParam(param: AudioParamLike, value: number, now: number, glideSeconds: number): void {
  param.cancelScheduledValues?.(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(Math.max(0.0001, value), now + glideSeconds);
}

// Air escaping past a closed-but-leaky valve seat: thin, bright hiss.
function createLeakNoise(
  context: AudioContextLike,
  destination: NodeLike,
  plan: SustainedAirflowPlan,
  now: number
): { sources: StoppableNodeLike[]; gains: GainNodeLike[] } {
  if (plan.leakNoiseLevel <= 0 || !context.createBufferSource || !context.createBuffer) return { sources: [], gains: [] };
  const sampleRate = context.sampleRate ?? 44100;
  const buffer = context.createBuffer(1, sampleRate, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const gain = context.createGain();
  const band = context.createBiquadFilter?.();
  if (band) {
    band.type = "highpass";
    band.frequency.value = 3200;
    source.connect(band);
    band.connect(gain);
  } else {
    source.connect(gain);
  }
  gain.connect(destination);
  scheduleEnvelope(gain.gain, plan.attackEnvelope, now, plan.leakNoiseLevel);
  source.start(now);
  return { sources: [source], gains: [gain] };
}

function createAirNoise(
  context: AudioContextLike,
  destination: NodeLike,
  plan: SustainedAirflowPlan,
  now: number
): { sources: StoppableNodeLike[]; gains: GainNodeLike[] } {
  if (!context.createBufferSource || !context.createBuffer) return { sources: [], gains: [] };
  const sampleRate = context.sampleRate ?? 44100;
  const buffer = context.createBuffer(1, sampleRate, sampleRate);
  const data = buffer.getChannelData(0);
  let previous = 0;
  for (let index = 0; index < data.length; index += 1) {
    const white = Math.random() * 2 - 1;
    previous = previous * 0.65 + white * 0.35;
    data[index] = previous;
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const noiseGain = context.createGain();
  const band = context.createBiquadFilter?.();
  source.connect(band ?? noiseGain);
  if (band) {
    band.type = "bandpass";
    band.frequency.value = 1800;
    band.Q.value = 0.8;
    band.connect(noiseGain);
  }
  noiseGain.connect(destination);
  // Contamination and shed-vortex turbulence ride on top of the base breath
  // noise, so a fouled or baffled instrument audibly roughens. The base bed is
  // kept low so a clean instrument sounds focused, not airy.
  scheduleEnvelope(noiseGain.gain, plan.attackEnvelope, now, 0.016 + plan.extraNoiseLevel);
  source.start(now);
  return { sources: [source], gains: [noiseGain] };
}

function getEmitterDriveScale(emitter: Emitter): number {
  const pressureScale = emitter.pressurePa / 120;
  const flowScale = emitter.flowRateM3S / 0.002;
  return Math.min(4, Math.max(0.05, (pressureScale + flowScale) / 2));
}

function normalizeEnvelope(points: EnvelopePoint[], requiredLastValue: number): EnvelopePoint[] {
  const sorted = points
    .filter((point) => Number.isFinite(point.timeMs) && Number.isFinite(point.value))
    .map((point) => ({ timeMs: Math.max(0, point.timeMs), value: Math.min(1, Math.max(0, point.value)) }))
    .sort((left, right) => left.timeMs - right.timeMs);
  if (sorted.length === 0) return [{ timeMs: 0, value: requiredLastValue }];
  const last = sorted[sorted.length - 1];
  return last.value === requiredLastValue ? sorted : [...sorted, { timeMs: last.timeMs, value: requiredLastValue }];
}

function scheduleEnvelope(audioParam: AudioParamLike, envelope: EnvelopePoint[], startTimeSeconds: number, gainScale: number): void {
  audioParam.cancelScheduledValues?.(startTimeSeconds);
  envelope.forEach((point, index) => {
    const value = Math.max(0.0001, point.value * gainScale);
    const time = startTimeSeconds + point.timeMs / 1000;
    if (index === 0) {
      audioParam.setValueAtTime(value, time);
      return;
    }
    audioParam.linearRampToValueAtTime(value, time);
  });
}

function getEnvelopeDurationSeconds(envelope: EnvelopePoint[]): number {
  return Math.max(0.02, envelope.reduce((max, point) => Math.max(max, point.timeMs), 0) / 1000);
}
