import { createStraightHornDesign } from "../model/factory";
import type { SimulationResult } from "../physics/solver";
import { AirflowAudioEngine, createSustainedAirflowPlan } from "./airflow";

const result: SimulationResult = {
  modes: [
    { index: 1, frequencyHz: 110, relativeStrength: 1, qualityFactor: 12 },
    { index: 2, frequencyHz: 330, relativeStrength: 0.33, qualityFactor: 10 }
  ],
  pathSummaries: [],
  materialSummaries: [],
  mechanicalSummaries: [],
  gasProperties: {
    molarMassKgPerMol: 0.029,
    gamma: 1.4,
    densityKgM3: 1.2,
    speedOfSoundMS: 343,
    dynamicViscosityPaS: 0.000018,
    waterVaporPressurePa: 0
  },
  frequencyResponse: [],
  impedancePaSM3: 1000,
  timelinePreview: {
    timeSeconds: 0,
    trackValues: {},
    emitterPressureScales: {},
    emitterFlowScales: {},
    valveOpenFractions: {},
    sirenRotorFrequenciesHz: {},
    mechanicalPartRatesHz: {},
    doppler: {
      referenceFrequencyHz: 440,
      shiftedFrequencyHz: 440,
      ratio: 1,
      cents: 0,
      sourceVelocityMS: 0,
      observerVelocityMS: 0,
      speedOfSoundMS: 343
    }
  },
  performance: {
    backend: "webster-1d",
    accuracyMode: "balanced",
    executionMode: "direct",
    sampleCount: 256,
    sliceCountPerMeter: 24,
    pathCount: 1,
    modeCount: 2,
    elapsedMs: 0,
    calibrationFactor: 1,
    gridCellCount: 0,
    courantNumber: 0,
    timeStepSeconds: 0,
    hybridFrequencyScale: 1,
    hybridResponseGainDb: 0,
    hybridPressureEnergy: 0,
    meshNodeCount: 0,
    meshElementCount: 0,
    meshVolumeMeters3: 0,
    femFrequencyScale: 1,
    femResponseGainDb: 0,
    femStructuralDamping: 0,
    femMaterialFrequencyHz: 0,
    calibrationTargetHz: 0,
    calibrationErrorCents: 0
  },
  warnings: [],
  assumptions: []
};

describe("sustained airflow audio", () => {
  it("creates sustained partials with editable attack and release envelopes", () => {
    const design = createStraightHornDesign();

    const plan = createSustainedAirflowPlan(result, design, "em-main");

    expect(plan.partials).toHaveLength(2);
    expect(plan.attackEnvelope.at(-1)?.value).toBe(1);
    expect(plan.releaseEnvelope.at(-1)?.value).toBe(0);
    expect(plan.partials.every((partial) => Number.isFinite(partial.frequencyHz) && Number.isFinite(partial.gain))).toBe(true);
  });

  it("starts and releases held airflow voices", () => {
    const design = createStraightHornDesign();
    const plan = createSustainedAirflowPlan(result, design, "em-main");
    const fakeContext = new FakeAudioContext();
    const engine = new AirflowAudioEngine(() => fakeContext);

    engine.start("em-main", plan);

    expect(fakeContext.createdOscillators).toHaveLength(plan.partials.length);
    expect(engine.isActive("em-main")).toBe(true);

    engine.release("em-main");

    expect(engine.isActive("em-main")).toBe(false);
    expect(fakeContext.stoppedOscillators).toHaveLength(plan.partials.length);
  });

  it("retunes a playing voice in place when the plan changes", () => {
    const design = createStraightHornDesign();
    const plan = createSustainedAirflowPlan(result, design, "em-main");
    const fakeContext = new FakeAudioContext();
    const engine = new AirflowAudioEngine(() => fakeContext);

    engine.start("em-main", plan);
    const initialOscillators = fakeContext.createdOscillators.length;

    // Retune the first partial and add a brand-new one.
    const retuned = {
      ...plan,
      partials: [
        { frequencyHz: 220, gain: plan.partials[0].gain },
        { frequencyHz: plan.partials[1].frequencyHz, gain: plan.partials[1].gain },
        { frequencyHz: 660, gain: 0.1 }
      ]
    };
    engine.update("em-main", retuned);

    expect(engine.isActive("em-main")).toBe(true);
    expect(fakeContext.stoppedOscillators).toHaveLength(0); // no rebuild
    expect(fakeContext.createdOscillators).toHaveLength(initialOscillators + 1);
    const firstOscillator = fakeContext.createdOscillators[0];
    expect(firstOscillator.frequency.events.some((event) => event.startsWith("linear:220"))).toBe(true);

    engine.release("em-main");
    expect(engine.isActive("em-main")).toBe(false);
  });
});

class FakeAudioParam {
  value = 0;
  events: string[] = [];

  setValueAtTime(value: number, time: number) {
    this.value = value;
    this.events.push(`set:${value}:${time}`);
  }

  linearRampToValueAtTime(value: number, time: number) {
    this.value = value;
    this.events.push(`linear:${value}:${time}`);
  }

  exponentialRampToValueAtTime(value: number, time: number) {
    this.value = value;
    this.events.push(`exponential:${value}:${time}`);
  }

  cancelScheduledValues(time: number) {
    this.events.push(`cancel:${time}`);
  }
}

class FakeGainNode {
  gain = new FakeAudioParam();

  connect() {
    return undefined;
  }
}

class FakeOscillatorNode {
  type = "sine";
  frequency = new FakeAudioParam();

  constructor(private readonly context: FakeAudioContext) {}

  connect() {
    return undefined;
  }

  start() {
    return undefined;
  }

  stop() {
    this.context.stoppedOscillators.push(this);
  }
}

class FakeAudioContext {
  currentTime = 10;
  destination = {};
  createdOscillators: FakeOscillatorNode[] = [];
  stoppedOscillators: FakeOscillatorNode[] = [];

  createGain() {
    return new FakeGainNode();
  }

  createOscillator() {
    const oscillator = new FakeOscillatorNode(this);
    this.createdOscillators.push(oscillator);
    return oscillator;
  }
}

class FakePeriodicOscillatorNode extends FakeOscillatorNode {
  detune = new FakeAudioParam();
  waves: unknown[] = [];

  setPeriodicWave(wave: unknown) {
    this.waves.push(wave);
  }
}

class FakePeriodicAudioContext extends FakeAudioContext {
  createdWaves: Array<{ real: Float32Array; imag: Float32Array }> = [];

  createOscillator() {
    const oscillator = new FakePeriodicOscillatorNode(this);
    this.createdOscillators.push(oscillator);
    return oscillator;
  }

  createPeriodicWave(real: Float32Array, imag: Float32Array) {
    const wave = { real, imag };
    this.createdWaves.push(wave);
    return wave;
  }
}

describe("phase-locked harmonic voice", () => {
  function harmonicPlan() {
    const design = createStraightHornDesign();
    design.embouchure = { enabled: true, partialIndex: 0 };
    return createSustainedAirflowPlan(result, design, "em-main");
  }

  it("renders a locked note as ONE PeriodicWave oscillator with a pitch scoop", () => {
    const plan = harmonicPlan();
    expect(plan.harmonic).toBeDefined();
    expect(plan.harmonic!.partialCount).toBe(plan.partials.length);

    const fakeContext = new FakePeriodicAudioContext();
    const engine = new AirflowAudioEngine(() => fakeContext);
    engine.start("em-main", plan);

    // One oscillator for the whole harmonic series, not one per partial.
    expect(fakeContext.createdOscillators).toHaveLength(1);
    const oscillator = fakeContext.createdOscillators[0] as FakePeriodicOscillatorNode;
    expect(oscillator.waves).toHaveLength(1);
    // Sine coefficients carry the harmonic amplitudes (index 0 is DC).
    expect(Array.from(fakeContext.createdWaves[0].imag.slice(1))).toEqual(plan.harmonic!.amplitudes.map((a) => Math.fround(a)));
    // Lip transient: starts slightly flat, scoops up to pitch.
    const fundamental = plan.harmonic!.fundamentalHz;
    expect(oscillator.frequency.events[0]).toContain(`set:${fundamental * 0.975}`);
    expect(oscillator.frequency.events.some((event) => event.startsWith(`exponential:${fundamental}`))).toBe(true);
  });

  it("glides the locked note and swaps the wave on a mid-note valve change", () => {
    const plan = harmonicPlan();
    const fakeContext = new FakePeriodicAudioContext();
    const engine = new AirflowAudioEngine(() => fakeContext);
    engine.start("em-main", plan);

    const retuned = {
      ...plan,
      harmonic: {
        fundamentalHz: plan.harmonic!.fundamentalHz * 0.891, // valve 1: -2 semitones
        amplitudes: plan.harmonic!.amplitudes.map((amplitude) => amplitude * 0.8),
        partialCount: plan.harmonic!.partialCount
      }
    };
    engine.update("em-main", retuned);

    expect(fakeContext.createdOscillators).toHaveLength(1); // same oscillator, no rebuild
    const oscillator = fakeContext.createdOscillators[0] as FakePeriodicOscillatorNode;
    expect(oscillator.frequency.events.some((event) => event.startsWith(`linear:${retuned.harmonic.fundamentalHz}`))).toBe(true);
    expect(oscillator.waves.length).toBeGreaterThan(1); // spectrum swapped in place
  });

  it("falls back to per-partial oscillators when PeriodicWave is unavailable", () => {
    const plan = harmonicPlan();
    const fakeContext = new FakeAudioContext();
    const engine = new AirflowAudioEngine(() => fakeContext);
    engine.start("em-main", plan);

    expect(fakeContext.createdOscillators).toHaveLength(plan.partials.length);
  });
});
