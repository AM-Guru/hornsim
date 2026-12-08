import type { AcousticDesign, ControlCurve, Timeline, TimelineKeyframe, TimelineTrack } from "./types";

// Standard ways a horn or siren is actually sounded. Applying one rewrites the
// timeline's supply-pressure (and, for sirens, rotor-speed) tracks so Play and
// the WAV export perform the whole signal.

export type SignalPatternId = "grade-crossing" | "two-short" | "three-short" | "prolonged-blast" | "attention-tone" | "siren-alert" | "siren-attack";

export interface SignalPattern {
  id: SignalPatternId;
  label: string;
  description: string;
  kind: "blasts" | "siren";
  durationSeconds: number;
}

type Blast = [startSeconds: number, endSeconds: number];

const BLASTS: Record<Exclude<SignalPatternId, "siren-alert" | "siren-attack">, Blast[]> = {
  // Two long, one short, one long, begun 15-20 s before the crossing; the
  // last blast is held until the locomotive occupies it.
  "grade-crossing": [[0, 3], [4, 7], [8, 9], [10, 15.5]],
  "two-short": [[0, 0.8], [1.4, 2.2]],
  "three-short": [[0, 0.8], [1.4, 2.2], [2.8, 3.6]],
  // A "prolonged blast" in the collision regulations lasts four to six seconds.
  "prolonged-blast": [[0, 5]],
  // Broadcast attention signals run at least eight seconds.
  "attention-tone": [[0, 8]]
};

export const signalPatterns: SignalPattern[] = [
  { id: "grade-crossing", label: "Grade crossing (long, long, short, long)", description: "The locomotive horn sequence sounded on the approach to a public road crossing.", kind: "blasts", durationSeconds: 16 },
  { id: "two-short", label: "Two short blasts", description: "Acknowledgement, or a train about to move forward.", kind: "blasts", durationSeconds: 3 },
  { id: "three-short", label: "Three short blasts", description: "Backing up (rail), or engines going astern (ships).", kind: "blasts", durationSeconds: 4.4 },
  { id: "prolonged-blast", label: "One prolonged blast (5 s)", description: "A ship's prolonged blast: under way in fog, or leaving a berth.", kind: "blasts", durationSeconds: 6 },
  { id: "attention-tone", label: "Attention tone (8 s)", description: "An eight-second alert tone, the minimum length of a broadcast attention signal.", kind: "blasts", durationSeconds: 8.5 },
  { id: "siren-alert", label: "Siren: alert (steady)", description: "Run up to full speed, hold a steady note, then coast down. Real alerts hold for three to five minutes; this is a 36 s excerpt.", kind: "siren", durationSeconds: 36 },
  { id: "siren-attack", label: "Siren: attack (wailing)", description: "The motor is switched on and off so the pitch rises and falls. Real attack warnings waver for three to five minutes; this is four cycles.", kind: "siren", durationSeconds: 44 }
];

export function signalPatternsFor(design: Pick<AcousticDesign, "timeline">): SignalPattern[] {
  const hasRotor = (design.timeline?.sirenRotors ?? []).some((rotor) => rotor.enabled);
  return signalPatterns.filter((pattern) => pattern.kind === "blasts" || hasRotor);
}

function keyframe(trackId: string, index: number, timeSeconds: number, value: number, curve: ControlCurve = "linear"): TimelineKeyframe {
  return { id: `kf-${trackId}-${index}`, timeSeconds: Math.round(timeSeconds * 1000) / 1000, value, curve };
}

function blastKeyframes(trackId: string, blasts: Blast[], attackSeconds: number, releaseSeconds: number): TimelineKeyframe[] {
  const frames: TimelineKeyframe[] = [];
  const push = (time: number, value: number, curve: ControlCurve = "linear") => frames.push(keyframe(trackId, frames.length + 1, time, value, curve));
  for (const [start, end] of blasts) {
    const attack = Math.min(attackSeconds, (end - start) / 3);
    const release = Math.min(releaseSeconds, (end - start) / 3);
    push(start, 0);
    push(start + attack, 1, "quick-start");
    push(end - release, 1);
    push(end, 0, "soft-stop");
  }
  return frames;
}

// Rotor speed as a fraction of full speed over time.
function sirenProfile(id: "siren-alert" | "siren-attack"): Array<[timeSeconds: number, fraction: number, curve: ControlCurve]> {
  if (id === "siren-alert") return [[0, 0, "linear"], [6, 1, "ease-out"], [24, 1, "linear"], [36, 0, "soft-stop"]];
  const profile: Array<[number, number, ControlCurve]> = [[0, 0, "linear"], [6, 1, "ease-out"]];
  let time = 6;
  for (let cycle = 0; cycle < 3; cycle += 1) {
    // Power off: the rotor coasts down; power on: it climbs back.
    profile.push([time + 4, 0.62, "soft-stop"], [time + 8, 1, "ease-out"]);
    time += 8;
  }
  profile.push([time + 2, 1, "linear"], [44, 0, "soft-stop"]);
  return profile;
}

// The timeline patch that performs a pattern on this design. Valve, part-rate
// and Doppler tracks are kept; pressure and rotor-speed tracks are replaced.
export function applySignalPattern(design: Pick<AcousticDesign, "emitters" | "timeline">, patternId: SignalPatternId): Pick<Timeline, "durationSeconds" | "currentTimeSeconds" | "tracks"> | null {
  const pattern = signalPatterns.find((candidate) => candidate.id === patternId);
  if (!pattern) return null;
  const rotors = (design.timeline?.sirenRotors ?? []).filter((rotor) => rotor.enabled);
  if (pattern.kind === "siren" && rotors.length === 0) return null;
  const kept = (design.timeline?.tracks ?? []).filter((track) => track.targetType !== "emitter-pressure" && track.targetType !== "emitter-flow" && track.targetType !== "siren-rpm");
  const tracks: TimelineTrack[] = [];
  for (const emitter of design.emitters) {
    const id = `track-${emitter.id}-pressure`;
    const blasts: Blast[] = pattern.kind === "blasts" ? BLASTS[pattern.id as keyof typeof BLASTS] : [[0, pattern.durationSeconds]];
    tracks.push({
      id,
      label: `${emitter.label} pressure`,
      enabled: true,
      targetType: "emitter-pressure",
      targetId: emitter.id,
      keyframes: blastKeyframes(id, blasts, Math.max(0.03, emitter.accelerationMs / 1000), Math.max(0.05, emitter.stopMs / 1000))
    });
  }
  if (pattern.kind === "siren") {
    const profile = sirenProfile(pattern.id as "siren-alert" | "siren-attack");
    for (const rotor of rotors) {
      const id = `track-${rotor.id}-rpm`;
      tracks.push({
        id,
        label: `${rotor.label} RPM`,
        enabled: true,
        targetType: "siren-rpm",
        targetId: rotor.id,
        keyframes: profile.map(([time, fraction, curve], index) => keyframe(id, index + 1, time, Math.round(rotor.rpm * fraction), curve))
      });
    }
  }
  return { durationSeconds: pattern.durationSeconds, currentTimeSeconds: 0, tracks: [...tracks, ...kept] };
}
