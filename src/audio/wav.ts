import type { PreviewPlan } from "./synthesis";

const ATTACK_SECONDS = 0.06;
const RELEASE_SECONDS = 0.28;

// Render the modal voice as a held horn blast: sum the resonant partials (each
// a sine — the mode IS the partial), apply a fast attack / sustain / short
// release, then a brightness-scaled brass nonlinearity that steepens the wave.
// Deterministic and bounded to [-1, 1], matching realtime playback.
export function renderPreviewPlanToPcm(plan: PreviewPlan, sampleRate = 44100): Float32Array {
  const sampleCount = Math.max(1, Math.round(plan.durationSeconds * sampleRate));
  const releaseStart = Math.max(0, plan.durationSeconds - RELEASE_SECONDS);
  const drive = 1 + plan.brightness * 4;
  const normalize = Math.tanh(drive);
  const pcm = new Float32Array(sampleCount);

  // Deterministic contamination/leak noise: a seeded LCG so exports stay
  // bit-exact, one-pole low-passed so it reads as air rather than static.
  let noiseState = 22222;
  let noiseLowpassed = 0;

  for (let index = 0; index < sampleCount; index += 1) {
    const timeSeconds = index / sampleRate;
    const envelope = blastEnvelope(timeSeconds, plan.durationSeconds, releaseStart);
    // Moving parts pump the airstream: warble/tremolo between (1-depth) and 1.
    const modulation = plan.modulationDepth > 0 && plan.modulationRateHz > 0
      ? 1 - plan.modulationDepth * 0.5 * (1 + Math.sin(2 * Math.PI * plan.modulationRateHz * timeSeconds))
      : 1;
    const mixed = plan.partials.reduce((sum, partial) => {
      return sum + Math.sin(2 * Math.PI * partial.frequencyHz * timeSeconds) * partial.gain;
    }, 0) * modulation;
    // Deterministic blower rumble for sirens: a low, slowly-beating sub-bass bed.
    const rumble = plan.rumbleLevel > 0
      ? plan.rumbleLevel * envelope * (Math.sin(2 * Math.PI * 41 * timeSeconds) + 0.7 * Math.sin(2 * Math.PI * 57 * timeSeconds) + 0.5 * Math.sin(2 * Math.PI * 73 * timeSeconds)) * (0.7 + 0.3 * Math.sin(2 * Math.PI * 5 * timeSeconds))
      : 0;
    let noise = 0;
    if (plan.noiseLevel > 0) {
      noiseState = (noiseState * 1664525 + 1013904223) >>> 0;
      const white = noiseState / 2147483648 - 1;
      noiseLowpassed += 0.45 * (white - noiseLowpassed);
      noise = noiseLowpassed * plan.noiseLevel * envelope;
    }
    // Brass wave steepening: more brightness pushes harder into the tanh,
    // generating higher harmonics (the physical source of brassiness).
    pcm[index] = Math.tanh(mixed * plan.masterGain * envelope * drive) / normalize + rumble * 0.5 + noise;
  }

  // Add a deterministic Schroeder-style reverb tail so the export has the same
  // space/ring-out as realtime playback, then soft-clip.
  const wet = applyReverb(pcm, sampleRate);
  for (let index = 0; index < sampleCount; index += 1) {
    pcm[index] = clampSample(pcm[index] * 0.82 + wet[index] * 0.28);
  }

  return pcm;
}

// Four parallel feedback comb filters into two series all-pass filters: a
// classic, deterministic reverberator. No randomness, so exports stay bit-exact.
function applyReverb(dry: Float32Array, sampleRate: number): Float32Array {
  const combs: Array<[number, number]> = [[0.0297, 0.78], [0.0371, 0.76], [0.0411, 0.74], [0.0437, 0.72]];
  const combined = new Float32Array(dry.length);
  for (const [delaySeconds, feedback] of combs) {
    const size = Math.max(1, Math.floor(delaySeconds * sampleRate));
    const buffer = new Float32Array(size);
    let cursor = 0;
    for (let i = 0; i < dry.length; i += 1) {
      const delayed = buffer[cursor];
      buffer[cursor] = dry[i] + delayed * feedback;
      combined[i] += delayed;
      cursor = cursor + 1 >= size ? 0 : cursor + 1;
    }
  }
  for (let c = 0; c < combined.length; c += 1) combined[c] *= 0.25;
  return allpass(allpass(combined, sampleRate, 0.005, 0.7), sampleRate, 0.0017, 0.7);
}

function allpass(input: Float32Array, sampleRate: number, delaySeconds: number, gain: number): Float32Array {
  const size = Math.max(1, Math.floor(delaySeconds * sampleRate));
  const buffer = new Float32Array(size);
  const out = new Float32Array(input.length);
  let cursor = 0;
  for (let i = 0; i < input.length; i += 1) {
    const delayed = buffer[cursor];
    const value = -gain * input[i] + delayed;
    buffer[cursor] = input[i] + gain * value;
    out[i] = value;
    cursor = cursor + 1 >= size ? 0 : cursor + 1;
  }
  return out;
}

function blastEnvelope(timeSeconds: number, durationSeconds: number, releaseStart: number): number {
  if (timeSeconds < ATTACK_SECONDS) return timeSeconds / ATTACK_SECONDS;
  if (timeSeconds >= releaseStart) {
    const remaining = Math.max(0, durationSeconds - timeSeconds);
    return Math.max(0, remaining / Math.max(durationSeconds - releaseStart, 0.0001));
  }
  return 1;
}

export function encodeWav(pcm: Float32Array, sampleRate = 44100): ArrayBuffer {
  const bytesPerSample = 2;
  const dataSize = pcm.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (const sample of pcm) {
    view.setInt16(offset, floatToInt16(sample), true);
    offset += bytesPerSample;
  }

  return buffer;
}

export function createWavBlob(plan: PreviewPlan, sampleRate = 44100): Blob {
  return new Blob([encodeWav(renderPreviewPlanToPcm(plan, sampleRate), sampleRate)], { type: "audio/wav" });
}

function clampSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  return Math.min(1, Math.max(-1, sample));
}

function floatToInt16(sample: number): number {
  const clamped = clampSample(sample);
  return clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let index = 0; index < text.length; index += 1) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
}
