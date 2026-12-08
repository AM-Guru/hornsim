import { describe, expect, it } from "vitest";
import { createStraightHornDesign } from "../../model/factory";
import { createSoundGenerator, resolveGenerators } from "../../model/generators";
import type { AcousticDesign, SoundGenerator } from "../../model/types";
import { presetDesigns } from "../../presets/presets";
import { voicePresetPhysically } from "../../presets/voicing";
import { deriveGasProperties } from "../gases";
import { analyzeSpectrum, centsBetween, frequencyToNote, noteToFrequency } from "./analysis";
import { buildBoreTree, evaluateBore, findImpedanceExtrema } from "./boreNetwork";
import { compileDesign } from "./compile";
import { fftInPlace, realImpulseFromHalfSpectrum } from "./fft";
import { compileBoreKernel } from "./impulse";
import { analyzeInstrument, renderBlast, renderDesign } from "./render";
import { radiationImpedanceNormalized } from "./special";
import { tuneGeneratorToFrequency } from "./tuning";

function pipe(lengthMeters: number, radiusMeters: number, generator: SoundGenerator, stopped = false): AcousticDesign {
  const design = createStraightHornDesign();
  design.segments[0] = { ...design.segments[0], lengthMeters, inletRadiusMeters: radiusMeters, outletRadiusMeters: radiusMeters };
  if (stopped) design.nodes = design.nodes.map((node) => (node.id === "node-out" ? { ...node, role: "cap" } : node));
  design.generators = [generator];
  return design;
}

function sounding(design: AcousticDesign, seconds = 0.8) {
  const compiled = compileDesign(design);
  const analysis = analyzeInstrument(compiled.instrument, { seconds });
  return { compiled, analysis, voice: analysis.voices[0], report: compiled.reports[0] };
}

function jet(pressurePa: number, cutUpMeters: number, autoVoice = false): SoundGenerator {
  return { ...createSoundGenerator("air-jet", "seg-main"), supplyPressurePa: pressurePa, jet: { flueHeightMeters: 0.001, mouthWidthMeters: 0.012, cutUpMeters, autoVoice } };
}

describe("numerical kernels", () => {
  it("round-trips a real impulse through the FFT", () => {
    const n = 64;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    re[3] = 1;
    re[10] = -0.5;
    fftInPlace(re, im);
    const impulse = realImpulseFromHalfSpectrum(re.slice(0, n / 2 + 1), im.slice(0, n / 2 + 1), n);
    expect(impulse[3]).toBeCloseTo(1, 6);
    expect(impulse[10]).toBeCloseTo(-0.5, 6);
    expect(Math.abs(impulse[20])).toBeLessThan(1e-6);
  });

  it("radiation resistance grows as ka squared at low frequency and saturates at one", () => {
    const low = radiationImpedanceNormalized(0.1, 0);
    const lower = radiationImpedanceNormalized(0.05, 0);
    expect(low.re / lower.re).toBeGreaterThan(3.5);
    expect(low.re / lower.re).toBeLessThan(4.5);
    expect(radiationImpedanceNormalized(12, 1).re).toBeGreaterThan(0.9);
  });

  it("converts between notes and frequencies", () => {
    expect(noteToFrequency("A4")).toBeCloseTo(440, 6);
    expect(frequencyToNote(311.13)?.name).toBe("D#4");
    expect(centsBetween(880, 440)).toBeCloseTo(1200, 6);
  });
});

describe("bore network", () => {
  const design = pipe(0.5, 0.0075, createSoundGenerator("cane-reed", "seg-main"));
  const gas = deriveGasProperties(design.gas);
  const tree = buildBoreTree(design, "seg-main")!;

  it("gives a closed-open cylinder odd quarter-wave impedance peaks", () => {
    const frequencies = Float64Array.from({ length: 1500 }, (_, index) => 20 + index);
    const peaks = findImpedanceExtrema(evaluateBore(tree, gas, frequencies, {}), "peaks");
    const quarterWave = gas.speedOfSoundMS / (4 * (0.5 + 0.61 * 0.0075));
    expect(peaks[0].frequencyHz).toBeGreaterThan(quarterWave * 0.96);
    expect(peaks[0].frequencyHz).toBeLessThan(quarterWave * 1.04);
    expect(peaks[1].frequencyHz / peaks[0].frequencyHz).toBeGreaterThan(2.85);
    expect(peaks[1].frequencyHz / peaks[0].frequencyHz).toBeLessThan(3.15);
  });

  it("compiles to a passive, compact reflection function", () => {
    const kernel = compileBoreKernel(tree, gas, { sampleRate: 44100, offAxisRadians: 0 });
    const reflection = kernel.compiled.reflection;
    const dcGain = reflection.reduce((sum, value) => sum + value, 0);
    expect(reflection.length).toBeLessThan(kernel.fftSize);
    // An open pipe reflects low frequencies inverted and almost completely.
    expect(dcGain).toBeLessThan(-0.7);
    expect(dcGain).toBeGreaterThan(-1.001);
  });
});

describe("self-oscillating generators", () => {
  it("cane reed sounds just below the first resonance of its pipe", () => {
    const { voice, report } = sounding(pipe(0.5, 0.0075, createSoundGenerator("cane-reed", "seg-main")));
    expect(voice.clarity).toBeGreaterThan(0.9);
    expect(Math.abs(centsBetween(voice.soundingFrequencyHz, report.resonances[0].frequencyHz))).toBeLessThan(80);
  });

  it("warmer gas raises the pitch roughly by the square root of absolute temperature", () => {
    const cold = pipe(0.5, 0.0075, createSoundGenerator("cane-reed", "seg-main"));
    const hot = structuredClone(cold);
    hot.gas.temperatureCelsius = 100;
    const ratio = sounding(hot).voice.soundingFrequencyHz / sounding(cold).voice.soundingFrequencyHz;
    expect(ratio).toBeGreaterThan(1.09);
    // Humid air also gets lighter as it warms, so a little more than sqrt(T).
    expect(ratio).toBeLessThan(1.25);
  });

  it("an auto-voiced flue pipe speaks its half-wave fundamental", () => {
    const { voice } = sounding(pipe(0.5, 0.0075, jet(400, 0.005, true)));
    expect(voice.clarity).toBeGreaterThan(0.9);
    expect(voice.soundingFrequencyHz).toBeGreaterThan(310);
    expect(voice.soundingFrequencyHz).toBeLessThan(350);
  });

  it("a flue pipe overblows to the octave when blown harder", () => {
    const soft = sounding(pipe(0.5, 0.0075, jet(200, 0.005))).voice.soundingFrequencyHz;
    const hard = sounding(pipe(0.5, 0.0075, jet(800, 0.005))).voice.soundingFrequencyHz;
    expect(hard / soft).toBeGreaterThan(1.9);
    expect(hard / soft).toBeLessThan(2.1);
  });

  it("stopping the pipe drops it about an octave", () => {
    const flue = { ...jet(500, 0.008, true), jet: { flueHeightMeters: 0.0008, mouthWidthMeters: 0.03, cutUpMeters: 0.008, autoVoice: true } };
    const open = sounding(pipe(0.5, 0.02, flue)).voice.soundingFrequencyHz;
    const stopped = sounding(pipe(0.5, 0.02, flue, true)).voice.soundingFrequencyHz;
    expect(open / stopped).toBeGreaterThan(1.8);
    expect(open / stopped).toBeLessThan(2.2);
  });

  it("opening a tone hole raises a reed pipe's pitch", () => {
    const closed = pipe(0.5, 0.0075, createSoundGenerator("cane-reed", "seg-main"));
    closed.segments[0].toneHoles = [{ id: "hole-1", label: "Hole 1", positionMeters: 0.35, radiusMeters: 0.005, chimneyMeters: 0.003, open: false, keyBinding: "1", pressed: false }];
    const opened = structuredClone(closed);
    opened.segments[0].toneHoles![0].pressed = true;
    expect(sounding(opened).voice.soundingFrequencyHz).toBeGreaterThan(sounding(closed).voice.soundingFrequencyHz * 1.15);
  });

  it("brass lips lock to the resonance the embouchure selects, and a valve lowers it", () => {
    const trumpet = structuredClone(presetDesigns.find((preset) => preset.id === "preset-trumpet")!);
    trumpet.embouchure = { enabled: true, partialIndex: 1 };
    const second = sounding(trumpet);
    expect(Math.abs(centsBetween(second.voice.soundingFrequencyHz, second.report.resonances[1].frequencyHz))).toBeLessThan(110);
    trumpet.embouchure = { enabled: true, partialIndex: 2 };
    const third = sounding(trumpet);
    expect(third.voice.soundingFrequencyHz / second.voice.soundingFrequencyHz).toBeGreaterThan(1.4);
    expect(third.voice.soundingFrequencyHz / second.voice.soundingFrequencyHz).toBeLessThan(1.6);
    trumpet.valves[0] = { ...trumpet.valves[0], openFraction: 1, pressed: true };
    const valved = sounding(trumpet);
    expect(valved.voice.soundingFrequencyHz).toBeLessThan(third.voice.soundingFrequencyHz * 0.93);
  });

  it("deterministically repeats a render", () => {
    const design = pipe(0.5, 0.0075, createSoundGenerator("cane-reed", "seg-main"));
    const first = renderBlast(compileDesign(design).instrument, { seconds: 0.2 });
    const second = renderBlast(compileDesign(design).instrument, { seconds: 0.2 });
    expect(Array.from(first.slice(4000, 4040))).toEqual(Array.from(second.slice(4000, 4040)));
  });
});

describe("horns, sirens and alert tones", () => {
  it("diaphragm bells cut by the tuner sound a five-chime's documented chord", () => {
    const horn = voicePresetPhysically(presetDesigns.find((preset) => preset.id === "preset-nathan-k5la")!);
    const estimates = horn.presetMetadata!.frequencyEstimates;
    const analysis = analyzeInstrument(compileDesign(horn).instrument, { seconds: 0.8 });
    expect(analysis.voices).toHaveLength(5);
    analysis.voices.forEach((voice, index) => {
      expect(voice.clarity).toBeGreaterThan(0.9);
      expect(Math.abs(centsBetween(voice.soundingFrequencyHz, estimates[index].frequencyHz))).toBeLessThan(40);
    });
    // A locomotive horn is loud: well over 110 dB at one metre.
    expect(analysis.splDb).toBeGreaterThan(110);
  });

  it("a longer bell sounds lower", () => {
    const short = voicePresetPhysically(presetDesigns.find((preset) => preset.id === "preset-leslie-a200")!);
    const long = structuredClone(short);
    const bell = long.segments.find((segment) => segment.id === long.generators![0].segmentId)!;
    bell.lengthMeters *= 1.3;
    expect(sounding(long).voice.soundingFrequencyHz).toBeLessThan(sounding(short).voice.soundingFrequencyHz * 0.95);
  });

  it("tunes an air column to a requested note", () => {
    const horn = voicePresetPhysically(presetDesigns.find((preset) => preset.id === "preset-leslie-a200")!);
    const tuned = tuneGeneratorToFrequency(horn, horn.generators![0].id, noteToFrequency("D3"))!;
    expect(Math.abs(tuned.cents)).toBeLessThan(5);
    expect(Math.abs(centsBetween(sounding(tuned.design).voice.soundingFrequencyHz, noteToFrequency("D3")))).toBeLessThan(40);
  });

  it("a siren's pitch is ports times revolutions per second", () => {
    const siren = voicePresetPhysically(presetDesigns.find((preset) => preset.id === "preset-air-raid-siren")!);
    const rotor = siren.timeline.sirenRotors.find((candidate) => candidate.enabled)!;
    const expected = (rotor.rpm / 60) * Math.max(rotor.ports, rotor.blades, 1);
    const { voice } = sounding(siren);
    expect(Math.abs(centsBetween(voice.soundingFrequencyHz, expected))).toBeLessThan(15);
  });

  it("the emergency alert preset emits both attention tones", () => {
    const alert = presetDesigns.find((preset) => preset.id === "preset-eas-attention")!;
    const pcm = renderBlast(compileDesign(alert).instrument, { seconds: 0.8 });
    const spectrum = analyzeSpectrum(pcm.subarray(8000), 44100, 16384, 6);
    const strongest = spectrum.peaks.slice(0, 2).map((peak) => peak.frequencyHz).sort((a, b) => a - b);
    expect(Math.abs(strongest[0] - 853)).toBeLessThan(6);
    expect(Math.abs(strongest[1] - 960)).toBeLessThan(6);
  });

  it("a klaxon rasps at teeth times motor speed", () => {
    const klaxon = presetDesigns.find((preset) => preset.id === "preset-klaxon")!;
    const params = klaxon.generators![0].klaxon!;
    const pcm = renderBlast(compileDesign(klaxon).instrument, { seconds: 1.4 });
    const spectrum = analyzeSpectrum(pcm.subarray(pcm.length - 20000), 44100, 16384, 12);
    const tone = (params.rpm / 60) * params.teeth;
    expect(spectrum.peaks.some((peak) => Math.abs(peak.frequencyHz / tone - Math.round(peak.frequencyHz / tone)) < 0.03)).toBe(true);
  });
});

describe("materials and structure", () => {
  it("a thin soft wall damps the air column and adds low wall modes", () => {
    const rigid = pipe(0.5, 0.03, createSoundGenerator("cane-reed", "seg-main"));
    rigid.segments[0].wallThicknessMeters = 0.004;
    const soft = structuredClone(rigid);
    soft.materials = [...soft.materials, { id: "soft", name: "Soft rubber", category: "rubber", densityKgM3: 1100, youngsModulusPa: 5e6, poissonRatio: 0.48, dampingLossFactor: 0.2, thermalConductivityWmK: 0.2 }];
    soft.segments[0] = { ...soft.segments[0], materialId: "soft", wallThicknessMeters: 0.0008 };
    const rigidReport = compileDesign(rigid).reports[0];
    const softReport = compileDesign(soft).reports[0];
    expect(softReport.resonances[0].magnitude).toBeLessThan(rigidReport.resonances[0].magnitude * 0.9);
    expect(softReport.wallModesHz[0]).toBeLessThan(rigidReport.wallModesHz[0]);
  });
});

describe("design rendering", () => {
  it("renders a bounded, audible blast that rings out after release", () => {
    const design = pipe(0.5, 0.0075, createSoundGenerator("cane-reed", "seg-main"));
    design.timeline.tracks = [];
    const render = renderDesign(design, { seconds: 1, tailSeconds: 0.4 });
    expect(render.followedTimeline).toBe(false);
    expect(render.pcm).toHaveLength(44100);
    let peak = 0;
    for (const sample of render.pcm) {
      expect(Number.isFinite(sample)).toBe(true);
      peak = Math.max(peak, Math.abs(sample));
    }
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThanOrEqual(1);
    const tail = render.pcm.subarray(render.pcm.length - 2000);
    expect(Math.max(...tail.map(Math.abs))).toBeLessThan(peak * 0.2);
  });

  it("follows timeline pressure automation", () => {
    const design = pipe(0.5, 0.0075, createSoundGenerator("cane-reed", "seg-main", 1, "em-main"));
    design.timeline.durationSeconds = 1;
    design.timeline.tracks = [{
      id: "track-pressure", label: "Pressure", enabled: true, targetType: "emitter-pressure", targetId: "em-main",
      keyframes: [
        { id: "k1", timeSeconds: 0, value: 0, curve: "linear" },
        { id: "k2", timeSeconds: 0.5, value: 0, curve: "linear" },
        { id: "k3", timeSeconds: 0.55, value: 1, curve: "linear" }
      ]
    }];
    const render = renderDesign(design, { tailSeconds: 0.2 });
    expect(render.followedTimeline).toBe(true);
    const early = Math.max(...render.pcm.subarray(4000, 20000).map(Math.abs));
    const late = Math.max(...render.pcm.subarray(34000, 44000).map(Math.abs));
    expect(late).toBeGreaterThan(early * 5);
  });
});

describe("presets", () => {
  it("infers a fitting generator for designs saved before the physical engine", () => {
    const kinds = Object.fromEntries(presetDesigns.filter((preset) => !preset.generators).map((preset) => [preset.id, resolveGenerators(preset)[0]?.kind]));
    expect(kinds["preset-trumpet"]).toBe("lip-reed");
    expect(kinds["preset-nathan-k5la"]).toBe("diaphragm");
    expect(kinds["preset-air-raid-siren"]).toBe("siren-chopper");
    expect(kinds["preset-steam-single"]).toBe("air-jet");
  });

  it("every preset compiles and makes finite sound", () => {
    for (const preset of presetDesigns) {
      const design = voicePresetPhysically(preset);
      const compiled = compileDesign(design);
      expect(compiled.instrument.voices.length, preset.id).toBeGreaterThan(0);
      const analysis = analyzeInstrument(compiled.instrument, { seconds: 0.3 });
      expect(Number.isFinite(analysis.rmsPascals), preset.id).toBe(true);
      expect(analysis.rmsPascals, preset.id).toBeGreaterThan(0);
    }
  }, 60000);

  it("steam whistle bells sound their listed notes as stopped pipes", () => {
    const whistle = voicePresetPhysically(presetDesigns.find((preset) => preset.id === "preset-steam-chime")!);
    const estimates = whistle.presetMetadata!.frequencyEstimates;
    const analysis = analyzeInstrument(compileDesign(whistle).instrument, { seconds: 0.8 });
    analysis.voices.forEach((voice, index) => expect(Math.abs(centsBetween(voice.soundingFrequencyHz, estimates[index].frequencyHz))).toBeLessThan(50));
  });
});
