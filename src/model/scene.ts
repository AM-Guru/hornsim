import type { SceneSettings } from "./types";

export function createDefaultScene(): SceneSettings {
  return {
    listenerDistanceMeters: 15,
    listenerAzimuthDeg: 0,
    windSpeedMS: 0,
    windGustiness: 0.3,
    sourceVelocityMS: 0,
    groundReflection: true
  };
}

export function resolveScene(scene: SceneSettings | undefined): SceneSettings {
  return { ...createDefaultScene(), ...(scene ?? {}) };
}

export interface PropagationParams {
  dopplerRatio: number;
  distanceGain: number;
  airCutoffHz: number;
  reverbAmount: number;
  pan: number;
  windLevel: number;
  windGustHz: number;
  combNotchHz: number;
}

// Turn a scene + speed of sound + humidity into the propagation terms that shape
// the voice: Doppler shift, inverse-distance loss, distance/humidity air
// absorption (high-frequency rolloff), distance-dependent reverberation, wind
// noise, stereo placement, and a ground-reflection comb notch.
export function computePropagation(scene: SceneSettings, speedOfSoundMS: number, relativeHumidity: number): PropagationParams {
  const c = Math.max(speedOfSoundMS, 1);
  const vSource = clamp(scene.sourceVelocityMS, -0.9 * c, 0.9 * c);
  const dopplerRatio = clamp(c / (c - vSource), 0.5, 2);

  const distance = clamp(scene.listenerDistanceMeters, 1, 500);
  // Inverse-distance spreading loss, referenced to 15 m so the default is unity.
  const distanceGain = clamp(15 / distance, 0.05, 3);

  // Air absorption rolls off highs with distance; dry air absorbs more than
  // humid air, so low humidity darkens the far field faster.
  const dryness = clamp(1.4 - relativeHumidity, 0.5, 1.4);
  const airCutoffHz = clamp(19000 - distance * 220 * dryness, 900, 19000);

  // The far field is more diffuse/reverberant than the near field.
  const reverbAmount = clamp(0.16 + distance * 0.011, 0.16, 0.62);

  // Stereo placement from azimuth (-90 left .. +90 right).
  const azimuth = clamp(scene.listenerAzimuthDeg, -90, 90) * (Math.PI / 180);
  const pan = clamp(Math.sin(azimuth), -1, 1);

  // Wind adds turbulence noise that grows with speed; downwind is a touch louder.
  const windLevel = clamp((scene.windSpeedMS / 25) * 0.28, 0, 0.32);
  const windGustHz = 0.25 + clamp(scene.windGustiness, 0, 1) * 1.6;

  // Ground reflection interferes with the direct path, notching a frequency set
  // by the extra path length (mic ~1.5 m up, source ~3 m up over the distance).
  const pathDifference = scene.groundReflection ? Math.hypot(distance, 4.5) - distance : 0;
  const combNotchHz = pathDifference > 0.02 ? clamp(c / (2 * pathDifference), 120, 4000) : 0;

  return { dopplerRatio, distanceGain, airCutoffHz, reverbAmount, pan, windLevel, windGustHz, combNotchHz };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
