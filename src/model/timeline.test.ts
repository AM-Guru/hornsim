import { createStraightHornDesign } from "./factory";
import type { TimelineTrack } from "./types";
import { createDefaultTimeline, evaluateControlCurve, evaluateKeyframes, evaluateTimeline } from "./timeline";

describe("timeline model", () => {
  it("evaluates control curves deterministically", () => {
    expect(evaluateControlCurve("linear", 0.5)).toBeCloseTo(0.5);
    expect(evaluateControlCurve("ease-in", 0.5)).toBeCloseTo(0.25);
    expect(evaluateControlCurve("ease-out", 0.5)).toBeCloseTo(0.75);
    expect(evaluateControlCurve("quick-start", 0.5)).toBeGreaterThan(0.5);
    expect(evaluateControlCurve("soft-stop", 0.5)).toBeLessThan(0.5);
  });

  it("interpolates keyframes by time and clamps beyond the lane range", () => {
    const keyframes = [
      { id: "kf-a", timeSeconds: 0, value: 0, curve: "linear" as const },
      { id: "kf-b", timeSeconds: 10, value: 1, curve: "ease-in" as const }
    ];

    expect(evaluateKeyframes(keyframes, -1)).toBe(0);
    expect(evaluateKeyframes(keyframes, 5)).toBeCloseTo(0.25);
    expect(evaluateKeyframes(keyframes, 12)).toBe(1);
  });

  it("evaluates emitter, valve, siren, and doppler timeline targets", () => {
    const design = createStraightHornDesign();
    design.timeline = createDefaultTimeline(design);
    design.valves = [
      {
        id: "valve-1",
        label: "Valve 1",
        segmentId: "seg-main",
        openFraction: 0,
        travelMeters: 0.01,
        transitionMs: 80,
        keyBinding: "1",
        areaCurve: "linear",
        pressed: false
      }
    ];
    design.timeline.currentTimeSeconds = 1;
    design.timeline.doppler = {
      enabled: true,
      referenceFrequencyHz: 1000,
      sourceVelocityMS: 0,
      observerVelocityMS: 0
    };
    design.timeline.sirenRotors = [
      {
        id: "rotor-main",
        label: "Main rotor",
        segmentId: "seg-main",
        enabled: true,
        ports: 8,
        blades: 8,
        rpm: 1200,
        keyBinding: "R",
        pressed: false,
        accelerationMs: 500,
        stopMs: 400,
        motionCurve: "ease-in-out"
      }
    ];
    design.timeline.tracks = [
      makeTrack("track-emitter", "emitter-pressure", "em-main", 0, 2),
      makeTrack("track-valve", "valve-open", "valve-1", 0, 0.75),
      makeTrack("track-rotor", "siren-rpm", "rotor-main", 1200, 3600),
      makeTrack("track-doppler", "doppler-source-velocity", "doppler", 0, 34)
    ];

    const evaluation = evaluateTimeline(design, 1);

    expect(evaluation.trackValues["track-emitter"]).toBeCloseTo(2);
    expect(evaluation.emitterPressureScales["em-main"]).toBeCloseTo(2);
    expect(evaluation.valveOpenFractions["valve-1"]).toBeCloseTo(0.75);
    expect(evaluation.sirenRotorFrequenciesHz["rotor-main"]).toBeCloseTo(480);
    expect(evaluation.doppler.shiftedFrequencyHz).toBeGreaterThan(1000);
    expect(evaluation.doppler.ratio).toBeGreaterThan(1);
  });
});

function makeTrack(
  id: string,
  targetType: TimelineTrack["targetType"],
  targetId: string,
  startValue: number,
  endValue: number
): TimelineTrack {
  return {
    id,
    label: id,
    enabled: true,
    targetType,
    targetId,
    keyframes: [
      { id: `${id}-a`, timeSeconds: 0, value: startValue, curve: "linear" },
      { id: `${id}-b`, timeSeconds: 1, value: endValue, curve: "linear" }
    ]
  };
}
