import { describe, expect, it } from "vitest";
import { presetDesigns } from "../presets/presets";
import { applySignalPattern, signalPatterns, signalPatternsFor } from "./signalPatterns";
import { rms } from "../physics/engine/analysis";
import { renderDesign } from "../physics/engine/render";
import { voicePresetPhysically } from "../presets/voicing";
import { evaluateTimeline } from "./timeline";

const preset = (id: string) => structuredClone(presetDesigns.find((candidate) => candidate.id === id)!);

describe("signal patterns", () => {
  it("offers siren patterns only to designs with a rotor", () => {
    expect(signalPatternsFor(preset("preset-nathan-k5la")).map((pattern) => pattern.id)).not.toContain("siren-attack");
    expect(signalPatternsFor(preset("preset-federal-thunderbolt")).map((pattern) => pattern.id)).toEqual(signalPatterns.map((pattern) => pattern.id));
    expect(applySignalPattern(preset("preset-nathan-k5la"), "siren-alert")).toBeNull();
  });

  it("keys the grade-crossing sequence long, long, short, long", () => {
    const design = preset("preset-nathan-k5la");
    const patch = applySignalPattern(design, "grade-crossing")!;
    design.timeline = { ...design.timeline, ...patch };
    const emitterId = design.emitters[0].id;
    const level = (time: number) => evaluateTimeline(design, time).emitterPressureScales[emitterId];
    expect(patch.durationSeconds).toBe(16);
    // Sounding in each blast, silent in each gap.
    for (const time of [1.5, 5.5, 8.5, 12]) expect(level(time)).toBeCloseTo(1, 5);
    for (const time of [3.5, 7.5, 9.5, 15.9]) expect(level(time)).toBeCloseTo(0, 5);
  });

  it("keeps valve tracks and replaces pressure tracks", () => {
    const design = preset("preset-trumpet");
    const valveTracks = design.timeline.tracks.filter((track) => track.targetType === "valve-open").length;
    const patch = applySignalPattern(design, "two-short")!;
    expect(patch.tracks.filter((track) => track.targetType === "valve-open")).toHaveLength(valveTracks);
    expect(patch.tracks.filter((track) => track.targetType === "emitter-pressure")).toHaveLength(design.emitters.length);
    for (const track of patch.tracks) {
      const times = track.keyframes.map((frame) => frame.timeSeconds);
      expect([...times].sort((a, b) => a - b)).toEqual(times);
    }
  });

  it("wavers the rotor for an attack warning and holds it for an alert", () => {
    const design = preset("preset-federal-thunderbolt");
    const full = design.timeline.sirenRotors[0].rpm;
    const interrupts = Math.max(design.timeline.sirenRotors[0].ports, design.timeline.sirenRotors[0].blades);
    const rotorId = design.timeline.sirenRotors[0].id;
    const tone = (time: number) => evaluateTimeline(design, time).sirenRotorFrequenciesHz[rotorId];

    design.timeline = { ...design.timeline, ...applySignalPattern(design, "siren-alert")! };
    expect(design.timeline.tracks.filter((track) => track.targetType === "siren-rpm")).toHaveLength(design.timeline.sirenRotors.length);
    expect(tone(10)).toBeCloseTo((full / 60) * interrupts, 0);
    expect(tone(20)).toBeCloseTo(tone(10), 3);
    expect(tone(36)).toBeCloseTo(0, 3);

    design.timeline = { ...design.timeline, ...applySignalPattern(design, "siren-attack")! };
    const peaks = [6, 14, 22, 30].map(tone);
    const dips = [10, 18, 26].map(tone);
    for (const peak of peaks) expect(peak).toBeCloseTo((full / 60) * interrupts, 0);
    for (const dip of dips) expect(dip / peaks[0]).toBeCloseTo(0.62, 2);
  });

  it("is performed by the physical render: sound in the blasts, quiet between them", () => {
    const design = structuredClone(voicePresetPhysically(presetDesigns.find((candidate) => candidate.id === "preset-leslie-a200")!));
    design.timeline = { ...design.timeline, ...applySignalPattern(design, "two-short")! };
    const { pcm, sampleRate, followedTimeline } = renderDesign(design, { tailSeconds: 0.2 });
    expect(followedTimeline).toBe(true);
    expect(pcm.length).toBe(Math.round(3.2 * sampleRate));
    const level = (from: number, to: number) => rms(pcm, Math.round(from * sampleRate), Math.round(to * sampleRate));
    const first = level(0.4, 0.7);
    const second = level(1.8, 2.1);
    expect(first).toBeGreaterThan(0.01);
    expect(second).toBeGreaterThan(0.01);
    // Between the blasts and after the last one the horn has rung out.
    expect(level(1.15, 1.35)).toBeLessThan(first * 0.1);
    expect(level(2.7, 3.0)).toBeLessThan(second * 0.1);
  }, 60_000);
});
