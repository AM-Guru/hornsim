import { createStraightHornDesign } from "../model/factory";
import type { SimulationResult } from "../physics/solver";
import { deriveHornVoice } from "./brass";

const baseResult = {
  modes: [
    { index: 1, frequencyHz: 110, relativeStrength: 1, qualityFactor: 14 },
    { index: 2, frequencyHz: 330, relativeStrength: 0.5, qualityFactor: 10 },
    { index: 3, frequencyHz: 550, relativeStrength: 0.25, qualityFactor: 8 }
  ]
} as unknown as SimulationResult;

describe("horn voice", () => {
  it("builds partials from the solved modes", () => {
    const voice = deriveHornVoice(baseResult, createStraightHornDesign(), 1);

    expect(voice.partials.map((partial) => Math.round(partial.frequencyHz))).toEqual([110, 330, 550]);
    expect(voice.partials.every((partial) => partial.gain > 0 && partial.gain <= 0.42)).toBe(true);
  });

  it("gets brighter and louder when driven harder", () => {
    const soft = deriveHornVoice(baseResult, createStraightHornDesign(), 0.4);
    const loud = deriveHornVoice(baseResult, createStraightHornDesign(), 3);

    expect(loud.brightness).toBeGreaterThan(soft.brightness);
    expect(loud.cutoffHz).toBeGreaterThan(soft.cutoffHz);
    expect(loud.masterGain).toBeGreaterThanOrEqual(soft.masterGain);
  });

  it("rings longer for high-Q (metallic) modes than heavily damped ones", () => {
    const damped = {
      modes: [{ index: 1, frequencyHz: 110, relativeStrength: 1, qualityFactor: 2 }]
    } as unknown as SimulationResult;
    const metallic = {
      modes: [{ index: 1, frequencyHz: 110, relativeStrength: 1, qualityFactor: 20 }]
    } as unknown as SimulationResult;

    const dampedVoice = deriveHornVoice(damped, createStraightHornDesign(), 1);
    const metallicVoice = deriveHornVoice(metallic, createStraightHornDesign(), 1);

    expect(metallicVoice.partials[0].decaySeconds).toBeGreaterThan(dampedVoice.partials[0].decaySeconds);
  });

  it("is duller and shorter for a lossy material than a stiff one", () => {
    const brass = createStraightHornDesign();
    const rubber = createStraightHornDesign();
    rubber.segments[0].materialId = "silicone-rubber";

    const brassVoice = deriveHornVoice(baseResult, brass, 1);
    const rubberVoice = deriveHornVoice(baseResult, rubber, 1);

    expect(rubberVoice.brightness).toBeLessThan(brassVoice.brightness);
    expect(rubberVoice.partials[0].decaySeconds).toBeLessThan(brassVoice.partials[0].decaySeconds);
  });

  it("adds chopper partials at the rotor pass frequency for a siren", () => {
    const design = createStraightHornDesign();
    design.timeline.sirenRotors = [
      { id: "rotor", label: "Chopper", segmentId: "seg-main", enabled: true, ports: 10, blades: 10, rpm: 3000, keyBinding: "R", pressed: false, accelerationMs: 100, stopMs: 100, motionCurve: "linear" }
    ];

    const voice = deriveHornVoice(baseResult, design, 1);
    // ports 10 x 3000 rpm / 60 = 500 Hz fundamental plus harmonics.
    expect(voice.partials.some((partial) => Math.abs(partial.frequencyHz - 500) < 1)).toBe(true);
    expect(voice.partials.some((partial) => Math.abs(partial.frequencyHz - 1000) < 1)).toBe(true);
  });

  it("applies the scene: Doppler shifts partials and distance lowers level", () => {
    const near = createStraightHornDesign();
    near.scene = { listenerDistanceMeters: 5, listenerAzimuthDeg: 0, windSpeedMS: 0, windGustiness: 0.3, sourceVelocityMS: 0, groundReflection: false };
    const approachingFar = createStraightHornDesign();
    approachingFar.scene = { listenerDistanceMeters: 120, listenerAzimuthDeg: 0, windSpeedMS: 0, windGustiness: 0.3, sourceVelocityMS: 40, groundReflection: false };

    const nearVoice = deriveHornVoice(baseResult, near, 1);
    const farVoice = deriveHornVoice(baseResult, approachingFar, 1);

    // Approaching source raises the voiced fundamental above the modeled 110 Hz.
    expect(farVoice.partials[0].frequencyHz).toBeGreaterThan(nearVoice.partials[0].frequencyHz);
    // Far mic is quieter than near mic.
    expect(farVoice.masterGain).toBeLessThan(nearVoice.masterGain);
  });

  it("returns a safe empty voice when there are no modes", () => {
    const voice = deriveHornVoice({ modes: [] } as unknown as SimulationResult, createStraightHornDesign(), 1);
    expect(voice.partials).toHaveLength(0);
    expect(Number.isFinite(voice.masterGain)).toBe(true);
  });
});

describe("embouchure (partial lock)", () => {
  it("plays a harmonic series on the selected resonance instead of ringing every mode", () => {
    const design = createStraightHornDesign();
    design.embouchure = { enabled: true, partialIndex: 1 };

    const voice = deriveHornVoice(baseResult, design, 1);

    // Locked on the 2nd mode (330 Hz): every partial is a harmonic of it.
    expect(voice.partials.length).toBeGreaterThan(2);
    for (const partial of voice.partials) {
      const ratio = partial.frequencyHz / 330;
      expect(Math.abs(ratio - Math.round(ratio))).toBeLessThan(0.01);
    }
  });

  it("moves the played note when the partial index changes", () => {
    const design = createStraightHornDesign();
    design.embouchure = { enabled: true, partialIndex: 0 };
    const low = deriveHornVoice(baseResult, design, 1);
    design.embouchure = { enabled: true, partialIndex: 2 };
    const high = deriveHornVoice(baseResult, design, 1);

    expect(low.partials[0].frequencyHz).toBeCloseTo(110);
    expect(high.partials[0].frequencyHz).toBeCloseTo(550);
  });
});

describe("embouchure timbre", () => {
  it("shapes the harmonic series with the bell's radiation formant, not a flat rolloff", () => {
    // A high trumpet note: fundamental approaching the bell corner, so the
    // radiated spectrum peaks on an upper harmonic, not the fundamental.
    const design = createStraightHornDesign();
    design.segments[0].outletRadiusMeters = 0.06;
    design.embouchure = { enabled: true, partialIndex: 0 };
    const result = {
      modes: [{ index: 1, frequencyHz: 587, relativeStrength: 1, qualityFactor: 18 }],
      gasProperties: { speedOfSoundMS: 343 }
    } as unknown as SimulationResult;

    const voice = deriveHornVoice(result, design, 1.2);
    const gains = voice.partials.map((partial) => partial.gain);
    // The bell formant lifts h2 to within ~2 dB of the fundamental (a flat
    // 1/h rolloff would leave it 4+ dB down) and drops the harmonics far
    // above the corner steeply.
    expect(gains[1]).toBeGreaterThan(gains[0] * 0.8);
    expect(gains[5]).toBeLessThan(gains[1] * 0.35);

    // A low note keeps a strong fundamental (the measured Bb3 control is
    // nearly flat across h1-h7): the taper below the bell corner must not
    // starve it the way a fixed steep power law does.
    const lowResult = {
      modes: [{ index: 1, frequencyHz: 233, relativeStrength: 1, qualityFactor: 18 }],
      gasProperties: { speedOfSoundMS: 343 }
    } as unknown as SimulationResult;
    const lowVoice = deriveHornVoice(lowResult, design, 1.2);
    const lowGains = lowVoice.partials.map((partial) => partial.gain);
    const fundamentalDb = 20 * Math.log10(lowGains[0] / Math.max(...lowGains));
    expect(fundamentalDb).toBeGreaterThan(-16);

    // A locked player is phase-coherent (tiny detune) and breathes (vibrato).
    expect(voice.detuneSpreadCents).toBeLessThan(2);
    expect(voice.vibratoRateHz).toBeGreaterThan(0);
    expect(voice.vibratoDepthCents).toBeGreaterThan(0);
  });

  it("keeps multi-bell horns detuned like separate resonators", () => {
    const voice = deriveHornVoice(baseResult, createStraightHornDesign(), 1);
    expect(voice.detuneSpreadCents).toBeGreaterThanOrEqual(4);
    expect(voice.vibratoRateHz).toBe(0);
  });
});
