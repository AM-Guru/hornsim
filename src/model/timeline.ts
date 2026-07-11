import type { AcousticDesign, ControlCurve, DopplerSettings, Timeline, TimelineEvaluation, TimelineKeyframe } from "./types";
import { calculateDopplerShift } from "../physics/doppler";
import { deriveGasProperties } from "../physics/gases";
import { partBaseRateHz, resolveMechanicalParts } from "./mechanicalParts";

export function createDefaultTimeline(design: Pick<AcousticDesign, "emitters" | "valves">): Timeline {
  const referenceFrequencyHz = design.emitters[0]?.frequencyHz ?? 440;
  return {
    durationSeconds: 4,
    currentTimeSeconds: 0,
    loop: false,
    tracks: [
      ...design.emitters.map((emitter) => ({
        id: `track-${emitter.id}-pressure`,
        label: `${emitter.label} pressure`,
        enabled: true,
        targetType: "emitter-pressure" as const,
        targetId: emitter.id,
        keyframes: [
          { id: `kf-${emitter.id}-pressure-start`, timeSeconds: 0, value: 0, curve: "linear" as const },
          { id: `kf-${emitter.id}-pressure-attack`, timeSeconds: Math.max(0.05, emitter.accelerationMs / 1000), value: 1, curve: emitter.accelerationCurve },
          { id: `kf-${emitter.id}-pressure-hold`, timeSeconds: 3.4, value: 1, curve: "linear" as const },
          { id: `kf-${emitter.id}-pressure-stop`, timeSeconds: 4, value: 0, curve: emitter.stopCurve }
        ]
      })),
      ...design.valves.map((valve) => ({
        id: `track-${valve.id}-open`,
        label: `${valve.label} opening`,
        enabled: true,
        targetType: "valve-open" as const,
        targetId: valve.id,
        keyframes: [
          { id: `kf-${valve.id}-closed`, timeSeconds: 0, value: valve.openFraction, curve: "linear" as const },
          { id: `kf-${valve.id}-open`, timeSeconds: 1, value: valve.openFraction, curve: "linear" as const }
        ]
      }))
    ],
    sirenRotors: [],
    doppler: {
      enabled: false,
      referenceFrequencyHz,
      sourceVelocityMS: 0,
      observerVelocityMS: 0
    }
  };
}

export function evaluateTimeline(design: AcousticDesign, timeSeconds = design.timeline.currentTimeSeconds): TimelineEvaluation {
  const timeline = design.timeline ?? createDefaultTimeline(design);
  const time = resolveTimelineTime(timeline, timeSeconds);
  const trackValues: Record<string, number> = {};
  const emitterPressureScales: Record<string, number> = {};
  const emitterFlowScales: Record<string, number> = {};
  const valveOpenFractions: Record<string, number> = {};
  const rotorRpmOverrides: Record<string, number> = {};
  const partRateOverrides: Record<string, number> = {};
  const dopplerSettings: DopplerSettings = { ...timeline.doppler };

  for (const track of timeline.tracks) {
    if (!track.enabled) continue;
    const value = evaluateKeyframes(track.keyframes, time);
    trackValues[track.id] = value;
    if (track.targetType === "emitter-pressure") emitterPressureScales[track.targetId] = Math.max(0, value);
    if (track.targetType === "emitter-flow") emitterFlowScales[track.targetId] = Math.max(0, value);
    if (track.targetType === "valve-open") valveOpenFractions[track.targetId] = clamp01(value);
    if (track.targetType === "siren-rpm") rotorRpmOverrides[track.targetId] = Math.max(0, value);
    if (track.targetType === "part-rate") partRateOverrides[track.targetId] = Math.max(0, value);
    if (track.targetType === "doppler-source-velocity") dopplerSettings.sourceVelocityMS = value;
    if (track.targetType === "doppler-observer-velocity") dopplerSettings.observerVelocityMS = value;
  }

  const sirenRotorFrequenciesHz = Object.fromEntries(
    timeline.sirenRotors.map((rotor) => {
      const rpm = rotor.enabled ? (rotorRpmOverrides[rotor.id] ?? rotor.rpm) : 0;
      const interruptCount = Math.max(rotor.ports, rotor.blades, 1);
      return [rotor.id, (Math.max(0, rpm) / 60) * interruptCount];
    })
  );
  // Only parts with a configured drive rate (or a timeline override) get an
  // entry; flow-driven parts like the whistle ball derive their rate from the
  // airflow in the mechanics layer instead.
  const mechanicalPartRatesHz: Record<string, number> = {};
  for (const part of resolveMechanicalParts(design)) {
    const override = partRateOverrides[part.id];
    if (override !== undefined) {
      mechanicalPartRatesHz[part.id] = part.enabled ? Math.max(0, override) : 0;
    } else if (partBaseRateHz(part) > 0) {
      mechanicalPartRatesHz[part.id] = part.enabled ? partBaseRateHz(part) : 0;
    }
  }
  const gas = deriveGasProperties(design.gas);
  const doppler = dopplerSettings.enabled
    ? calculateDopplerShift({
        emittedFrequencyHz: dopplerSettings.referenceFrequencyHz,
        speedOfSoundMS: gas.speedOfSoundMS,
        sourceVelocityMS: dopplerSettings.sourceVelocityMS,
        observerVelocityMS: dopplerSettings.observerVelocityMS
      })
    : calculateDopplerShift({
        emittedFrequencyHz: dopplerSettings.referenceFrequencyHz,
        speedOfSoundMS: gas.speedOfSoundMS,
        sourceVelocityMS: 0,
        observerVelocityMS: 0
      });

  return {
    timeSeconds: time,
    trackValues,
    emitterPressureScales,
    emitterFlowScales,
    valveOpenFractions,
    sirenRotorFrequenciesHz,
    mechanicalPartRatesHz,
    doppler
  };
}

export function evaluateKeyframes(keyframes: TimelineKeyframe[], timeSeconds: number): number {
  const sorted = [...keyframes].sort((left, right) => left.timeSeconds - right.timeSeconds);
  if (sorted.length === 0) return 0;
  if (timeSeconds <= sorted[0].timeSeconds) return sorted[0].value;
  const last = sorted[sorted.length - 1];
  if (timeSeconds >= last.timeSeconds) return last.value;

  for (let index = 1; index < sorted.length; index += 1) {
    const left = sorted[index - 1];
    const right = sorted[index];
    if (timeSeconds > right.timeSeconds) continue;
    const span = Math.max(0.000001, right.timeSeconds - left.timeSeconds);
    const progress = evaluateControlCurve(right.curve, (timeSeconds - left.timeSeconds) / span);
    return left.value + (right.value - left.value) * progress;
  }

  return last.value;
}

export function evaluateControlCurve(curve: ControlCurve, t: number): number {
  const progress = clamp01(t);
  if (curve === "ease-in") return progress * progress;
  if (curve === "ease-out") return 1 - (1 - progress) * (1 - progress);
  if (curve === "ease-in-out") {
    return progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
  }
  if (curve === "quick-start") return Math.sqrt(progress);
  if (curve === "soft-stop") return progress * progress * progress;
  return progress;
}

function resolveTimelineTime(timeline: Timeline, timeSeconds: number): number {
  if (!Number.isFinite(timeSeconds)) return 0;
  if (timeline.loop && timeline.durationSeconds > 0) {
    return ((timeSeconds % timeline.durationSeconds) + timeline.durationSeconds) % timeline.durationSeconds;
  }
  return Math.min(Math.max(0, timeSeconds), Math.max(0, timeline.durationSeconds));
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
